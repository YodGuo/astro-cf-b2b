import type { InquiryStatus } from './inquiry-schemas';

/**
 * Inquiry SLA pure primitives.
 *
 * Phase 0 of M5 (SPEC_M5_inquiry-kanban-sla.md §5.1–§5.2). Pure functions
 * only — no D1, KV, Hono, or time-of-day side effects. The cron handler,
 * Hono routes, and admin UI components in subsequent phases all consume
 * these, so they must stay deterministic and testable in isolation.
 *
 * v4.0 future home: src/features/inquiry/sla.ts.
 */

/** Statuses that have an SLA deadline. closed/spam are excluded by design. */
export type SlaStage = 'new' | 'processing' | 'quoted';

/** Three-tier SLA classification used for the admin UI badge. */
export type SlaStatus = 'green' | 'yellow' | 'red';

/**
 * Tuple form of {@link SlaStatus} — kept so route handlers can do
 * runtime validation of `?slaStatus=…` query strings without losing
 * literal-type narrowing. Mirrors the `INQUIRY_STATUSES` / `InquiryStatus`
 * pairing in inquiry-schemas.ts.
 */
export const SLA_STATUSES = ['green', 'yellow', 'red'] as const;

/**
 * Type guard for SlaStatus. Accepts `unknown` so callers can pass raw
 * `c.req.query('…')` values (string | undefined) without manual coercion.
 */
export function isSlaStatus(v: unknown): v is SlaStatus {
  return typeof v === 'string' && (SLA_STATUSES as readonly string[]).includes(v);
}

/**
 * Parsed shape of the `?assignedTo=…` query on the admin list endpoint.
 *
 * - `{ kind: 'unassigned' }` — match rows where `assigned_to IS NULL`.
 *   Triggered by the literal sentinel `'unassigned'`. A NULL row is the
 *   default state for any inquiry that has not yet been routed to a sales
 *   rep, so this is the "queue of inbound work" filter on the kanban.
 * - `{ kind: 'user'; id: string }` — match rows where `assigned_to = id`.
 *   The `id` is the raw user-id string from the query (no existence check
 *   — see `parseAssignedToQuery` doc for why).
 */
export type AssignedToQuery =
  | { kind: 'unassigned' }
  | { kind: 'user'; id: string };

/**
 * Parse `?assignedTo=…` from the admin list query. Returns null when the
 * input is absent / empty / too long / not a string — callers should treat
 * null as "do not apply this filter", matching the existing `?status` and
 * `?slaStatus` paths (silent ignore, not a 422).
 *
 * Why no user-id existence check:
 *   - SQL bind is parameterised → zero injection surface.
 *   - The worst case is "filter returns zero rows", which a sales rep
 *     spots immediately and corrects.
 *   - A pre-flight `SELECT id FROM user WHERE id = ?` would double the
 *     DB roundtrips on every list call and would still race against
 *     concurrent user-deletion.
 *
 * The 200-char ceiling is defensive: typical user ids are UUIDs / nano-ids
 * (< 40 chars), so anything longer is almost certainly a misuse and we
 * don't want to ship arbitrary-length blobs into a LIKE-adjacent SQL.
 */
export function parseAssignedToQuery(v: unknown): AssignedToQuery | null {
  if (typeof v !== 'string') return null;
  if (v.length === 0 || v.length > 200) return null;
  if (v === 'unassigned') return { kind: 'unassigned' };
  return { kind: 'user', id: v };
}

export interface SlaStageConfig {
  /** Deadline window in hours from the anchor timestamp. Must be > 0. */
  hours: number;
  /**
   * Percentage of the total window below which the badge flips green → yellow.
   * 0 = badge never goes yellow (green → red directly).
   * 100 = badge is always yellow until red.
   * Range: 0-100 inclusive.
   */
  yellow_pct: number;
}

export type SlaConfig = Record<SlaStage, SlaStageConfig>;

