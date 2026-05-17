import { Hono } from 'hono';
import { z } from 'zod';
import { AUDIT_ACTIONS, AUDIT_TARGETS, writeAuditAsync } from './audit';
import { requireAdmin } from './middleware/requireAdmin';

/**
 * API config routes mounted at /api/admin/api-configs/*.
 * Admin-only: manage third-party API keys and credentials.
 * Values are stored in D1 (sensitive keys should be in env vars for production,
 * but this allows non-technical admins to update them via UI).
 */

const API_PROVIDERS = [
  'deepseek',
  'tongyi',
  'unsplash',
  'resend',
  'gsc',
  'turnstile',
  'akismet',
  'ga4',
  'clarity',
  'slack',
  'discord',
  'wecom',
] as const;

const configSchema = z.object({
  provider: z.enum(API_PROVIDERS),
  key: z.string().min(1).max(500),
  secret: z.string().max(2000).optional(),
  extra: z.string().max(2000).optional(),
  enabled: z.boolean().default(true),
});

const updateSchema = configSchema.partial();

export const apiConfigRoutes = new Hono<{ Bindings: Env }>();

apiConfigRoutes.use('*', requireAdmin());

// GET /api/admin/api-configs — list all configs
apiConfigRoutes.get('/', async (c) => {
  const rows = await c.env.DB
    .prepare(
      `SELECT provider, key, secret, extra, enabled, updated_at
       FROM api_configs ORDER BY provider`,
    )
    .all<{
      provider: string;
      key: string;
      secret: string | null;
      extra: string | null;
      enabled: number;
      updated_at: string;
    }>();

  return c.json({
    configs: (rows.results ?? []).map((r) => ({
      provider: r.provider,
      key: maskKey(r.key),
      hasSecret: !!r.secret,
      extra: r.extra,
      enabled: !!r.enabled,
      updatedAt: r.updated_at,
    })),
  });
});

// GET /api/admin/api-configs/:provider — get single config (masked)
apiConfigRoutes.get('/:provider', async (c) => {
  const provider = c.req.param('provider');
  const row = await c.env.DB
    .prepare('SELECT provider, key, secret, extra, enabled, updated_at FROM api_configs WHERE provider = ?')
    .bind(provider)
    .first<{
      provider: string;
      key: string;
      secret: string | null;
      extra: string | null;
      enabled: number;
      updated_at: string;
    }>();

  if (!row) return c.json({ error: 'not found' }, 404);

  return c.json({
    config: {
      provider: row.provider,
      key: maskKey(row.key),
      hasSecret: !!row.secret,
      extra: row.extra,
      enabled: !!row.enabled,
      updatedAt: row.updated_at,
    },
  });
});

// PUT /api/admin/api-configs/:provider — upsert config
apiConfigRoutes.put('/:provider', async (c) => {
  const admin = c.get('admin');
  const provider = c.req.param('provider');

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'invalid JSON' }, 400);
  }

  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'validation', issues: parsed.error.issues }, 422);
  }

  const data = parsed.data;

  // Check if exists
  const existing = await c.env.DB
    .prepare('SELECT provider FROM api_configs WHERE provider = ?')
    .bind(provider)
    .first<{ provider: string }>();

  if (existing) {
    // Update
    const setClauses: string[] = [];
    const args: unknown[] = [];

    if (data.key !== undefined) {
      setClauses.push('key = ?');
      args.push(data.key);
    }
    if (data.secret !== undefined) {
      setClauses.push('secret = ?');
      args.push(data.secret);
    }
    if (data.extra !== undefined) {
      setClauses.push('extra = ?');
      args.push(data.extra);
    }
    if (data.enabled !== undefined) {
      setClauses.push('enabled = ?');
      args.push(data.enabled ? 1 : 0);
    }

    if (setClauses.length === 0) {
      return c.json({ error: 'no fields to update' }, 400);
    }

    setClauses.push('updated_at = CURRENT_TIMESTAMP');
    args.push(provider);

    await c.env.DB
      .prepare(`UPDATE api_configs SET ${setClauses.join(', ')} WHERE provider = ?`)
      .bind(...args)
      .run();
  } else {
    // Insert
    if (!data.key) {
      return c.json({ error: 'key is required for new config' }, 400);
    }
    await c.env.DB
      .prepare(
        `INSERT INTO api_configs (provider, key, secret, extra, enabled, updated_at)
         VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
      )
      .bind(provider, data.key, data.secret ?? null, data.extra ?? null, data.enabled ? 1 : 0)
      .run();
  }

  writeAuditAsync(c.env.DB, {
    adminEmail: admin.email,
    action: existing ? AUDIT_ACTIONS.API_CONFIG_UPDATE : AUDIT_ACTIONS.API_CONFIG_CREATE,
    targetType: AUDIT_TARGETS.SETTINGS,
    detail: { type: 'api_config', provider },
    ip: c.get('ip'),
  }, c.executionCtx);

  return c.json({ ok: true });
});

// DELETE /api/admin/api-configs/:provider
apiConfigRoutes.delete('/:provider', async (c) => {
  const admin = c.get('admin');
  const provider = c.req.param('provider');

  const result = await c.env.DB
    .prepare('DELETE FROM api_configs WHERE provider = ?')
    .bind(provider)
    .run();

  if (result.meta.changes === 0) {
    return c.json({ error: 'not found' }, 404);
  }

  writeAuditAsync(c.env.DB, {
    adminEmail: admin.email,
    action: AUDIT_ACTIONS.API_CONFIG_DELETE,
    targetType: AUDIT_TARGETS.SETTINGS,
    detail: { type: 'api_config', provider },
    ip: c.get('ip'),
  }, c.executionCtx);

  return c.json({ ok: true });
});

function maskKey(key: string): string {
  if (key.length <= 8) return '****';
  return key.slice(0, 4) + '****' + key.slice(-4);
}
