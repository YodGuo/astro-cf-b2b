import { Hono } from 'hono';
import { requireAdmin } from './middleware/requireAdmin';
import { AUDIT_ACTIONS, AUDIT_TARGETS, writeAuditAsync } from './audit';
import {
  COLLECTIONS,
  type Collection,
  isCollection,
  SCHEMA_BY_COLLECTION,
  SLUG_FIELD,
  TABLE_BY_COLLECTION,
} from './cms-schemas';
import { adminComments } from './comment-routes';
import { adminInquiry } from './inquiry-routes';
import { makeSlug, renderMarkdown } from './markdown';
import { readSettingsFromDb, settingsSchema, writeSettings } from './settings';
import { aiRoutes } from './ai-routes';
import { webhookRoutes } from './webhook-routes';
import { revisionRoutes } from './revision-routes';
import { gscRoutes } from './gsc-routes';
import { seoDashboardRoutes, cronTopics } from './seo-routes';
import { userRoutes } from './user-routes';
import { notificationRoutes } from './notification-routes';
import { apiConfigRoutes } from './api-config-routes';
import { translationRoutes } from './translation-routes';
import { dashboardRoutes } from './dashboard-routes';

/**
 * Hono sub-router mounted at /api/admin/*. CMS content lives in D1
 * (cms_products / cms_news / cms_faq); a global middleware verifies the
 * caller has role='admin' and writes to admin_audit_log on every mutation.
 *
 * Optimistic concurrency: clients send `expectedUpdatedAt` on PUT/DELETE.
 * Mismatch ⇒ 412 (UPDATE ... WHERE updated_at = ? returns meta.changes=0).
 */

type Variables = {
  admin: { id: string; email: string; name: string };
  ip: string;
};

export const adminApp = new Hono<{ Bindings: Env; Variables: Variables }>();

// ─── auth gate ──────────────────────────────────────────────────────────────

adminApp.use('*', requireAdmin());

// ─── helpers ────────────────────────────────────────────────────────────────

function requireCollection(c: { req: { param: (k: string) => string } }): Collection {
  const col = c.req.param('collection');
  if (!isCollection(col)) {
    throw Object.assign(new Error(`Unknown collection: ${col}`), { status: 400 });
  }
  return col;
}

interface CmsRow {
  id: number;
  slug: string;
  status: string;
  body_md: string;
  body_html: string;
  created_at: string;
  updated_at: string;
  updated_by: string | null;
  // collection-specific fields are merged in by the caller
  [key: string]: unknown;
}

/** SQL column lists per collection — kept narrow to avoid leaking body_html
 *  into the list view (saves payload). */
const LIST_COLS: Record<Collection, string> = {
  products:
    'id, slug, title, description, image, featured, published_at, tags, specs, status, updated_at, updated_by',
  news:
    'id, slug, title, excerpt, author, published_at, tags, status, updated_at, updated_by',
  faq:
    'id, slug, question, category, display_order, status, updated_at, updated_by',
};

const FULL_COLS: Record<Collection, string> = {
  products:
    'id, slug, title, description, image, featured, published_at, tags, specs, body_md, body_html, status, created_at, updated_at, updated_by',
  news:
    'id, slug, title, excerpt, author, published_at, tags, body_md, body_html, status, created_at, updated_at, updated_by',
  faq:
    'id, slug, question, category, display_order, body_md, body_html, status, created_at, updated_at, updated_by',
};

function buildBindings(collection: string, data: Record<string, unknown>): { cols: string[]; vals: unknown[] } {
  const cols: string[] = [];
  const vals: unknown[] = [];

  const add = (col: string, val: unknown) => { cols.push(col); vals.push(val); };

  if (data.title !== undefined) add('title', data.title);
  if (data.slug !== undefined) add('slug', data.slug);
  if (data.description !== undefined) add('description', data.description);
  if (data.excerpt !== undefined) add('excerpt', data.excerpt);
  if (data.bodyMd !== undefined) add('body_md', data.bodyMd);
  if (data.bodyHtml !== undefined) add('body_html', data.bodyHtml);
  if (data.tags !== undefined) add('tags', JSON.stringify(data.tags));
  if (data.publishedAt !== undefined) add('published_at', data.publishedAt);
  if (data.category !== undefined) add('category', data.category);
  if (data.displayOrder !== undefined) add('display_order', data.displayOrder);
  if (data.status !== undefined) add('status', data.status);

  if (collection === 'products') {
    if (data.specs !== undefined) add('specs', JSON.stringify(data.specs));
    if (data.images !== undefined) add('images', JSON.stringify(data.images));
    if (data.priceRange !== undefined) add('price_range', data.priceRange);
    if (data.moq !== undefined) add('moq', data.moq);
    if (data.sku !== undefined) add('sku', data.sku);
  }

  if (collection === 'faq') {
    if (data.question !== undefined) add('question', data.question);
    if (data.answer !== undefined) add('answer', data.answer);
  }

  return { cols, vals };
}

