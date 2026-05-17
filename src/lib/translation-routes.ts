import { Hono } from 'hono';
import { AUDIT_ACTIONS, AUDIT_TARGETS, writeAuditAsync } from './audit';
import { requireAdmin } from './middleware/requireAdmin';

/**
 * Translation management API — mounted at /api/admin/translations/*
 *
 * Provides:
 *   GET  /api/admin/translations          → list (with locale/group filter, search, pagination)
 *   GET  /api/admin/translations/groups   → distinct group names
 *   GET  /api/admin/translations/locales  → distinct locales
 *   GET  /api/admin/translations/export   → export all as JSON (for build)
 *   POST /api/admin/translations          → create new key
 *   PUT  /api/admin/translations/:id      → update value
 *   DELETE /api/admin/translations/:id    → delete
 *
 * Public (no auth):
 *   GET  /api/translations/:locale        → get all translations for a locale
 */

export const translationRoutes = new Hono<{ Bindings: Env }>();

// ─── Public read (no auth) ──────────────────────────────────────────────────
// GET /api/translations/:locale → { locale, translations: { key: value } }

translationRoutes.get('/public/:locale', async (c) => {
  const locale = c.req.param('locale');
  const rows = await c.env.DB
    .prepare('SELECT key, value FROM translations WHERE locale = ? ORDER BY key')
    .bind(locale)
    .all<{ key: string; value: string }>();

  const out: Record<string, string> = {};
  for (const r of rows.results ?? []) out[r.key] = r.value;
  return c.json({ locale, translations: out });
});

// ─── Admin middleware (re-applied for admin sub-routes) ─────────────────────

translationRoutes.use('/admin/*', requireAdmin());

// ─── Admin routes ───────────────────────────────────────────────────────────

interface TranslationRow {
  id: number;
  key: string;
  locale: string;
  value: string;
  group_name: string;
  description: string | null;
  updated_at: string;
  updated_by: string | null;
}

