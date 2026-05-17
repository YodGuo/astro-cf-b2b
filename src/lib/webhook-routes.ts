import { Hono } from 'hono';
import { writeAuditAsync } from './audit';

type Variables = {
  admin: { id: string; email: string; name: string };
  ip: string;
};

async function hashSecret(secret: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode('webhook-secret'));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

const webhookRoutes = new Hono<{ Bindings: Env; Variables: Variables }>();

webhookRoutes.get('/', async (c) => {
  const rows = await c.env.DB
    .prepare('SELECT id, name, url, events, enabled, created_at, updated_at FROM webhook_configs ORDER BY id')
    .all<{
      id: number;
      name: string;
      url: string;
      events: string;
      enabled: number;
      created_at: string;
      updated_at: string;
    }>();

  return c.json({
    webhooks: (rows.results ?? []).map((r) => ({
      id: r.id,
      name: r.name,
      url: r.url,
      events: JSON.parse(r.events || '[]'),
      enabled: r.enabled === 1,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    })),
  });
});

webhookRoutes.post('/', async (c) => {
  const admin = c.get('admin');
  const body = await c.req.json<{
    name: string;
    url: string;
    secret?: string;
    events?: string[];
    headers?: Record<string, string>;
  }>();

  if (!body.name?.trim()) return c.json({ error: 'name required' }, 400);
  if (!body.url?.trim()) return c.json({ error: 'url required' }, 400);

  const secretHash = body.secret ? await hashSecret(body.secret) : null;

  const result = await c.env.DB
    .prepare(
      `INSERT INTO webhook_configs (name, url, secret, events, headers)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .bind(
      body.name.trim(),
      body.url.trim(),
      secretHash,
      JSON.stringify(body.events ?? ['inquiry.created', 'inquiry.updated']),
      JSON.stringify(body.headers ?? {}),
    )
    .run();

  writeAuditAsync(c.env.DB, {
    adminEmail: admin.email,
    action: 'settings.update',
    targetType: 'system',
    detail: { webhook: body.name, url: body.url },
    ip: c.get('ip'),
  }, c.executionCtx);

  return c.json({ ok: true, id: result.meta.last_row_id });
});

webhookRoutes.patch('/:id', async (c) => {
  const admin = c.get('admin');
  const id = parseInt(c.req.param('id'), 10);
  if (!Number.isFinite(id)) return c.json({ error: 'invalid id' }, 400);

  const body = await c.req.json<{
    name?: string;
    url?: string;
    secret?: string;
    events?: string[];
    headers?: Record<string, string>;
    enabled?: boolean;
  }>();

  const sets: string[] = [];
  const args: unknown[] = [];

  if (body.name !== undefined) { sets.push('name = ?'); args.push(body.name); }
  if (body.url !== undefined) { sets.push('url = ?'); args.push(body.url); }
  if (body.secret !== undefined) { sets.push('secret = ?'); args.push(await hashSecret(body.secret)); }
  if (body.events !== undefined) { sets.push('events = ?'); args.push(JSON.stringify(body.events)); }
  if (body.headers !== undefined) { sets.push('headers = ?'); args.push(JSON.stringify(body.headers)); }
  if (body.enabled !== undefined) { sets.push('enabled = ?'); args.push(body.enabled ? 1 : 0); }

  if (sets.length === 0) return c.json({ error: 'no fields to update' }, 400);

  sets.push('updated_at = datetime(\'now\')');
  args.push(id);

  const result = await c.env.DB
    .prepare(`UPDATE webhook_configs SET ${sets.join(', ')} WHERE id = ?`)
    .bind(...args)
    .run();

  if ((result.meta.changes ?? 0) === 0) return c.json({ error: 'not found' }, 404);

  writeAuditAsync(c.env.DB, {
    adminEmail: admin.email,
    action: 'settings.update',
    targetType: 'system',
    detail: { webhookId: id, updated: true },
    ip: c.get('ip'),
  }, c.executionCtx);

  return c.json({ ok: true });
});

webhookRoutes.delete('/:id', async (c) => {
  const admin = c.get('admin');
  const id = parseInt(c.req.param('id'), 10);
  if (!Number.isFinite(id)) return c.json({ error: 'invalid id' }, 400);

  const result = await c.env.DB
    .prepare('DELETE FROM webhook_configs WHERE id = ?')
    .bind(id)
    .run();

  if ((result.meta.changes ?? 0) === 0) return c.json({ error: 'not found' }, 404);

  writeAuditAsync(c.env.DB, {
    adminEmail: admin.email,
    action: 'settings.update',
    targetType: 'system',
    detail: { webhookId: id, deleted: true },
    ip: c.get('ip'),
  }, c.executionCtx);

  return c.json({ ok: true });
});

export { webhookRoutes };