/** Convert a D1 row back into something the editor expects (camelCase + tags as array). */
function rowToFrontmatter(col: Collection, row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  switch (col) {
    case 'products':
      out.title = row.title;
      out.description = row.description;
      out.image = row.image;
      out.featured = !!row.featured;
      out.publishedAt = row.published_at;
      out.tags = parseTags(row.tags);
      out.specs = parseSpecs(row.specs);
      break;
    case 'news':
      out.title = row.title;
      out.excerpt = row.excerpt;
      out.author = row.author;
      out.publishedAt = row.published_at;
      out.tags = parseTags(row.tags);
      break;
    case 'faq':
      out.question = row.question;
      out.category = row.category;
      out.displayOrder = row.display_order;
      break;
  }
  return out;
}

function parseTags(raw: unknown): string[] {
  if (typeof raw !== 'string' || !raw) return [];
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function parseSpecs(raw: unknown): { label: string; value: string }[] {
  if (typeof raw !== 'string' || !raw) return [];
  try {
    const v = JSON.parse(raw);
    if (!Array.isArray(v)) return [];
    return v.filter(
      (x): x is { label: string; value: string } =>
        typeof x === 'object' && x !== null &&
        typeof x.label === 'string' && x.label.length > 0 &&
        typeof x.value === 'string' && x.value.length > 0,
    );
  } catch {
    return [];
  }
}

function targetTypeFor(col: Collection): 'product' | 'news' | 'faq' {
  return col === 'products' ? 'product' : col;
}

// ─── CMS CRUD ───────────────────────────────────────────────────────────────

adminApp.get('/cms/collections', (c) => c.json({ collections: COLLECTIONS }));

adminApp.get('/cms/:collection', async (c) => {
  const col = requireCollection(c);
  const status = c.req.query('status'); // 'draft' | 'published' | undefined (= all)
  const limit = Math.min(Math.max(Number(c.req.query('limit') ?? '50'), 1), 200);
  const offset = Math.max(Number(c.req.query('offset') ?? '0'), 0);
  const table = TABLE_BY_COLLECTION[col];

  let whereSql = '';
  const args: (string | number)[] = [];
  if (status === 'draft' || status === 'published') {
    whereSql = ' WHERE status = ?';
    args.push(status);
  }

  const orderSql = col === 'faq' ? ' ORDER BY category, display_order, slug' : ' ORDER BY updated_at DESC';

  const listSql = `SELECT ${LIST_COLS[col]} FROM ${table}${whereSql}${orderSql} LIMIT ? OFFSET ?`;
  const countSql = `SELECT COUNT(*) AS n FROM ${table}${whereSql}`;

  const [listResult, countResult] = await Promise.all([
    c.env.DB.prepare(listSql).bind(...args, limit, offset).all<Record<string, unknown>>(),
    c.env.DB.prepare(countSql).bind(...args).first<{ n: number }>(),
  ]);

  const entries = (listResult.results ?? []).map((row) => ({
    slug: row.slug as string,
    status: row.status as string,
    updatedAt: row.updated_at as string,
    updatedBy: row.updated_by as string | null,
    frontmatter: rowToFrontmatter(col, row),
  }));

  return c.json({ entries, total: countResult?.n ?? entries.length });
});

adminApp.get('/cms/:collection/:slug', async (c) => {
  const col = requireCollection(c);
  const slug = c.req.param('slug');
  const table = TABLE_BY_COLLECTION[col];
  const row = await c.env.DB
    .prepare(`SELECT ${FULL_COLS[col]} FROM ${table} WHERE slug = ?`)
    .bind(slug)
    .first<Record<string, unknown>>();
  if (!row) return c.json({ error: 'not found' }, 404);
  return c.json({
    entry: {
      slug,
      status: row.status,
      bodyMd: row.body_md,
      bodyHtml: row.body_html,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      updatedBy: row.updated_by,
      frontmatter: rowToFrontmatter(col, row),
    },
  });
});

adminApp.post('/cms/:collection', async (c) => {
  const col = requireCollection(c);
  const admin = c.get('admin');
  const body = await c.req.json<{
    frontmatter: Record<string, unknown>;
    bodyMd: string;
    slug?: string;
    status?: 'draft' | 'published';
  }>();

  const parsed = SCHEMA_BY_COLLECTION[col].safeParse(body.frontmatter);
  if (!parsed.success) return c.json({ error: 'validation', issues: parsed.error.issues }, 422);
  const fm = parsed.data as Record<string, unknown>;

  const titleField = SLUG_FIELD[col];
  const slug = (body.slug?.trim() || makeSlug(String(fm[titleField] ?? '')));
  if (!slug) return c.json({ error: `Cannot derive slug from "${titleField}"` }, 422);

  const status = body.status === 'published' ? 'published' : 'draft';
  const { cols: fmCols, vals: fmVals } = buildBindings(col, fm);
  const bodyMd = body.bodyMd ?? '';
  const bodyHtml = renderMarkdown(bodyMd);
  const table = TABLE_BY_COLLECTION[col];

  const cols = ['slug', ...fmCols, 'body_md', 'body_html', 'status', 'updated_by'];
  const placeholders = cols.map(() => '?').join(', ');
  const values = [slug, ...fmVals, bodyMd, bodyHtml, status, admin.email];

  try {
    await c.env.DB
      .prepare(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${placeholders})`)
      .bind(...values)
      .run();
  } catch (err: unknown) {
    if (String(err).includes('UNIQUE')) {
      return c.json({ error: `slug already exists: ${slug}` }, 409);
    }
    throw err;
  }

  const created = await c.env.DB
    .prepare(`SELECT id, updated_at FROM ${table} WHERE slug = ?`)
    .bind(slug)
    .first<{ id: number; updated_at: string }>();

  writeAuditAsync(c.env.DB, {
    adminEmail: admin.email,
    action: 'cms.create',
    targetType: targetTypeFor(col),
    detail: { slug, status, id: created?.id },
    ip: c.get('ip'),
  }, c.executionCtx);

  return c.json({ slug, status, updatedAt: created?.updated_at });
});

adminApp.put('/cms/:collection/:slug', async (c) => {
  const col = requireCollection(c);
  const slug = c.req.param('slug');
  const admin = c.get('admin');
  const body = await c.req.json<{
    frontmatter: Record<string, unknown>;
    bodyMd: string;
    expectedUpdatedAt: string;
    status?: 'draft' | 'published';
  }>();

  if (!body.expectedUpdatedAt) return c.json({ error: 'expectedUpdatedAt required' }, 400);
  const parsed = SCHEMA_BY_COLLECTION[col].safeParse(body.frontmatter);
  if (!parsed.success) return c.json({ error: 'validation', issues: parsed.error.issues }, 422);

  const { cols: fmCols, vals: fmVals } = buildBindings(col, parsed.data as Record<string, unknown>);
  const bodyMd = body.bodyMd ?? '';
  const bodyHtml = renderMarkdown(bodyMd);
  const status = body.status; // optional — if absent, keep existing
  const table = TABLE_BY_COLLECTION[col];

  // Build SET clause dynamically — every column in `bindings` plus body fields
  // and updated_at = CURRENT_TIMESTAMP. We bind expectedUpdatedAt for the
  // optimistic-concurrency WHERE.
  const setCols: string[] = [];
  const setVals: unknown[] = [];
  for (let i = 0; i < fmCols.length; i++) {
    setCols.push(`${fmCols[i]} = ?`);
    setVals.push(fmVals[i]);
  }
  setCols.push('body_md = ?', 'body_html = ?', 'updated_at = CURRENT_TIMESTAMP', 'updated_by = ?');
  setVals.push(bodyMd, bodyHtml, admin.email);
  if (status === 'draft' || status === 'published') {
    setCols.push('status = ?');
    setVals.push(status);
  }

  const stmt = c.env.DB
    .prepare(`UPDATE ${table} SET ${setCols.join(', ')} WHERE slug = ? AND updated_at = ?`)
    .bind(...setVals, slug, body.expectedUpdatedAt);
  const result = await stmt.run();
  if ((result.meta.changes ?? 0) === 0) {
    // Either the row vanished or someone else updated it.
    const exists = await c.env.DB
      .prepare(`SELECT 1 FROM ${table} WHERE slug = ?`)
      .bind(slug)
      .first();
    return c.json({ error: exists ? 'sha mismatch' : 'not found' }, exists ? 412 : 404);
  }

  const fresh = await c.env.DB
    .prepare(`SELECT updated_at, status FROM ${table} WHERE slug = ?`)
    .bind(slug)
    .first<{ updated_at: string; status: string }>();

  writeAuditAsync(c.env.DB, {
    adminEmail: admin.email,
    action: 'cms.update',
    targetType: targetTypeFor(col),
    detail: { slug, status: fresh?.status },
    ip: c.get('ip'),
  }, c.executionCtx);

  return c.json({ slug, status: fresh?.status, updatedAt: fresh?.updated_at });
});

adminApp.delete('/cms/:collection/:slug', async (c) => {
  const col = requireCollection(c);
  const slug = c.req.param('slug');
  const admin = c.get('admin');
  const expectedUpdatedAt = c.req.query('expectedUpdatedAt');
  if (!expectedUpdatedAt) return c.json({ error: 'expectedUpdatedAt required' }, 400);
  const table = TABLE_BY_COLLECTION[col];

  const result = await c.env.DB
    .prepare(`DELETE FROM ${table} WHERE slug = ? AND updated_at = ?`)
    .bind(slug, expectedUpdatedAt)
    .run();
  if ((result.meta.changes ?? 0) === 0) {
    const exists = await c.env.DB
      .prepare(`SELECT 1 FROM ${table} WHERE slug = ?`)
      .bind(slug)
      .first();
    return c.json({ error: exists ? 'sha mismatch' : 'not found' }, exists ? 412 : 404);
  }

  writeAuditAsync(c.env.DB, {
    adminEmail: admin.email,
    action: 'cms.delete',
    targetType: targetTypeFor(col),
    detail: { slug },
    ip: c.get('ip'),
  }, c.executionCtx);

  return c.json({ ok: true });
});

// ─── Media (R2) ─────────────────────────────────────────────────────────────

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
const ALLOWED_MIME = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
  'image/svg+xml',
  'application/pdf',
]);

adminApp.get('/media', async (c) => {
  const cursor = c.req.query('cursor') ?? undefined;
  const prefix = c.req.query('prefix') ?? undefined;
  const list = await c.env.R2.list({ cursor, prefix, limit: 100 });
  const items = list.objects.map((o) => ({
    key: o.key,
    size: o.size,
    uploaded: o.uploaded.toISOString(),
    httpEtag: o.httpEtag,
    publicUrl: `${c.env.R2_PUBLIC_URL}/${o.key}`,
  }));
  return c.json({
    items,
    cursor: list.truncated ? list.cursor : null,
  });
});

adminApp.post('/media/upload', async (c) => {
  const admin = c.get('admin');
  const filename = c.req.query('filename');
  const collection = c.req.query('collection') ?? 'misc';
  if (!filename) return c.json({ error: 'filename required' }, 400);

  const contentType = c.req.header('content-type') ?? 'application/octet-stream';
  if (!ALLOWED_MIME.has(contentType)) {
    return c.json({ error: `unsupported type: ${contentType}` }, 415);
  }
  const lengthHeader = c.req.header('content-length');
  if (lengthHeader && Number(lengthHeader) > MAX_UPLOAD_BYTES) {
    return c.json({ error: `file too large (max ${MAX_UPLOAD_BYTES} bytes)` }, 413);
  }

  const safe = filename.replace(/[^a-zA-Z0-9._-]+/g, '-').slice(0, 80) || 'upload';
  const yyyymm = new Date().toISOString().slice(0, 7);
  const rand = randomHex(6);
  const key = `${collection}/${yyyymm}/${rand}-${safe}`;

  if (!c.req.raw.body) return c.json({ error: 'empty body' }, 400);
  await c.env.R2.put(key, c.req.raw.body, {
    httpMetadata: { contentType },
  });

  writeAuditAsync(c.env.DB, {
    adminEmail: admin.email,
    action: 'media.upload',
    targetType: 'media',
    detail: { key, contentType },
    ip: c.get('ip'),
  }, c.executionCtx);

  return c.json({
    key,
    publicUrl: `${c.env.R2_PUBLIC_URL}/${key}`,
  });
});

adminApp.delete('/media/:key{.*}', async (c) => {
  const admin = c.get('admin');
  const key = c.req.param('key');
  await c.env.R2.delete(key);
  writeAuditAsync(c.env.DB, {
    adminEmail: admin.email,
    action: 'media.delete',
    targetType: 'media',
    detail: { key },
    ip: c.get('ip'),
  }, c.executionCtx);
  return c.json({ ok: true });
});

// ─── Inquiries ──────────────────────────────────────────────────────────────
// Mounted as /api/admin/inquiries/*. The router is defined in inquiry-routes.ts
// next to the public POST /api/inquiry handler so the schemas and helpers stay
// co-located.

adminApp.route('/inquiries', adminInquiry);

// ─── Comments (admin moderation) ────────────────────────────────────────────
// Mounted as /api/admin/comments/*. Public read/write lives at /api/comments
// (registered in src/lib/hono.ts).

adminApp.route('/comments', adminComments);

// ─── AI Content Generation ────────────────────────────────────────────────────
// Mounted as /api/admin/ai/*. DeepSeek-powered SEO article generation,
// quality check, image generation, and publishing workflow.

adminApp.route('/ai', aiRoutes);
adminApp.route('/webhooks', webhookRoutes);
adminApp.route('/revisions', revisionRoutes);

// ─── SEO Dashboard ────────────────────────────────────────────────────────────
// Mounted as /api/admin/seo/*. SEO analytics overview, keyword rankings,
// content performance, AI content stats, and technical health checks.

adminApp.route('/seo', seoDashboardRoutes);

// ─── GSC Data Sync ────────────────────────────────────────────────────────────
// Mounted as /api/admin/gsc/*. Google Search Console data synchronisation.

adminApp.route('/gsc', gscRoutes);

// ─── Cron Topics ──────────────────────────────────────────────────────────────
// Mounted as /api/admin/cron/*. Scheduled content topic discovery and
// auto-generation. Intended to be called by Cloudflare Cron Triggers.

adminApp.route('/cron', cronTopics);

// ─── Site settings ──────────────────────────────────────────────────────────
// GET /api/admin/settings  → current values (D1, falling back to defaults)
// PUT /api/admin/settings  → validate, write D1 + bust KV, audit
//
// Front-of-house pages read settings from content-export.json (built via
// scripts/export-content.mjs), so a save here doesn't propagate until the
// admin clicks "publish & redeploy". This matches the rest of the SSG model
// and keeps the static site cacheable to the edge.

adminApp.get('/settings', async (c) => {
  const settings = await readSettingsFromDb(c.env.DB);
  return c.json({ settings });
});

adminApp.put('/settings', async (c) => {
  const admin = c.get('admin');
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'invalid JSON' }, 400);
  }
  const parsed = settingsSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'validation', issues: parsed.error.issues }, 422);

  await writeSettings(c.env.DB, c.env.KV, parsed.data);

  writeAuditAsync(c.env.DB, {
    adminEmail: admin.email,
    action: 'settings.update',
    targetType: 'settings',
    detail: { fields: Object.keys(parsed.data) },
    ip: c.get('ip'),
  }, c.executionCtx);

  return c.json({ ok: true, settings: parsed.data });
});

// ─── Audit log ──────────────────────────────────────────────────────────────
// GET /api/admin/audit-log — read-only browse of admin_audit_log. Always
// ordered by created_at DESC; supports action / target / admin-email
// keyword / free-text search (matches admin_email + detail) and an inclusive
// date range. Page-size capped at 200 to keep responses small.

interface AuditRow {
  id: number;
  admin_email: string | null;
  action: string;
  target_type: string;
  detail: string | null;
  ip: string | null;
  created_at: string;
}

adminApp.get('/audit-log', async (c) => {
  const action = c.req.query('action');
  const target = c.req.query('target');
  const admin = c.req.query('admin');
  const search = c.req.query('q');
  const since = c.req.query('since'); // ISO date or datetime, inclusive lower bound
  const until = c.req.query('until'); // inclusive upper bound
  const limit = Math.min(parseInt(c.req.query('limit') ?? '100', 10) || 100, 200);
  const offset = parseInt(c.req.query('offset') ?? '0', 10) || 0;

  const where: string[] = [];
  const args: unknown[] = [];
  if (action && (AUDIT_ACTIONS as readonly string[]).includes(action)) {
    where.push('action = ?');
    args.push(action);
  }
  if (target && (AUDIT_TARGETS as readonly string[]).includes(target)) {
    where.push('target_type = ?');
    args.push(target);
  }
  if (admin) {
    where.push('admin_email LIKE ?');
    args.push(`%${admin}%`);
  }
  if (search) {
    where.push('(admin_email LIKE ? OR detail LIKE ?)');
    args.push(`%${search}%`, `%${search}%`);
  }
  if (since) {
    where.push('created_at >= ?');
    args.push(since);
  }
  if (until) {
    where.push('created_at <= ?');
    args.push(until);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const rowsP = c.env.DB
    .prepare(
      `SELECT id, admin_email, action, target_type, detail, ip, created_at
       FROM admin_audit_log
       ${whereSql}
       ORDER BY created_at DESC, id DESC
       LIMIT ? OFFSET ?`,
    )
    .bind(...args, limit, offset)
    .all<AuditRow>();

  const totalP = c.env.DB
    .prepare(`SELECT COUNT(*) AS n FROM admin_audit_log ${whereSql}`)
    .bind(...args)
    .first<{ n: number }>();

  const [rows, total] = await Promise.all([rowsP, totalP]);

  return c.json({
    entries: (rows.results ?? []).map((r) => ({
      id: r.id,
      adminEmail: r.admin_email,
      action: r.action,
      targetType: r.target_type,
      detail: r.detail, // raw JSON string; UI parses
      ip: r.ip,
      createdAt: r.created_at,
    })),
    total: total?.n ?? 0,
    limit,
    offset,
  });
});

// ─── Deploy trigger ─────────────────────────────────────────────────────────
// POST /api/admin/deploy → fire GitHub Repository Dispatch event so Actions
// rebuilds the static site with the latest D1 data. Detailed flow is in
// readme §18.2 (now aligned with our manual-build model).

adminApp.post('/deploy', async (c) => {
  const admin = c.get('admin');
  const token = c.env.GITHUB_TOKEN?.trim();
  const repo = c.env.GITHUB_REPO?.trim();
  // Treat the .dev.vars / .env.example placeholders as "not configured" so a
  // forgotten secret doesn't masquerade as a real GitHub auth failure.
  const isPlaceholder = (v: string | undefined): boolean =>
    !v || v.startsWith('ghp_xxxx') || v.includes('yourorg/yourrepo') || v === 'change-me';
  if (isPlaceholder(token) || isPlaceholder(repo)) {
    return c.json({ error: 'GITHUB_TOKEN / GITHUB_REPO not configured' }, 503);
  }
  const res = await fetch(`https://api.github.com/repos/${repo}/dispatches`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'b2b-site-cms',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ event_type: 'redeploy-site' }),
  });
  if (!res.ok) {
    const text = await res.text();
    return c.json({ error: `github dispatch failed: ${res.status} ${text}` }, 502);
  }
  writeAuditAsync(c.env.DB, {
    adminEmail: admin.email,
    action: 'deploy.trigger',
    targetType: 'system',
    detail: { event: 'redeploy-site' },
    ip: c.get('ip'),
  }, c.executionCtx);
  return c.json({ ok: true });
});

// ─── AI & SEO routes ─────────────────────────────────────────────────────
// Mounted under /api/admin/ai/* and /api/admin/seo/* and /api/admin/gsc/*
// All inherit adminApp's auth+audit middleware.

adminApp.route('/ai', aiRoutes);
adminApp.route('/gsc', gscRoutes);
adminApp.route('/seo', seoDashboardRoutes);

// ─── User management ──────────────────────────────────────────────────────
// Mounted under /api/admin/users/*

adminApp.route('/users', userRoutes);

// ─── Notification configs ─────────────────────────────────────────────────
// Mounted under /api/admin/notifications/*

adminApp.route('/notifications', notificationRoutes);

// ─── API configs ──────────────────────────────────────────────────────────
// Mounted under /api/admin/api-configs/*

adminApp.route('/api-configs', apiConfigRoutes);

// ─── Translation management ───────────────────────────────────────────────
// Mounted under /api/admin/translations/*

adminApp.route('/translations', translationRoutes);

// ─── Dashboard ────────────────────────────────────────────────────────────
// Mounted under /api/admin/dashboard

adminApp.route('/dashboard', dashboardRoutes);

function randomHex(bytes: number): string {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
}
