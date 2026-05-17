import { describe, it, expect } from 'vitest';
import {
  computeSlaDueAt,
  computeSlaStatus,
  isSlaStage,
  isSlaStatus,
  parseAssignedToQuery,
  readSlaConfig,
  recomputeSla,
  recomputeSlaBatch,
  markStatusTransitioned,
  markAdminResponse,
  fetchSlaBreachedSnapshots,
  assignInquiry,
  DEFAULT_SLA_CONFIG,
  type SlaConfig,
} from './inquiry-sla';

const CONFIG: SlaConfig = {
  new:        { hours: 1,  yellow_pct: 50 },
  processing: { hours: 24, yellow_pct: 50 },
  quoted:     { hours: 72, yellow_pct: 50 },
};

// Anchor timestamp shared across most tests. Picked deliberately on a round
// minute so the arithmetic in assertions stays readable.
const BASE = new Date('2026-05-16T10:00:00.000Z');

describe('isSlaStage', () => {
  it.each(['new', 'processing', 'quoted'] as const)('returns true for %s', (s) => {
    expect(isSlaStage(s)).toBe(true);
  });

  it.each(['closed', 'spam'] as const)('returns false for %s', (s) => {
    expect(isSlaStage(s)).toBe(false);
  });
});

describe('isSlaStatus', () => {
  it.each(['green', 'yellow', 'red'])('returns true for %s', (s) => {
    expect(isSlaStatus(s)).toBe(true);
  });

  it('returns false for an unrelated string (e.g. typo "blue")', () => {
    expect(isSlaStatus('blue')).toBe(false);
  });

  it('returns false for an empty string', () => {
    expect(isSlaStatus('')).toBe(false);
  });

  it('returns false for undefined (raw c.req.query() shape)', () => {
    // Route handlers pass `c.req.query('slaStatus')` directly — that returns
    // `string | undefined`, so the guard must reject undefined cleanly
    // rather than throwing on `.includes`.
    expect(isSlaStatus(undefined)).toBe(false);
  });

  it('returns false for non-string types (defensive: query libs may yield arrays)', () => {
    expect(isSlaStatus(['red'])).toBe(false);
    expect(isSlaStatus(null)).toBe(false);
    expect(isSlaStatus(123)).toBe(false);
  });
});

describe('parseAssignedToQuery', () => {
  it('returns null when the query is undefined (absent)', () => {
    expect(parseAssignedToQuery(undefined)).toBeNull();
  });

  it('returns null for an empty string', () => {
    expect(parseAssignedToQuery('')).toBeNull();
  });

  it('returns null for non-string types (defensive: arrays/null/numbers)', () => {
    expect(parseAssignedToQuery(['abc'])).toBeNull();
    expect(parseAssignedToQuery(null)).toBeNull();
    expect(parseAssignedToQuery(42)).toBeNull();
  });

  it('returns the "unassigned" sentinel for the literal "unassigned" string', () => {
    // Magic-string convention: the admin UI sends `?assignedTo=unassigned`
    // to filter rows whose assigned_to IS NULL — the kanban's "inbound
    // queue" column.
    expect(parseAssignedToQuery('unassigned')).toEqual({ kind: 'unassigned' });
  });

  it('treats any other plausible user-id string as a user filter', () => {
    expect(parseAssignedToQuery('abc-123-xyz')).toEqual({ kind: 'user', id: 'abc-123-xyz' });
    // Typical UUID v4 length (36 chars) — well within the 200-char ceiling.
    expect(parseAssignedToQuery('11111111-2222-3333-4444-555555555555'))
      .toEqual({ kind: 'user', id: '11111111-2222-3333-4444-555555555555' });
  });

  it('accepts a 200-char id exactly (upper bound)', () => {
    const id = 'a'.repeat(200);
    expect(parseAssignedToQuery(id)).toEqual({ kind: 'user', id });
  });

  it('returns null for a 201-char id (beyond ceiling — defensive cap)', () => {
    expect(parseAssignedToQuery('a'.repeat(201))).toBeNull();
  });

  it('is case-sensitive for the "unassigned" sentinel', () => {
    // 'Unassigned' / 'UNASSIGNED' are treated as opaque user ids, not the
    // sentinel. Deliberately strict so the admin UI's contract stays sharp;
    // case-insensitive parsing would invite "is this an id or sentinel?"
    // ambiguity at the SQL layer.
    expect(parseAssignedToQuery('Unassigned')).toEqual({ kind: 'user', id: 'Unassigned' });
    expect(parseAssignedToQuery('UNASSIGNED')).toEqual({ kind: 'user', id: 'UNASSIGNED' });
  });
});

describe('computeSlaDueAt', () => {
  it('returns null for closed status', () => {
    expect(computeSlaDueAt('closed', BASE, CONFIG)).toBeNull();
  });

  it('returns null for spam status', () => {
    expect(computeSlaDueAt('spam', BASE, CONFIG)).toBeNull();
  });

  it('adds 1 hour for new status', () => {
    expect(computeSlaDueAt('new', BASE, CONFIG)?.toISOString())
      .toBe('2026-05-16T11:00:00.000Z');
  });

  it('adds 24 hours for processing status', () => {
    expect(computeSlaDueAt('processing', BASE, CONFIG)?.toISOString())
      .toBe('2026-05-17T10:00:00.000Z');
  });

  it('adds 72 hours for quoted status', () => {
    expect(computeSlaDueAt('quoted', BASE, CONFIG)?.toISOString())
      .toBe('2026-05-19T10:00:00.000Z');
  });

  it('respects a custom hours value (fractional)', () => {
    const cfg: SlaConfig = { ...CONFIG, new: { hours: 0.5, yellow_pct: 50 } };
    expect(computeSlaDueAt('new', BASE, cfg)?.toISOString())
      .toBe('2026-05-16T10:30:00.000Z');
  });

  it('does not mutate the baseAt date', () => {
    const base = new Date(BASE);
    computeSlaDueAt('quoted', base, CONFIG);
    expect(base.toISOString()).toBe(BASE.toISOString());
  });
});