/**
 * Fallback config when site_settings has no `inquiry.sla_config` row yet.
 * Kept in sync with scripts/seed/dev-sla.sql; the sentinel test in
 * inquiry-sla.test.ts breaks if they drift.
 */
export const DEFAULT_SLA_CONFIG: SlaConfig = {
  new:        { hours: 1,  yellow_pct: 50 },
  processing: { hours: 24, yellow_pct: 50 },
  quoted:     { hours: 72, yellow_pct: 50 },
};

/** Type guard: status is one of the SLA-tracked stages. */
export function isSlaStage(status: InquiryStatus): status is SlaStage {
  return status === 'new' || status === 'processing' || status === 'quoted';
}

/**
 * Wall-clock deadline for the given stage, anchored at `baseAt`.
 *
 * `baseAt` is typically `inquiries.last_activity_at` (or `created_at` when
 * last_activity_at is null after the 0009 backfill). Returning null for
 * closed/spam lets callers branch uniformly: "if (due) recompute else skip".
 */
export function computeSlaDueAt(
  status: InquiryStatus,
  baseAt: Date,
  config: SlaConfig,
): Date | null {
  if (!isSlaStage(status)) return null;
  const stage = config[status];
  return new Date(baseAt.getTime() + stage.hours * 3600_000);
}

/**
 * Classify the SLA state given a precomputed deadline.
 *
 * `now` is injected (not read from Date.now()) so callers — including the
 * 5-minute cron and unit tests — can pin time deterministically.
 *
 * Boundary semantics:
 *   remaining < 0                            → red
 *   0 ≤ remaining < hours * yellow_pct / 100 → yellow
 *   otherwise                                → green
 *
 * Edge: at exactly the deadline (remaining === 0) the result is yellow, not
 * green — `0 < yellowWindowMs` is true for any positive yellow_pct, so the
 * row is "in the yellow window's last instant". The next cron tick that sees
 * a negative remaining flips it to red.
 */
export function computeSlaStatus(
  slaDueAt: Date | null,
  now: Date,
  stage: SlaStageConfig,
): SlaStatus {
  if (!slaDueAt) return 'green';
  const remaining = slaDueAt.getTime() - now.getTime();
  if (remaining < 0) return 'red';
  const yellowWindowMs = stage.hours * 3600_000 * (stage.yellow_pct / 100);
  if (remaining < yellowWindowMs) return 'yellow';
  return 'green';
}

// ============================================================================
// D1-aware helpers
// ============================================================================
//
// Everything below touches D1. Kept in this same module so SLA logic stays
// co-located, but separated by this banner so the pure/impure boundary is
// obvious. The cron handler and Hono routes will call these; unit tests use
// a minimal fake D1Database to avoid a native sqlite dependency.

function isStageShape(v: unknown): v is SlaStageConfig {
  return (
    !!v &&
    typeof v === 'object' &&
    typeof (v as { hours?: unknown }).hours === 'number' &&
    typeof (v as { yellow_pct?: unknown }).yellow_pct === 'number'
  );
}

/**
 * Read `inquiry.sla_config` from `site_settings`. Falls back to
 * `DEFAULT_SLA_CONFIG` when the row is missing, the JSON fails to parse, or
 * the parsed shape lacks any of the three stages — admins editing raw JSON
 * in the settings UI can land partial values and we don't want that to
 * brick SLA recomputation.
 */
export async function readSlaConfig(db: D1Database): Promise<SlaConfig> {
  const row = await db
    .prepare('SELECT value FROM site_settings WHERE key = ?')
    .bind('inquiry.sla_config')
    .first<{ value: string | null }>();
  if (!row?.value) return DEFAULT_SLA_CONFIG;
  try {
    const parsed = JSON.parse(row.value) as unknown;
    if (
      parsed &&
      typeof parsed === 'object' &&
      isStageShape((parsed as Record<string, unknown>).new) &&
      isStageShape((parsed as Record<string, unknown>).processing) &&
      isStageShape((parsed as Record<string, unknown>).quoted)
    ) {
      return parsed as SlaConfig;
    }
  } catch {
    // fall through to default
  }
  return DEFAULT_SLA_CONFIG;
}