// GET /api/admin/translations?locale=&group=&q=&limit=&offset=
translationRoutes.get('/admin/translations', async (c) => {
  const locale = c.req.query('locale') ?? undefined;
  const group = c.req.query('group') ?? undefined;
  const search = c.req.query('q') ?? undefined;
  const limit = Math.min(parseInt(c.req.query('limit') ?? '100', 10) || 100, 200);
  const offset = parseInt(c.req.query('offset') ?? '0', 10) || 0;

  const where: string[] = [];
  const args: unknown[] = [];

  if (locale) {
    where.push('locale = ?');
    args.push(locale);
  }
  if (group) {
    where.push('group_name = ?');
    args.push(group);
  }
  if (search) {
    where.push('(key LIKE ? OR value LIKE ? OR description LIKE ?)');
    args.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const rowsP = c.env.DB
    .prepare(
      `SELECT id, key, locale, value, group_name, description, updated_at, updated_by
       FROM translations ${whereSql}
       ORDER BY group_name, key, locale
       LIMIT ? OFFSET ?`,
    )
    .bind(...args, limit, offset)
    .all<TranslationRow>();

  const totalP = c.env.DB
    .prepare(`SELECT COUNT(*) AS n FROM translations ${whereSql}`)
    .bind(...args)
    .first<{ n: number }>();

  const [rows, total] = await Promise.all([rowsP, totalP]);

  return c.json({
    entries: (rows.results ?? []).map((r) => ({
      id: r.id,
      key: r.key,
      locale: r.locale,
      value: r.value,
      group: r.group_name,
      description: r.description,
      updatedAt: r.updated_at,
      updatedBy: r.updated_by,
    })),
    total: total?.n ?? 0,
    limit,
    offset,
  });
});

// GET /api/admin/translations/groups → { groups: string[] }
translationRoutes.get('/admin/translations/groups', async (c) => {
  const rows = await c.env.DB
    .prepare('SELECT DISTINCT group_name FROM translations ORDER BY group_name')
    .all<{ group_name: string }>();
  return c.json({ groups: (rows.results ?? []).map((r) => r.group_name) });
});

// GET /api/admin/translations/locales → { locales: string[] }
translationRoutes.get('/admin/translations/locales', async (c) => {
  const rows = await c.env.DB
    .prepare('SELECT DISTINCT locale FROM translations ORDER BY locale')
    .all<{ locale: string }>();
  return c.json({ locales: (rows.results ?? []).map((r) => r.locale) });
});

// GET /api/admin/translations/export → { en: { key: value }, zh: { ... } }
translationRoutes.get('/admin/translations/export', async (c) => {
  const rows = await c.env.DB
    .prepare('SELECT locale, key, value FROM translations ORDER BY locale, key')
    .all<{ locale: string; key: string; value: string }>();

  const out: Record<string, Record<string, string>> = {};
  for (const r of rows.results ?? []) {
    if (!out[r.locale]) out[r.locale] = {};
    out[r.locale][r.key] = r.value;
  }
  return c.json(out);
});

// POST /api/admin/translations → create
translationRoutes.post('/admin/translations', async (c) => {
  const admin = c.get('admin') as { email: string } | undefined;
  const body = await c.req.json<{
    key: string;
    locale?: string;
    value?: string;
    group?: string;
    description?: string;
  }>();

  const key = body.key?.trim();
  if (!key) return c.json({ error: 'key required' }, 400);

  const locale = (body.locale ?? 'en').trim();
  const value = body.value ?? '';
  const group = (body.group ?? 'general').trim();
  const description = body.description?.trim() ?? null;

  try {
    const result = await c.env.DB
      .prepare(
        `INSERT INTO translations (key, locale, value, group_name, description, updated_by)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .bind(key, locale, value, group, description, admin?.email ?? null)
      .run();

    const id = result.meta.last_row_id;

    writeAuditAsync(c.env.DB, {
      adminEmail: admin?.email ?? null,
      action: AUDIT_ACTIONS.TRANSLATION_CREATE,
      targetType: AUDIT_TARGETS.TRANSLATION,
      detail: { key, locale, group },
      ip: c.get('ip') as string,
    }, c.executionCtx);

    return c.json({ id, key, locale, value, group, description }, 201);
  } catch (err: unknown) {
    if (String(err).includes('UNIQUE')) {
      return c.json({ error: `translation already exists for key=${key} locale=${locale}` }, 409);
    }
    throw err;
  }
});

// PUT /api/admin/translations/:id → update
translationRoutes.put('/admin/translations/:id', async (c) => {
  const admin = c.get('admin') as { email: string } | undefined;
  const id = parseInt(c.req.param('id'), 10);
  if (!Number.isFinite(id)) return c.json({ error: 'invalid id' }, 400);

  const body = await c.req.json<{
    value?: string;
    group?: string;
    description?: string;
    key?: string;
    locale?: string;
  }>();

  const sets: string[] = [];
  const args: unknown[] = [];

  if (body.value !== undefined) {
    sets.push('value = ?');
    args.push(body.value);
  }
  if (body.group !== undefined) {
    sets.push('group_name = ?');
    args.push(body.group.trim());
  }
  if (body.description !== undefined) {
    sets.push('description = ?');
    args.push(body.description.trim() || null);
  }
  if (body.key !== undefined) {
    sets.push('key = ?');
    args.push(body.key.trim());
  }
  if (body.locale !== undefined) {
    sets.push('locale = ?');
    args.push(body.locale.trim());
  }

  if (sets.length === 0) return c.json({ error: 'no fields to update' }, 400);

  sets.push('updated_at = CURRENT_TIMESTAMP');
  sets.push('updated_by = ?');
  args.push(admin?.email ?? null);
  args.push(id);

  try {
    const result = await c.env.DB
      .prepare(`UPDATE translations SET ${sets.join(', ')} WHERE id = ?`)
      .bind(...args)
      .run();

    if ((result.meta.changes ?? 0) === 0) {
      return c.json({ error: 'not found' }, 404);
    }

    writeAuditAsync(c.env.DB, {
      adminEmail: admin?.email ?? null,
      action: AUDIT_ACTIONS.TRANSLATION_UPDATE,
      targetType: AUDIT_TARGETS.TRANSLATION,
      detail: { id, fields: Object.keys(body) },
      ip: c.get('ip') as string,
    }, c.executionCtx);

    return c.json({ ok: true });
  } catch (err: unknown) {
    if (String(err).includes('UNIQUE')) {
      return c.json({ error: 'duplicate key/locale combination' }, 409);
    }
    throw err;
  }
});

// DELETE /api/admin/translations/:id
translationRoutes.delete('/admin/translations/:id', async (c) => {
  const admin = c.get('admin') as { email: string } | undefined;
  const id = parseInt(c.req.param('id'), 10);
  if (!Number.isFinite(id)) return c.json({ error: 'invalid id' }, 400);

  const result = await c.env.DB
    .prepare('DELETE FROM translations WHERE id = ?')
    .bind(id)
    .run();

  if ((result.meta.changes ?? 0) === 0) {
    return c.json({ error: 'not found' }, 404);
  }

  writeAuditAsync(c.env.DB, {
    adminEmail: admin?.email ?? null,
    action: AUDIT_ACTIONS.TRANSLATION_DELETE,
      targetType: AUDIT_TARGETS.TRANSLATION,
    detail: { id },
    ip: c.get('ip') as string,
  }, c.executionCtx);

  return c.json({ ok: true });
});