describe('computeSlaStatus', () => {
  const stage = { hours: 1, yellow_pct: 50 };

  it('returns green when slaDueAt is null', () => {
    expect(computeSlaStatus(null, BASE, stage)).toBe('green');
  });

  it('returns red when deadline is in the past', () => {
    const due = new Date(BASE.getTime() - 5 * 60_000);
    expect(computeSlaStatus(due, BASE, stage)).toBe('red');
  });

  it('returns red 1ms before the deadline boundary', () => {
    const due = new Date(BASE.getTime() - 1);
    expect(computeSlaStatus(due, BASE, stage)).toBe('red');
  });

  it('returns yellow exactly at the deadline (remaining = 0)', () => {
    // Documented edge: remaining = 0 is yellow, not green — because the
    // yellow check is `< yellowWindowMs` (strictly less than) and 0 is less
    // than any positive yellow window. The cron tick that catches the next
    // negative remaining flips it to red. See module JSDoc.
    expect(computeSlaStatus(new Date(BASE.getTime()), BASE, stage)).toBe('yellow');
  });

  it('returns yellow when remaining < yellow_pct of total', () => {
    // 1h total, 50% → flips at 30min remaining.
    const due = new Date(BASE.getTime() + 20 * 60_000);
    expect(computeSlaStatus(due, BASE, stage)).toBe('yellow');
  });

  it('returns yellow just below the threshold', () => {
    const due = new Date(BASE.getTime() + 30 * 60_000 - 1);
    expect(computeSlaStatus(due, BASE, stage)).toBe('yellow');
  });

  it('returns green exactly at the yellow threshold', () => {
    // remaining = 30min, not < 30min → green.
    const due = new Date(BASE.getTime() + 30 * 60_000);
    expect(computeSlaStatus(due, BASE, stage)).toBe('green');
  });

  it('returns green when comfortably ahead', () => {
    const due = new Date(BASE.getTime() + 50 * 60_000);
    expect(computeSlaStatus(due, BASE, stage)).toBe('green');
  });

  it('with yellow_pct=0, goes green → red (never yellow)', () => {
    const noYellow = { hours: 1, yellow_pct: 0 };
    expect(computeSlaStatus(new Date(BASE.getTime() + 1_000), BASE, noYellow))
      .toBe('green');
    expect(computeSlaStatus(new Date(BASE.getTime() - 1_000), BASE, noYellow))
      .toBe('red');
  });

  it('with yellow_pct=100, is yellow for the entire window until red', () => {
    const allYellow = { hours: 1, yellow_pct: 100 };
    expect(computeSlaStatus(new Date(BASE.getTime() + 59 * 60_000), BASE, allYellow))
      .toBe('yellow');
    expect(computeSlaStatus(new Date(BASE.getTime() + 1_000), BASE, allYellow))
      .toBe('yellow');
  });

  it('scales the yellow window with stage.hours (24h stage → 12h yellow at 50%)', () => {
    const procStage = { hours: 24, yellow_pct: 50 };
    expect(computeSlaStatus(new Date(BASE.getTime() + 13 * 3_600_000), BASE, procStage))
      .toBe('green');
    expect(computeSlaStatus(new Date(BASE.getTime() + 11 * 3_600_000), BASE, procStage))
      .toBe('yellow');
  });
});

describe('DEFAULT_SLA_CONFIG', () => {
  // Sentinel: if the code defaults drift from scripts/seed/dev-sla.sql, this
  // breaks before someone notices in QA.
  it('matches the seed defaults', () => {
    expect(DEFAULT_SLA_CONFIG).toEqual({
      new:        { hours: 1,  yellow_pct: 50 },
      processing: { hours: 24, yellow_pct: 50 },
      quoted:     { hours: 72, yellow_pct: 50 },
    });
  });
});

// ============================================================================
// D1-aware helpers — readSlaConfig + recomputeSla
// ============================================================================
//
// Minimal D1Database fake — just enough surface for our two SQL shapes
// ("SELECT … FROM inquiries WHERE id = ?", "SELECT value FROM site_settings
// WHERE key = ?", "UPDATE inquiries …"). We deliberately do NOT execute the
// SQL — the goal is to verify the function's contract (which rows it reads,
// when it writes, what it writes) without pulling in better-sqlite3 as a
// native dependency.

interface FakeInquiryRow {
  id: number;
  status: string;
  last_activity_at: string | null;
  sla_status: string | null;
  sla_due_at: string | null;
  /** Optional — only set on rows used by fetchSlaBreachedSnapshots tests. */
  customer_email?: string | null;
  /** Optional — same as customer_email. */
  customer_name?: string | null;
}