/** Narrow row shape used by recomputeSla — keep it small to avoid drift. */
interface InquirySlaRow {
  id: number;
  status: InquiryStatus;
  last_activity_at: string | null;
  sla_status: SlaStatus | null;
  sla_due_at: string | null;
}

export interface RecomputeSlaResult {
  /** Was an UPDATE actually issued? false = no change, or row not found. */
  updated: boolean;
  /** New SLA status. null when row is missing OR status is closed/spam. */
  slaStatus: SlaStatus | null;
  /** New deadline. null when status has no SLA window, or row is missing. */
  slaDueAt: Date | null;
}

/**
 * Recompute cached `sla_status` / `sla_due_at` for one inquiry and write
 * back only if either value actually changed. Idempotent — running it twice
 * with the same inputs issues at most one UPDATE.
 *
 * Injection points:
 *   - `opts.now` — defaults to `new Date()`; tests pin time deterministically.
 *   - `opts.config` — skip `readSlaConfig(db)` when caller already has it
 *      (the batch cron reads config once and passes it per row).
 *
 * Anchor rule: when `last_activity_at` is NULL (legacy row that escaped the
 * 0009 backfill), we anchor on `now` — same effective behaviour as a freshly
 * active row, so the full stage window applies and the badge stays green.
 */
export async function recomputeSla(
  db: D1Database,
  inquiryId: number,
  opts: { now?: Date; config?: SlaConfig } = {},
): Promise<RecomputeSlaResult> {
  const now = opts.now ?? new Date();

  const row = await db
    .prepare(
      'SELECT id, status, last_activity_at, sla_status, sla_due_at FROM inquiries WHERE id = ?',
    )
    .bind(inquiryId)
    .first<InquirySlaRow>();

  if (!row) return { updated: false, slaStatus: null, slaDueAt: null };

  const config = opts.config ?? (await readSlaConfig(db));
  const baseAt = row.last_activity_at ? new Date(row.last_activity_at) : now;
  const dueAt = computeSlaDueAt(row.status, baseAt, config);
  const status = isSlaStage(row.status)
    ? computeSlaStatus(dueAt, now, config[row.status])
    : null;

  const newDueIso = dueAt?.toISOString() ?? null;
  if (status === row.sla_status && newDueIso === row.sla_due_at) {
    return { updated: false, slaStatus: status, slaDueAt: dueAt };
  }

  await db
    .prepare('UPDATE inquiries SET sla_status = ?, sla_due_at = ? WHERE id = ?')
    .bind(status, newDueIso, inquiryId)
    .run();

  return { updated: true, slaStatus: status, slaDueAt: dueAt };
}

export interface MarkStatusTransitionedResult {
  /** Did the parent UPDATE find the row? false = no inquiry with this id. */
  found: boolean;
  /** Result of the cascading recomputeSla. null when row was not found. */
  sla: RecomputeSlaResult | null;
}

/**
 * Apply an admin-driven status transition: writes the new `status`,
 * advances `last_activity_at` to `now`, and conditionally sets
 * `responded_at` (first-non-spam transition only — see SPEC §1.4). After
 * the parent write, calls `recomputeSla` so the cached SLA columns reflect
 * the new stage immediately rather than waiting for the next cron tick.
 *
 * Why COALESCE: callers may invoke this multiple times across an inquiry's
 * lifetime; the first response timestamp is preserved across subsequent
 * transitions. Passing NULL when `newStatus === 'spam'` makes COALESCE a
 * no-op for the spam case so a spam classification never counts as "the
 * sales team responded".
 *
 * `opts.now` is the single source of truth for the timestamp written into
 * both `last_activity_at` and the COALESCE branch — useful for tests and
 * for callers that want to align several rows on the same clock tick.
 */
