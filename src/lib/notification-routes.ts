import { Hono } from 'hono';
import { z } from 'zod';
import { AUDIT_ACTIONS, AUDIT_TARGETS, writeAuditAsync } from './audit';
import { requireAdmin } from './middleware/requireAdmin';

/**
 * Notification config routes mounted at /api/admin/notifications/*.
 * Admin-only: manage Slack / Discord / WeCom webhook endpoints.
 */

const configSchema = z.object({
  platform: z.enum(['slack', 'discord', 'wecom', 'email']),
  name: z.string().min(1).max(80),
  webhookUrl: z.string().url().max(500),
  enabled: z.boolean().default(true),
  events: z.array(z.enum(['inquiry', 'comment', 'deploy', 'user_signup'])).default([]),
});

const updateSchema = configSchema.partial();

export const notificationRoutes = new Hono<{ Bindings: Env }>();

notificationRoutes.use('*', requireAdmin());

// GET /api/admin/notifications — list configs
notificationRoutes.get('/', async (c) => {
  const rows = await c.env.DB
    .prepare(
      `SELECT id, platform, name, webhook_url, enabled, events, created_at, updated_at
       FROM notification_configs ORDER BY updated_at DESC`,
    )
    .all<{
      id: number;
      platform: string;
      name: string;
      webhook_url: string;
      enabled: number;
      events: string;
      created_at: string;
      updated_at: string;
    }>();

  return c.json({
    configs: (rows.results ?? []).map((r) => ({
      id: r.id,
      platform: r.platform,
      name: r.name,
      webhookUrl: r.webhook_url,
      enabled: !!r.enabled,
      events: JSON.parse(r.events || '[]'),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    })),
  });
});

// POST /api/admin/notifications — create config
notificationRoutes.post('/', async (c) => {
  const admin = c.get('admin');
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'invalid JSON' }, 400);
  }

  const parsed = configSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'validation', issues: parsed.error.issues }, 422);
  }

  const { platform, name, webhookUrl, enabled, events } = parsed.data;

  const result = await c.env.DB
    .prepare(
      `INSERT INTO notification_configs (platform, name, webhook_url, enabled, events)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .bind(platform, name, webhookUrl, enabled ? 1 : 0, JSON.stringify(events))
    .run();

  const id = result.meta.last_row_id;

  writeAuditAsync(c.env.DB, {
    adminEmail: admin.email,
    action: AUDIT_ACTIONS.NOTIFICATION_CREATE,
    targetType: AUDIT_TARGETS.SETTINGS,
    detail: { type: 'notification_config', id, platform, name },
    ip: c.get('ip'),
  }, c.executionCtx);

  return c.json({ ok: true, id }, 201);
});

// PUT /api/admin/notifications/:id — update config
notificationRoutes.put('/:id', async (c) => {
  const admin = c.get('admin');
  const id = Number(c.req.param('id'));
  if (!Number.isFinite(id)) return c.json({ error: 'invalid id' }, 400);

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

  const updates = parsed.data;
  const setClauses: string[] = [];
  const args: unknown[] = [];

  if (updates.platform !== undefined) {
    setClauses.push('platform = ?');
    args.push(updates.platform);
  }
  if (updates.name !== undefined) {
    setClauses.push('name = ?');
    args.push(updates.name);
  }
  if (updates.webhookUrl !== undefined) {
    setClauses.push('webhook_url = ?');
    args.push(updates.webhookUrl);
  }
  if (updates.enabled !== undefined) {
    setClauses.push('enabled = ?');
    args.push(updates.enabled ? 1 : 0);
  }
  if (updates.events !== undefined) {
    setClauses.push('events = ?');
    args.push(JSON.stringify(updates.events));
  }

  if (setClauses.length === 0) {
    return c.json({ error: 'no fields to update' }, 400);
  }

  setClauses.push('updated_at = CURRENT_TIMESTAMP');
  args.push(id);

  const result = await c.env.DB
    .prepare(`UPDATE notification_configs SET ${setClauses.join(', ')} WHERE id = ?`)
    .bind(...args)
    .run();

  if (result.meta.changes === 0) {
    return c.json({ error: 'not found' }, 404);
  }

  writeAuditAsync(c.env.DB, {
    adminEmail: admin.email,
    action: AUDIT_ACTIONS.NOTIFICATION_UPDATE,
    targetType: AUDIT_TARGETS.SETTINGS,
    detail: { type: 'notification_config', id, updates },
    ip: c.get('ip'),
  }, c.executionCtx);

  return c.json({ ok: true });
});

// DELETE /api/admin/notifications/:id — delete config
notificationRoutes.delete('/:id', async (c) => {
  const admin = c.get('admin');
  const id = Number(c.req.param('id'));
  if (!Number.isFinite(id)) return c.json({ error: 'invalid id' }, 400);

  const result = await c.env.DB
    .prepare('DELETE FROM notification_configs WHERE id = ?')
    .bind(id)
    .run();

  if (result.meta.changes === 0) {
    return c.json({ error: 'not found' }, 404);
  }

  writeAuditAsync(c.env.DB, {
    adminEmail: admin.email,
    action: AUDIT_ACTIONS.NOTIFICATION_DELETE,
    targetType: AUDIT_TARGETS.SETTINGS,
    detail: { type: 'notification_config', id },
    ip: c.get('ip'),
  }, c.executionCtx);

  return c.json({ ok: true });
});

// POST /api/admin/notifications/:id/test — test webhook
notificationRoutes.post('/:id/test', async (c) => {
  const id = Number(c.req.param('id'));
  if (!Number.isFinite(id)) return c.json({ error: 'invalid id' }, 400);

  const config = await c.env.DB
    .prepare('SELECT platform, name, webhook_url FROM notification_configs WHERE id = ?')
    .bind(id)
    .first<{ platform: string; name: string; webhook_url: string }>();

  if (!config) return c.json({ error: 'not found' }, 404);

  const payload =
    config.platform === 'slack'
      ? { text: `Test notification from B2B site — ${config.name}` }
      : config.platform === 'discord'
        ? { content: `Test notification from B2B site — ${config.name}` }
        : config.platform === 'wecom'
          ? { msgtype: 'text', text: { content: `Test notification from B2B site — ${config.name}` } }
          : { subject: 'Test notification', html: `<p>Test from B2B site — ${config.name}</p>` };

  try {
    const res = await fetch(config.webhook_url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      return c.json({ error: 'webhook failed', status: res.status, body: text }, 502);
    }

    return c.json({ ok: true, status: res.status });
  } catch (e) {
    return c.json({ error: 'request failed', message: String(e) }, 502);
  }
});