interface FakeDbOpts {
  inquiry?: FakeInquiryRow | null;
  /** Rows returned by `.all()` for the batch SELECT path. */
  inquiries?: FakeInquiryRow[];
  /**
   * undefined = site_settings row not present;
   * null      = row present with NULL value;
   * string    = row present with that JSON string.
   */
  configValue?: string | null;
  /** When true, all UPDATE.run() returns meta.changes = 0 (row not found). */
  notFound?: boolean;
}

function makeDb(opts: FakeDbOpts) {
  const writes: Array<{ sql: string; args: unknown[] }> = [];
  const updates: Array<{ slaStatus: string | null; slaDueAt: string | null; id: number }> = [];
  const reads = { inquiry: 0, config: 0, batch: 0, byIds: 0 };

  const buildStmt = (sql: string, args: unknown[] = []) => ({
    bind(...newArgs: unknown[]) {
      return buildStmt(sql, newArgs);
    },
    async first<T>() {
      if (sql.includes('FROM inquiries WHERE id')) {
        reads.inquiry++;
        return (opts.inquiry ?? null) as T | null;
      }
      if (sql.includes('site_settings')) {
        reads.config++;
        if (opts.configValue === undefined) return null;
        return { value: opts.configValue } as unknown as T;
      }
      return null;
    },
    async all<T>() {
      // `WHERE id IN (?, ?, …)` — used by fetchSlaBreachedSnapshots. Match
      // first because it's more specific than the batch SELECT below.
      if (/FROM\s+inquiries/i.test(sql) && /id\s+IN\s*\(/i.test(sql)) {
        reads.byIds++;
        const idSet = new Set(args as number[]);
        const matched = (opts.inquiries ?? []).filter((r) => idSet.has(r.id));
        return {
          results: matched as unknown as T[],
          success: true,
          meta: { changes: 0 },
        };
      }
      // Match the batch SELECT regardless of whitespace between clauses
      // (the production SQL is a multi-line template string).
      if (/FROM\s+inquiries/i.test(sql) && /status\s+IN\s*\(/i.test(sql)) {
        reads.batch++;
        return {
          results: (opts.inquiries ?? []) as unknown as T[],
          success: true,
          meta: { changes: 0 },
        };
      }
      return { results: [] as T[], success: true, meta: { changes: 0 } };
    },
    async run() {
      if (sql.startsWith('UPDATE inquiries')) {
        writes.push({ sql, args });
        // SLA-cache shape — keep the legacy convenience accessor for the
        // existing recomputeSla suite.
        if (sql.includes('SET sla_status')) {
          updates.push({
            slaStatus: args[0] as string | null,
            slaDueAt:  args[1] as string | null,
            id:        args[2] as number,
          });
        }
      } else if (/INSERT\s+INTO\s+inquiry_assignments/i.test(sql)) {
        // assignInquiry's history-row branch. Collected via the same
        // `writes` channel so the assignInquiry suite can assert the
        // exact bind args (inquiry_id, assigned_to, assigned_by, reason).
        // notFound has no effect here — INSERT meta.changes is always 1
        // when the column constraints are satisfied (fake doesn't model
        // FK violations).
        writes.push({ sql, args });
      }
      return { success: true, meta: { changes: opts.notFound ? 0 : 1 } };
    },
  });

  const db = {
    prepare(sql: string) {
      return buildStmt(sql);
    },
  } as unknown as D1Database;

  return { db, updates, writes, reads };
}

describe('readSlaConfig', () => {
  it('returns the parsed JSON when the row is well-formed', async () => {
    const cfg: SlaConfig = {
      new:        { hours: 2,  yellow_pct: 40 },
      processing: { hours: 48, yellow_pct: 60 },
      quoted:     { hours: 96, yellow_pct: 50 },
    };
    const { db } = makeDb({ configValue: JSON.stringify(cfg) });
    expect(await readSlaConfig(db)).toEqual(cfg);
  });

  it('falls back to DEFAULT when the row is absent', async () => {
    const { db } = makeDb({ configValue: undefined });
    expect(await readSlaConfig(db)).toEqual(DEFAULT_SLA_CONFIG);
  });

  it('falls back to DEFAULT when value is NULL', async () => {
    const { db } = makeDb({ configValue: null });
    expect(await readSlaConfig(db)).toEqual(DEFAULT_SLA_CONFIG);
  });

  it('falls back to DEFAULT when JSON is malformed', async () => {
    const { db } = makeDb({ configValue: '{not json' });
    expect(await readSlaConfig(db)).toEqual(DEFAULT_SLA_CONFIG);
  });

  it('falls back to DEFAULT when a stage is missing', async () => {
    const partial = JSON.stringify({
      new:        { hours: 1, yellow_pct: 50 },
      processing: { hours: 24, yellow_pct: 50 },
      // quoted intentionally missing
    });
    const { db } = makeDb({ configValue: partial });
    expect(await readSlaConfig(db)).toEqual(DEFAULT_SLA_CONFIG);
  });

  it('falls back to DEFAULT when a stage has the wrong shape', async () => {
    const wrong = JSON.stringify({
      new:        { hours: 'oops', yellow_pct: 50 },
      processing: { hours: 24,     yellow_pct: 50 },
      quoted:     { hours: 72,     yellow_pct: 50 },
    });
    const { db } = makeDb({ configValue: wrong });
    expect(await readSlaConfig(db)).toEqual(DEFAULT_SLA_CONFIG);
  });
});

describe('recomputeSla', () => {
  // Pin time everywhere so the assertions can name absolute due_at values.
  const NOW = new Date('2026-05-16T10:00:00.000Z');

  it('returns null fields and does not write when the row is missing', async () => {
    const { db, updates, reads } = makeDb({ inquiry: null });
    const result = await recomputeSla(db, 999, { now: NOW, config: DEFAULT_SLA_CONFIG });
    expect(result).toEqual({ updated: false, slaStatus: null, slaDueAt: null });
    expect(updates).toEqual([]);
    expect(reads.inquiry).toBe(1);
    expect(reads.config).toBe(0); // config is injected, so readSlaConfig not called
  });

  it('writes computed status/dueAt for a fresh new-status inquiry', async () => {
    // last_activity_at = 10:00 - 10min, status='new' (1h SLA window).
    // dueAt = 09:50 + 1h = 10:50; remaining = 50min; yellow window = 30min.
    // 50min >= 30min → green.
    const { db, updates } = makeDb({
      inquiry: {
        id: 1, status: 'new',
        last_activity_at: '2026-05-16T09:50:00.000Z',
        sla_status: null,  // not yet cached
        sla_due_at: null,
      },
    });
    const result = await recomputeSla(db, 1, { now: NOW, config: DEFAULT_SLA_CONFIG });
    expect(result.updated).toBe(true);
    expect(result.slaStatus).toBe('green');
    expect(result.slaDueAt?.toISOString()).toBe('2026-05-16T10:50:00.000Z');
    expect(updates).toEqual([
      { slaStatus: 'green', slaDueAt: '2026-05-16T10:50:00.000Z', id: 1 },
    ]);
  });

  it('writes null status/dueAt for closed inquiry when cache disagrees', async () => {
    const { db, updates } = makeDb({
      inquiry: {
        id: 2, status: 'closed',
        last_activity_at: '2026-05-16T09:00:00.000Z',
        sla_status: 'green',  // stale cache
        sla_due_at: '2026-05-16T10:00:00.000Z',
      },
    });
    const result = await recomputeSla(db, 2, { now: NOW, config: DEFAULT_SLA_CONFIG });
    expect(result.updated).toBe(true);
    expect(result.slaStatus).toBeNull();
    expect(result.slaDueAt).toBeNull();
    expect(updates).toEqual([{ slaStatus: null, slaDueAt: null, id: 2 }]);
  });

  it('skips UPDATE when cached values already match (idempotent)', async () => {
    const { db, updates } = makeDb({
      inquiry: {
        id: 3, status: 'new',
        last_activity_at: '2026-05-16T09:50:00.000Z',
        sla_status: 'green',  // already correct
        sla_due_at: '2026-05-16T10:50:00.000Z',
      },
    });
    const result = await recomputeSla(db, 3, { now: NOW, config: DEFAULT_SLA_CONFIG });
    expect(result.updated).toBe(false);
    expect(result.slaStatus).toBe('green');
    expect(updates).toEqual([]);
  });

  it('writes red when the deadline has passed', async () => {
    // last_activity_at = 10:00 - 90min, status='new' (1h window) → overdue 30min.
    const { db, updates } = makeDb({
      inquiry: {
        id: 4, status: 'new',
        last_activity_at: '2026-05-16T08:30:00.000Z',
        sla_status: 'yellow',
        sla_due_at: '2026-05-16T09:30:00.000Z',
      },
    });
    const result = await recomputeSla(db, 4, { now: NOW, config: DEFAULT_SLA_CONFIG });
    expect(result.updated).toBe(true);
    expect(result.slaStatus).toBe('red');
    expect(updates[0]?.slaStatus).toBe('red');
  });

  it('anchors on now when last_activity_at is NULL (legacy row)', async () => {
    // No backfill anchor → use NOW as baseAt → full 1h window → green.
    const { db, updates } = makeDb({
      inquiry: {
        id: 5, status: 'new',
        last_activity_at: null,
        sla_status: null,
        sla_due_at: null,
      },
    });
    const result = await recomputeSla(db, 5, { now: NOW, config: DEFAULT_SLA_CONFIG });
    expect(result.updated).toBe(true);
    expect(result.slaStatus).toBe('green');
    // dueAt = NOW + 1h.
    expect(result.slaDueAt?.toISOString()).toBe('2026-05-16T11:00:00.000Z');
    expect(updates[0]?.slaDueAt).toBe('2026-05-16T11:00:00.000Z');
  });

  it('reads config from D1 when not injected', async () => {
    const { db, reads } = makeDb({
      inquiry: {
        id: 6, status: 'new',
        last_activity_at: '2026-05-16T09:50:00.000Z',
        sla_status: 'green',
        sla_due_at: '2026-05-16T10:50:00.000Z',  // matches DEFAULT computation
      },
      configValue: JSON.stringify(DEFAULT_SLA_CONFIG),
    });
    await recomputeSla(db, 6, { now: NOW });
    expect(reads.config).toBe(1);
  });
});

describe('markStatusTransitioned', () => {
  const NOW = new Date('2026-05-16T10:00:00.000Z');
  const ISO = NOW.toISOString();

  it('issues UPDATE with status + ISO timestamps for a first non-spam transition', async () => {
    const { db, writes } = makeDb({
      inquiry: { id: 1, status: 'processing', last_activity_at: ISO, sla_status: null, sla_due_at: null },
      configValue: JSON.stringify(DEFAULT_SLA_CONFIG),
    });
    const r = await markStatusTransitioned(db, 1, 'processing', { now: NOW });
    expect(r.found).toBe(true);
    const statusWrite = writes.find((w) => w.sql.includes('SET status'));
    // Order: status, responded_at-or-null, last_activity_at, id
    expect(statusWrite?.args).toEqual(['processing', ISO, ISO, 1]);
  });

  it('passes NULL for responded_at when transitioning to spam', async () => {
    const { db, writes } = makeDb({
      inquiry: { id: 2, status: 'spam', last_activity_at: ISO, sla_status: null, sla_due_at: null },
      configValue: JSON.stringify(DEFAULT_SLA_CONFIG),
    });
    await markStatusTransitioned(db, 2, 'spam', { now: NOW });
    const statusWrite = writes.find((w) => w.sql.includes('SET status'));
    expect(statusWrite?.args).toEqual(['spam', null, ISO, 2]);
  });

  it('returns found:false and skips recomputeSla when no row matches', async () => {
    const { db, writes, reads } = makeDb({ notFound: true });
    const r = await markStatusTransitioned(db, 999, 'processing', { now: NOW });
    expect(r.found).toBe(false);
    expect(r.sla).toBeNull();
    // Only the parent UPDATE attempt was made; no SELECT for SLA recompute.
    expect(reads.inquiry).toBe(0);
    expect(writes.filter((w) => w.sql.includes('sla_status'))).toEqual([]);
  });

  it('chains into recomputeSla after a successful parent UPDATE', async () => {
    const { db, reads, writes } = makeDb({
      inquiry: {
        id: 3, status: 'processing',
        last_activity_at: '2026-05-16T09:30:00.000Z',
        sla_status: null, sla_due_at: null,
      },
      configValue: JSON.stringify(DEFAULT_SLA_CONFIG),
    });
    await markStatusTransitioned(db, 3, 'processing', { now: NOW });
    // recomputeSla SELECT'd the inquiry once, then wrote the SLA cache.
    expect(reads.inquiry).toBe(1);
    expect(writes.length).toBe(2);
    expect(writes[0]?.sql).toContain('SET status');
    expect(writes[1]?.sql).toContain('SET sla_status');
  });

  it('uses Date.now() when opts.now is omitted (shape smoke test)', async () => {
    const { db, writes } = makeDb({
      inquiry: { id: 4, status: 'processing', last_activity_at: null, sla_status: null, sla_due_at: null },
      configValue: JSON.stringify(DEFAULT_SLA_CONFIG),
    });
    await markStatusTransitioned(db, 4, 'processing');
    const statusWrite = writes.find((w) => w.sql.includes('SET status'));
    expect(statusWrite?.args[0]).toBe('processing');
    // ISO 8601 ends with Z when serialized via toISOString().
    expect(typeof statusWrite?.args[1]).toBe('string');
    expect((statusWrite?.args[1] as string).endsWith('Z')).toBe(true);
    expect(statusWrite?.args[3]).toBe(4);
  });
});

describe('markAdminResponse', () => {
  const NOW = new Date('2026-05-16T10:00:00.000Z');
  const ISO = NOW.toISOString();

  it('issues a single UPDATE with COALESCE(responded_at, ?) + last_activity_at = ? + id', async () => {
    const { db, writes } = makeDb({
      inquiry: { id: 1, status: 'new',
        last_activity_at: '2026-05-16T09:00:00.000Z',
        sla_status: null, sla_due_at: null },
      configValue: JSON.stringify(DEFAULT_SLA_CONFIG),
    });
    const r = await markAdminResponse(db, 1, { now: NOW });
    expect(r.found).toBe(true);
    // The first write is the parent UPDATE; the second is the SLA cache.
    const parent = writes[0];
    // Args: COALESCE-responded_at-fallback, last_activity_at, id
    expect(parent?.args).toEqual([ISO, ISO, 1]);
  });

  it('parent UPDATE uses COALESCE so an existing responded_at is preserved at the SQL layer', async () => {
    // The fake D1 does not interpret SQL; this test pins the literal text so a
    // future refactor that drops COALESCE (e.g. a naive `SET responded_at = ?`)
    // would fail here. SPEC §1.4 requires the first response timestamp to be
    // sticky across subsequent messages/notes.
    const { db, writes } = makeDb({
      inquiry: { id: 1, status: 'new', last_activity_at: ISO,
        sla_status: null, sla_due_at: null },
      configValue: JSON.stringify(DEFAULT_SLA_CONFIG),
    });
    await markAdminResponse(db, 1, { now: NOW });
    const parent = writes[0];
    expect(parent?.sql).toContain('COALESCE(responded_at,');
    expect(parent?.sql).not.toContain('SET status');  // status untouched
  });

  it('returns found:false and skips recomputeSla when no row matches', async () => {
    const { db, writes, reads } = makeDb({ notFound: true });
    const r = await markAdminResponse(db, 999, { now: NOW });
    expect(r.found).toBe(false);
    expect(r.sla).toBeNull();
    // No SLA SELECT issued — parent UPDATE short-circuited the cascade.
    expect(reads.inquiry).toBe(0);
    expect(writes.filter((w) => w.sql.includes('sla_status'))).toEqual([]);
  });

  it('chains into recomputeSla after a successful parent UPDATE', async () => {
    const { db, reads, writes } = makeDb({
      inquiry: {
        id: 3, status: 'new',
        last_activity_at: '2026-05-16T09:00:00.000Z',
        sla_status: null, sla_due_at: null,
      },
      configValue: JSON.stringify(DEFAULT_SLA_CONFIG),
    });
    await markAdminResponse(db, 3, { now: NOW });
    // recomputeSla SELECT'd the inquiry once, then wrote the SLA cache.
    expect(reads.inquiry).toBe(1);
    expect(writes.length).toBe(2);
    expect(writes[0]?.sql).toContain('responded_at');
    expect(writes[1]?.sql).toContain('SET sla_status');
  });

  it('uses Date.now() when opts.now is omitted (shape smoke test)', async () => {
    const { db, writes } = makeDb({
      inquiry: { id: 4, status: 'new', last_activity_at: null,
        sla_status: null, sla_due_at: null },
      configValue: JSON.stringify(DEFAULT_SLA_CONFIG),
    });
    await markAdminResponse(db, 4);
    const parent = writes[0];
    expect(typeof parent?.args[0]).toBe('string');
    expect((parent?.args[0] as string).endsWith('Z')).toBe(true);
    // Both timestamp slots get the same ISO — same `now`.
    expect(parent?.args[0]).toBe(parent?.args[1]);
    expect(parent?.args[2]).toBe(4);
  });
});

describe('recomputeSlaBatch', () => {
  const NOW = new Date('2026-05-16T10:00:00.000Z');

  it('returns zero counts when no rows are returned', async () => {
    const { db, writes } = makeDb({ inquiries: [] });
    const r = await recomputeSlaBatch(db, { now: NOW, config: DEFAULT_SLA_CONFIG });
    expect(r).toEqual({ scanned: 0, updated: 0, newlyBreached: [] });
    expect(writes).toEqual([]);
  });

  it('skips UPDATE for rows whose cache is already aligned', async () => {
    // last_activity_at = 09:30 + 1h = 10:30, now = 10:00 → 30min remaining
    // yellowWindowMs = 30min (50% of 1h) → 30min NOT < 30min → green.
    const { db, writes } = makeDb({
      inquiries: [{
        id: 1, status: 'new',
        last_activity_at: '2026-05-16T09:30:00.000Z',
        sla_status: 'green',                            // already aligned
        sla_due_at: '2026-05-16T10:30:00.000Z',         // already aligned
      }],
    });
    const r = await recomputeSlaBatch(db, { now: NOW, config: DEFAULT_SLA_CONFIG });
    expect(r).toEqual({ scanned: 1, updated: 0, newlyBreached: [] });
    expect(writes).toEqual([]);
  });

  it('writes when sla_status or sla_due_at is stale (NULL cache)', async () => {
    const { db, writes } = makeDb({
      inquiries: [{
        id: 2, status: 'new',
        last_activity_at: '2026-05-16T09:50:00.000Z',  // 10min ago
        sla_status: null,
        sla_due_at: null,
      }],
    });
    const r = await recomputeSlaBatch(db, { now: NOW, config: DEFAULT_SLA_CONFIG });
    expect(r.scanned).toBe(1);
    expect(r.updated).toBe(1);
    expect(r.newlyBreached).toEqual([]);
    // 50min remaining ≥ 30min yellow window → green.
    expect(writes[0]?.args).toEqual(['green', '2026-05-16T10:50:00.000Z', 2]);
  });

  it('records a newly-breached id when status flips into red', async () => {
    // 90min ago + 1h = 30min ago → already overdue → red.
    const { db, writes } = makeDb({
      inquiries: [{
        id: 3, status: 'new',
        last_activity_at: '2026-05-16T08:30:00.000Z',
        sla_status: 'yellow',                           // previously yellow
        sla_due_at: '2026-05-16T09:30:00.000Z',
      }],
    });
    const r = await recomputeSlaBatch(db, { now: NOW, config: DEFAULT_SLA_CONFIG });
    expect(r.newlyBreached).toEqual([3]);
    expect(writes[0]?.args[0]).toBe('red');
  });

  it('does NOT re-report rows that were already red', async () => {
    // Same overdue state as above, but previous cache already 'red' — the
    // cron should NOT enqueue another breach notification. sla_due_at is
    // also already aligned, so no UPDATE either.
    const { db, writes } = makeDb({
      inquiries: [{
        id: 4, status: 'new',
        last_activity_at: '2026-05-16T08:30:00.000Z',
        sla_status: 'red',
        sla_due_at: '2026-05-16T09:30:00.000Z',
      }],
    });
    const r = await recomputeSlaBatch(db, { now: NOW, config: DEFAULT_SLA_CONFIG });
    expect(r.newlyBreached).toEqual([]);
    expect(r.updated).toBe(0);
    expect(writes).toEqual([]);
  });

  it('handles a mixed batch (aligned + stale + newly breached)', async () => {
    const { db, writes } = makeDb({
      inquiries: [
        // #1: aligned, no write.
        {
          id: 1, status: 'new',
          last_activity_at: '2026-05-16T09:30:00.000Z',
          sla_status: 'green',
          sla_due_at: '2026-05-16T10:30:00.000Z',
        },
        // #2: stale (null cache), needs UPDATE.
        {
          id: 2, status: 'new',
          last_activity_at: '2026-05-16T09:50:00.000Z',
          sla_status: null,
          sla_due_at: null,
        },
        // #3: newly breached, needs UPDATE + breach.
        {
          id: 3, status: 'new',
          last_activity_at: '2026-05-16T08:30:00.000Z',
          sla_status: 'yellow',
          sla_due_at: '2026-05-16T09:30:00.000Z',
        },
      ],
    });
    const r = await recomputeSlaBatch(db, { now: NOW, config: DEFAULT_SLA_CONFIG });
    expect(r.scanned).toBe(3);
    expect(r.updated).toBe(2);
    expect(r.newlyBreached).toEqual([3]);
    expect(writes.map((w) => w.args[2])).toEqual([2, 3]); // ids written, in order
  });

  it('skips the readSlaConfig SELECT when opts.config is injected', async () => {
    const { db, reads } = makeDb({
      inquiries: [{
        id: 1, status: 'new',
        last_activity_at: '2026-05-16T09:30:00.000Z',
        sla_status: 'green',
        sla_due_at: '2026-05-16T10:30:00.000Z',
      }],
    });
    await recomputeSlaBatch(db, { now: NOW, config: DEFAULT_SLA_CONFIG });
    expect(reads.config).toBe(0);
    expect(reads.batch).toBe(1);
  });
});

describe('fetchSlaBreachedSnapshots', () => {
  const NOW = new Date('2026-05-16T10:00:00.000Z');

  it('returns an empty list and issues no query when ids is empty', async () => {
    const { db, reads } = makeDb({ inquiries: [] });
    const result = await fetchSlaBreachedSnapshots(db, [], NOW);
    expect(result).toEqual([]);
    expect(reads.byIds).toBe(0);
  });

  it('maps customer fields and computes overdueMinutes for each id', async () => {
    // id=1: sla_due_at = 09:30, now = 10:00 → 30min overdue.
    // id=2: sla_due_at = 09:05, now = 10:00 → 55min overdue.
    const { db, reads } = makeDb({
      inquiries: [
        {
          id: 1, status: 'new',
          last_activity_at: '2026-05-16T08:30:00.000Z',
          sla_status: 'red',
          sla_due_at: '2026-05-16T09:30:00.000Z',
          customer_email: 'a@example.com',
          customer_name: 'Alice',
        },
        {
          id: 2, status: 'processing',
          last_activity_at: '2026-05-15T09:05:00.000Z',
          sla_status: 'red',
          sla_due_at: '2026-05-16T09:05:00.000Z',
          customer_email: 'b@example.com',
          customer_name: 'Bob',
        },
      ],
    });
    const result = await fetchSlaBreachedSnapshots(db, [1, 2], NOW);
    expect(result).toEqual([
      { id: 1, status: 'new',        customerEmail: 'a@example.com', customerName: 'Alice', overdueMinutes: 30 },
      { id: 2, status: 'processing', customerEmail: 'b@example.com', customerName: 'Bob',   overdueMinutes: 55 },
    ]);
    expect(reads.byIds).toBe(1);
  });

  it('coerces NULL customer_email / customer_name to empty strings', async () => {
    const { db } = makeDb({
      inquiries: [{
        id: 7, status: 'quoted',
        last_activity_at: '2026-05-13T10:00:00.000Z',
        sla_status: 'red',
        sla_due_at: '2026-05-16T09:00:00.000Z',  // 60min overdue
        customer_email: null,
        customer_name: null,
      }],
    });
    const [snap] = await fetchSlaBreachedSnapshots(db, [7], NOW);
    expect(snap.customerEmail).toBe('');
    expect(snap.customerName).toBe('');
    expect(snap.overdueMinutes).toBe(60);
  });

  it('drops rows whose status flipped out of an SLA stage between batch and fetch', async () => {
    // Race condition: recomputeSlaBatch flagged id=9 as newlyBreached, but an
    // admin closed it (or marked it spam) before this fetch ran. The snapshot
    // skips such rows so the cron does not enqueue a stale breach.
    const { db } = makeDb({
      inquiries: [
        { id: 8, status: 'new',
          last_activity_at: '2026-05-16T08:30:00.000Z',
          sla_status: 'red', sla_due_at: '2026-05-16T09:30:00.000Z',
          customer_email: 'k@example.com', customer_name: 'Kate' },
        { id: 9, status: 'closed',
          last_activity_at: '2026-05-16T08:30:00.000Z',
          sla_status: 'red', sla_due_at: '2026-05-16T09:30:00.000Z',
          customer_email: 'r@example.com', customer_name: 'Race' },
      ],
    });
    const result = await fetchSlaBreachedSnapshots(db, [8, 9], NOW);
    expect(result.map((s) => s.id)).toEqual([8]);
  });

  it('clamps overdueMinutes to 0 when sla_due_at is NULL or in the future', async () => {
    // sla_due_at NULL should not happen in practice for a row flagged red,
    // but we want a defensive 0 instead of a NaN that crashes the renderer.
    // Also covers the (theoretically impossible) "due_at is in the future"
    // race: clamp to 0 rather than letting Math.floor produce a negative.
    const { db } = makeDb({
      inquiries: [
        { id: 11, status: 'new',
          last_activity_at: '2026-05-16T08:30:00.000Z',
          sla_status: 'red', sla_due_at: null,
          customer_email: 'n@example.com', customer_name: 'Null' },
        { id: 12, status: 'new',
          last_activity_at: '2026-05-16T10:00:00.000Z',
          sla_status: 'red', sla_due_at: '2026-05-16T11:00:00.000Z',
          customer_email: 'f@example.com', customer_name: 'Future' },
      ],
    });
    const result = await fetchSlaBreachedSnapshots(db, [11, 12], NOW);
    expect(result.map((s) => s.overdueMinutes)).toEqual([0, 0]);
  });
});

describe('assignInquiry', () => {
  const NOW = new Date('2026-05-17T10:00:00.000Z');
  const ISO = NOW.toISOString();

  // Filter helper to pluck the parent UPDATE and the history INSERT
  // out of the shared `writes` channel — keeps each assertion focused.
  const findUpdate = (writes: Array<{ sql: string; args: unknown[] }>) =>
    writes.find((w) => w.sql.startsWith('UPDATE inquiries'));
  const findInsert = (writes: Array<{ sql: string; args: unknown[] }>) =>
    writes.find((w) => /INSERT\s+INTO\s+inquiry_assignments/i.test(w.sql));

  it('assigns: UPDATEs main row and INSERTs a history row', async () => {
    // fake D1 returns meta.changes = 1 by default (no notFound), so the
    // UPDATE is treated as "row found" and the helper proceeds to the
    // history INSERT.
    const { db, writes } = makeDb({});
    const r = await assignInquiry(db, 42, 'u-sales-1', {
      now: NOW,
      assignedBy: 'admin-7',
      reason: 'manual',
    });
    expect(r).toEqual({ found: true, assignedTo: 'u-sales-1', assignedAt: ISO });

    const update = findUpdate(writes);
    // Args order: assigned_to, assigned_at, id (matches helper SQL).
    expect(update?.args).toEqual(['u-sales-1', ISO, 42]);

    const insert = findInsert(writes);
    // Args order: inquiry_id, assigned_to, assigned_by, reason.
    expect(insert?.args).toEqual([42, 'u-sales-1', 'admin-7', 'manual']);
  });

  it('unassigns: UPDATEs main row with nulls and SKIPS the history INSERT', async () => {
    // SPEC §3.1: `assignedTo: null` means unassign. The history table has
    // `assigned_to NOT NULL`, so we deliberately do not write a row there
    // — the route's admin_audit_log entry is the sole trail.
    const { db, writes } = makeDb({});
    const r = await assignInquiry(db, 42, null, {
      now: NOW,
      assignedBy: 'admin-7',
    });
    expect(r).toEqual({ found: true, assignedTo: null, assignedAt: null });

    const update = findUpdate(writes);
    expect(update?.args).toEqual([null, null, 42]);

    // Critical: zero history rows on the unassign path.
    expect(findInsert(writes)).toBeUndefined();
  });

  it('returns found:false and skips the history INSERT when no row matches', async () => {
    const { db, writes } = makeDb({ notFound: true });
    const r = await assignInquiry(db, 999, 'u-sales-1', {
      now: NOW,
      assignedBy: 'admin-7',
    });
    expect(r).toEqual({ found: false, assignedTo: null, assignedAt: null });

    // Parent UPDATE was attempted (we always issue it to discover the row's
    // existence), but the history INSERT must NOT have run on the 0-changes
    // path — otherwise we'd leave orphan audit rows pointing to deleted /
    // non-existent inquiries.
    expect(findInsert(writes)).toBeUndefined();
  });

  it('passes opts.assignedBy through to the history row verbatim', async () => {
    const { db, writes } = makeDb({});
    await assignInquiry(db, 42, 'u-sales-1', {
      now: NOW,
      assignedBy: 'admin-special',
      reason: 'rule:auto-cn',
    });
    expect(findInsert(writes)?.args[2]).toBe('admin-special');
  });

  it('defaults reason to "manual" when opts.reason is omitted', async () => {
    // The helper's contract: reason ?? 'manual'. The route layer relies on
    // this so manual PATCH /:id/assign calls without an explicit reason
    // land with a non-NULL value in `inquiry_assignments.reason` (which is
    // useful for filtering manual vs. auto-assigned history later).
    const { db, writes } = makeDb({});
    await assignInquiry(db, 42, 'u-sales-1', {
      now: NOW,
      assignedBy: 'admin-7',
      // reason intentionally omitted
    });
    expect(findInsert(writes)?.args[3]).toBe('manual');
  });

  it('passes opts.assignedBy = null through to the history row (auto-assign case)', async () => {
    // SPEC §2.1: inquiry_assignments.assigned_by is NULL when auto-assigned.
    // The future autoAssignNew() caller will pass `assignedBy: null` here.
    const { db, writes } = makeDb({});
    await assignInquiry(db, 42, 'u-sales-1', {
      now: NOW,
      assignedBy: null,
      reason: 'rule:default-round-robin',
    });
    const insert = findInsert(writes);
    expect(insert?.args[2]).toBeNull();
    expect(insert?.args[3]).toBe('rule:default-round-robin');
  });

  it('uses Date.now() and produces ISO 8601 when opts.now is omitted', async () => {
    const { db, writes } = makeDb({});
    const r = await assignInquiry(db, 42, 'u-sales-1', {
      assignedBy: 'admin-7',
    });
    expect(typeof r.assignedAt).toBe('string');
    expect((r.assignedAt as string).endsWith('Z')).toBe(true);

    const update = findUpdate(writes);
    // Same ISO must appear in both the result and the bind args.
    expect(update?.args[1]).toBe(r.assignedAt);
  });
});