export async function markStatusTransitioned(
  db: D1Database,
  inquiryId: number,
  newStatus: InquiryStatus,
  opts: { now?: Date } = {},
): Promise<MarkStatusTransitionedResult> {
  const now = opts.now ?? new Date();
  const iso = now.toISOString();
  const respondedAtOnFirstNonSpam = newStatus === 'spam' ? null : iso;

  const result = await db
    .prepare(
      `UPDATE inquiries
          SET status = ?,
              responded_at = COALESCE(responded_at, ?),
              last_activity_at = ?
        WHERE id = ?`,
    )
    .bind(newStatus, respondedAtOnFirstNonSpam, iso, inquiryId)
    .run();

  if ((result.meta?.changes ?? 0) === 0) {
    return { found: false, sla: null };
  }

  const sla = await recomputeSla(db, inquiryId, { now });
  return { found: true, sla };
}

export interface MarkAdminResponseResult {
  /** Did the UPDATE find the row? false = no inquiry with this id. */
  found: boolean;
  /** Result of the cascading recomputeSla. null when row was not found. */
  sla: RecomputeSlaResult | null;
}

/**
 * Record an admin-side response activity that is NOT a status transition:
 * the two remaining triggers from SPEC §1.4 — `POST /:id/messages` (admin
 * sends a message) and `POST /:id/notes` with `visibility=customer` (admin
 * leaves a customer-visible note). Both count as "the sales team responded"
 * and must set `responded_at` on first occurrence + advance
 * `last_activity_at` to anchor the next SLA window.
 *
 * SQL is a single UPDATE — no transaction needed across the two columns,
 * and (deliberately) no fallback to `markStatusTransitioned`: the status
 * column stays untouched here, so callers can issue messages/notes without
 * accidentally flipping the inquiry stage. After the parent UPDATE, calls
 * `recomputeSla(db, id, { now })` so the SLA badge reflects the freshly-
 * advanced `last_activity_at` immediately (otherwise the row would stay
 * red until the next cron tick).
 *
 * COALESCE semantics: passing the same `now` ISO into the `?` slot is
 * harmless when `responded_at IS NOT NULL` — the existing value wins and
 * the column doesn't drift. Unlike `markStatusTransitioned`, there is no
 * "spam" carve-out: every admin message / customer-visible note legitimately
 * counts as a response, by SPEC.
 *
 * `opts.now` is the single source of truth for both timestamps so tests can
 * pin time and so the caller can align multiple writes on the same tick.
 */
export async function markAdminResponse(
  db: D1Database,
  inquiryId: number,
  opts: { now?: Date } = {},
): Promise<MarkAdminResponseResult> {
  const now = opts.now ?? new Date();
  const iso = now.toISOString();

  const result = await db
    .prepare(
      `UPDATE inquiries
          SET responded_at = COALESCE(responded_at, ?),
              last_activity_at = ?
        WHERE id = ?`,
    )
    .bind(iso, iso, inquiryId)
    .run();

  if ((result.meta?.changes ?? 0) === 0) {
    return { found: false, sla: null };
  }

  const sla = await recomputeSla(db, inquiryId, { now });
  return { found: true, sla };
}

export interface RecomputeSlaBatchResult {
  /** Total rows scanned (rows in active SLA stages). */
  scanned: number;
  /** Rows where sla_status or sla_due_at actually changed. */
  updated: number;
  /**
   * Inquiry ids that flipped INTO 'red' on this run (previous cache was
   * anything else). The 5-min cron caller pushes these onto NOTIFY_QUEUE
   * with `event: 'inquiry.sla_breached'` — rows that were already red on
   * the previous run are deliberately excluded so each breach fires at
   * most once per state change.
   */
  newlyBreached: number[];
}

/**
 * Refresh every active inquiry's cached SLA columns in one pass.
 *
 * Targets `status IN ('new','processing','quoted')` — closed/spam rows are
 * ignored (they have no SLA window). For each row, computes the new
 * `(sla_status, sla_due_at)` pair via the same pure functions used by the
 * single-row `recomputeSla`, but inlines the comparison to avoid the
 * N+1 SELECT pattern: the per-row path is "compare → maybe UPDATE", no
 * extra reads.
 *
 * Side-effect policy: this function only touches D1. Notification fan-out
 * is intentionally the caller's responsibility — the cron entry point can
 * push `newlyBreached` ids onto `NOTIFY_QUEUE`, while tests and the manual
 * `/sla/recompute` endpoint can ignore them.
 *
 * Injection points (both optional):
 *   - `opts.now`    — pin time for tests and to align all rows on the
 *     same tick.
 *   - `opts.config` — skip the `site_settings` lookup when the caller
 *     already has the config in hand.
 */
export async function recomputeSlaBatch(
  db: D1Database,
  opts: { now?: Date; config?: SlaConfig } = {},
): Promise<RecomputeSlaBatchResult> {
  const now = opts.now ?? new Date();
  const config = opts.config ?? (await readSlaConfig(db));

  const rows = await db
    .prepare(
      `SELECT id, status, last_activity_at, sla_status, sla_due_at
         FROM inquiries
        WHERE status IN ('new','processing','quoted')`,
    )
    .all<InquirySlaRow>();

  const list = rows.results ?? [];
  const newlyBreached: number[] = [];
  let updated = 0;

  for (const r of list) {
    const baseAt = r.last_activity_at ? new Date(r.last_activity_at) : now;
    const dueAt = computeSlaDueAt(r.status, baseAt, config);
    const status = isSlaStage(r.status)
      ? computeSlaStatus(dueAt, now, config[r.status])
      : null;
    const newDueIso = dueAt?.toISOString() ?? null;

    if (status === r.sla_status && newDueIso === r.sla_due_at) continue;

    await db
      .prepare('UPDATE inquiries SET sla_status = ?, sla_due_at = ? WHERE id = ?')
      .bind(status, newDueIso, r.id)
      .run();
    updated++;

    // A row that was already red and stays red is NOT a new breach. This
    // prevents the cron from firing a Slack notification on every tick.
    if (status === 'red' && r.sla_status !== 'red') {
      newlyBreached.push(r.id);
    }
  }

  return { scanned: list.length, updated, newlyBreached };
}

/**
 * Snapshot used to build an `inquiry.sla_breached` notification payload.
 *
 * Why a separate fetch (instead of returning these fields from
 * `recomputeSlaBatch`): recomputeSlaBatch's job is to refresh cache and
 * report which ids flipped red. Customer identity + overdue duration are
 * notification-layer concerns; bundling them into the batch result would
 * couple the SLA recomputer to the notification schema. The 5-min cron is
 * the only caller that needs both, and it pays one extra `WHERE id IN (...)`
 * query against the same table — bounded by `newlyBreached.length`, which
 * is almost always 0 and never large (a breach is rare event).
 */
export interface SlaBreachedSnapshot {
  id: number;
  /** SLA stage at the moment of breach — used in the notification title. */
  status: SlaStage;
  customerEmail: string;
  customerName: string;
  /** Whole minutes past `sla_due_at` at `now`. Clamped to 0. */
  overdueMinutes: number;
}

/**
 * Fetch the customer + overdue-duration fields needed to build SLA-breached
 * notification payloads. Returns at most one snapshot per id; ids whose row
 * no longer matches an SLA stage (e.g. closed/spammed between batch and
 * fetch) are dropped — the cron will simply skip enqueueing them.
 *
 * `now` is injected to keep `overdueMinutes` deterministic in tests and to
 * stay consistent with the same clock the batch used.
 *
 * Defensive nullability: `customer_email` / `customer_name` in the inquiries
 * table are nullable; null collapses to empty string in the payload so the
 * downstream renderer never crashes. NULL `sla_due_at` clamps overdueMinutes
 * to 0 — should not happen in practice (recomputeSlaBatch always sets it
 * before flagging red) but the defensive zero avoids a NaN reaching Slack.
 */
export async function fetchSlaBreachedSnapshots(
  db: D1Database,
  ids: number[],
  now: Date = new Date(),
): Promise<SlaBreachedSnapshot[]> {
  if (ids.length === 0) return [];
  const placeholders = ids.map(() => '?').join(',');
  const result = await db
    .prepare(
      `SELECT id, status, customer_email, customer_name, sla_due_at
         FROM inquiries
        WHERE id IN (${placeholders})`,
    )
    .bind(...ids)
    .all<{
      id: number;
      status: InquiryStatus;
      customer_email: string | null;
      customer_name: string | null;
      sla_due_at: string | null;
    }>();

  const nowMs = now.getTime();
  const snapshots: SlaBreachedSnapshot[] = [];
  for (const r of result.results ?? []) {
    if (!isSlaStage(r.status)) continue;
    const dueMs = r.sla_due_at ? new Date(r.sla_due_at).getTime() : nowMs;
    const overdueMs = Math.max(0, nowMs - dueMs);
    snapshots.push({
      id: r.id,
      status: r.status,
      customerEmail: r.customer_email ?? '',
      customerName: r.customer_name ?? '',
      overdueMinutes: Math.floor(overdueMs / 60_000),
    });
  }
  return snapshots;
}

export interface AssignInquiryResult {
  /** Did the UPDATE find the row? false = no inquiry with this id. */
  found: boolean;
  /** The newly-set assignee id, or null when this call unassigned. */
  assignedTo: string | null;
  /** ISO timestamp the row was (re-)assigned at, or null when unassigned. */
  assignedAt: string | null;
}

/**
 * Implement the write side of `PATCH /api/admin/inquiries/:id/assign`
 * (SPEC §3.1). Two paths share one helper:
 *
 *   - assign (`assignedTo` is a non-null string): writes
 *     `inquiries.assigned_to = ?` + `assigned_at = now`, then inserts a
 *     row into `inquiry_assignments` for the audit history.
 *   - unassign (`assignedTo === null`): writes
 *     `inquiries.assigned_to = NULL` + `assigned_at = NULL`. **No
 *     `inquiry_assignments` row is written** — that table has
 *     `assigned_to NOT NULL`, so "unassign" cannot be recorded there.
 *     The route's `admin_audit_log` entry is the only trail; that's
 *     sufficient because unassignment is rarer than assignment and a
 *     single global audit row carries the same evidence.
 *
 * Two `.run()` calls instead of a `db.batch([...])`: the worst-case
 * partial-failure mode is "main row updated, history not yet inserted",
 * which leaves the system consistent enough (the truth is the parent
 * row; history is supplementary). Using `batch` would force fake-D1
 * tests to learn a new path; the trade-off is not worth it for an
 * audit-only auxiliary write.
 *
 * `opts.assignedBy` lands in `inquiry_assignments.assigned_by` (NULL
 * when omitted, matching the schema's "NULL = auto-assigned" convention).
 * `opts.reason` lands in `inquiry_assignments.reason` (defaults to
 * `'manual'` so the column is never NULL for manual assigns — the
 * future auto-assign caller will pass the rule name instead).
 *
 * `opts.now` is the single source of truth for `assigned_at` so tests
 * can pin time and so the caller can align several writes on one tick.
 */
export async function assignInquiry(
  db: D1Database,
  inquiryId: number,
  assignedTo: string | null,
  opts: { now?: Date; assignedBy?: string | null; reason?: string | null } = {},
): Promise<AssignInquiryResult> {
  const now = opts.now ?? new Date();
  const iso = now.toISOString();
  const assignedAt = assignedTo === null ? null : iso;

  const updateResult = await db
    .prepare(
      `UPDATE inquiries
          SET assigned_to = ?,
              assigned_at = ?
        WHERE id = ?`,
    )
    .bind(assignedTo, assignedAt, inquiryId)
    .run();

  if ((updateResult.meta?.changes ?? 0) === 0) {
    return { found: false, assignedTo: null, assignedAt: null };
  }

  if (assignedTo !== null) {
    await db
      .prepare(
        `INSERT INTO inquiry_assignments (inquiry_id, assigned_to, assigned_by, reason)
         VALUES (?, ?, ?, ?)`,
      )
      .bind(inquiryId, assignedTo, opts.assignedBy ?? null, opts.reason ?? 'manual')
      .run();
  }

  return { found: true, assignedTo, assignedAt };
}

// ============================================================================
// Auto-assign engine
// ============================================================================

export interface RoutingRule {
  name: string;
  when: Record<string, string | boolean | number>;
  assignTo:
    | { userId: string }
    | { teamRoundRobin: string };
}

export type RoutingRules = RoutingRule[];

export type Teams = Record<string, string[]>;

export interface PickAssigneeResult {
  assignedTo: string;
  ruleName: string;
}

const ROUNDROBIN_KV_PREFIX = 'roundrobin:';

async function readJsonSetting<T>(db: D1Database, key: string, fallback: T): Promise<T> {
  const row = await db
    .prepare('SELECT value FROM site_settings WHERE key = ?')
    .bind(key)
    .first<{ value: string | null }>();
  if (!row?.value) return fallback;
  try {
    return JSON.parse(row.value) as T;
  } catch {
    return fallback;
  }
}

export async function readRoutingRules(db: D1Database): Promise<RoutingRules> {
  return readJsonSetting<RoutingRules>(db, 'inquiry.routing_rules', []);
}

export async function readTeams(db: D1Database): Promise<Teams> {
  return readJsonSetting<Teams>(db, 'inquiry.teams', {});
}

function matchesWhen(inquiry: Record<string, unknown>, when: Record<string, string | boolean | number>): boolean {
  for (const [key, expected] of Object.entries(when)) {
    const actual = inquiry[key];
    if (actual === undefined || actual === null) return false;
    if (String(actual) !== String(expected)) return false;
  }
  return true;
}

/**
 * Evaluate routing rules in priority order and return the first match.
 *
 * 1. Reads rules from `site_settings` key `inquiry.routing_rules`.
 * 2. Reads teams from `site_settings` key `inquiry.teams`.
 * 3. For each rule, checks if the inquiry matches all `when` conditions.
 * 4. For `userId` rules: returns the fixed user.
 * 5. For `teamRoundRobin` rules: looks up team members in `teams` config,
 *    uses KV to track the last-assigned index, round-robins to the next
 *    member.
 *
 * Returns null when no rule matches or the matched rule's target is invalid
 * (e.g. team not found or empty).
 */
export async function pickAssignee(
  db: D1Database,
  kv: KVNamespace,
  inquiry: Record<string, unknown>,
): Promise<PickAssigneeResult | null> {
  const rules = await readRoutingRules(db);
  if (rules.length === 0) return null;

  const teams = await readTeams(db);

  for (const rule of rules) {
    if (!matchesWhen(inquiry, rule.when)) continue;

    if ('userId' in rule.assignTo) {
      return { assignedTo: rule.assignTo.userId, ruleName: rule.name };
    }

    if ('teamRoundRobin' in rule.assignTo) {
      const teamName = rule.assignTo.teamRoundRobin;
      const members = teams[teamName];
      if (!members || members.length === 0) continue;

      const kvKey = `${ROUNDROBIN_KV_PREFIX}${teamName}`;
      const prev = await kv.get(kvKey);
      const prevIndex = prev ? parseInt(prev, 10) : -1;
      const nextIndex = (prevIndex + 1) % members.length;
      await kv.put(kvKey, String(nextIndex));

      return { assignedTo: members[nextIndex], ruleName: rule.name };
    }
  }

  return null;
}
