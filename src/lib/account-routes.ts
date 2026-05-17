import { Hono } from 'hono';
import { z } from 'zod';
import { requireAuth } from './middleware/requireAuth';

/**
 * Customer portal API routes mounted at /api/account/*.
 *
 * All routes require an authenticated session with role='customer' (or higher).
 * The auth gate is applied globally via middleware in hono.ts.
 */

type Variables = {
  user: { id: string; email: string; name: string; role: string };
};

export const accountApp = new Hono<{ Bindings: Env; Variables: Variables }>();

// ─── Auth gate ──────────────────────────────────────────────────────────────

accountApp.use('*', requireAuth());

// ─── GET /api/account/stats �?dashboard statistics ─────────────────────────

accountApp.get('/stats', async (c) => {
  const { id } = c.get('user');

  const [openInquiries, totalInquiries] = await Promise.all([
    c.env.DB
      .prepare("SELECT COUNT(*) AS n FROM inquiries WHERE user_id = ? AND status IN ('new','processing')")
      .bind(id)
      .first<{ n: number }>(),
    c.env.DB
      .prepare('SELECT COUNT(*) AS n FROM inquiries WHERE user_id = ?')
      .bind(id)
      .first<{ n: number }>(),
  ]);

  return c.json({
    openInquiries: openInquiries?.n ?? 0,
    totalInquiries: totalInquiries?.n ?? 0,
  });
});

// ─── GET /api/account/inquiries �?list customer's inquiries ────────────────

accountApp.get('/inquiries', async (c) => {
  const { id } = c.get('user');
  const limit = Math.min(parseInt(c.req.query('limit') ?? '20', 10) || 20, 100);
  const offset = parseInt(c.req.query('offset') ?? '0', 10) || 0;

  const rows = await c.env.DB
    .prepare(
      `SELECT i.id, i.customer_email, i.customer_name, i.message, i.status,
              i.created_at,
              COUNT(it.id) AS item_count,
              GROUP_CONCAT(it.product_name, ', ') AS product_names
       FROM inquiries i
       LEFT JOIN inquiry_items it ON it.inquiry_id = i.id
       WHERE i.user_id = ?
       GROUP BY i.id
       ORDER BY i.created_at DESC
       LIMIT ? OFFSET ?`,
    )
    .bind(id, limit, offset)
    .all<{
      id: number;
      customer_email: string;
      customer_name: string;
      message: string;
      status: string;
      created_at: string;
      item_count: number;
      product_names: string | null;
    }>();

  const total = await c.env.DB
    .prepare('SELECT COUNT(*) AS n FROM inquiries WHERE user_id = ?')
    .bind(id)
    .first<{ n: number }>();

  return c.json({
    entries: (rows.results ?? []).map((r) => ({
      id: r.id,
      customerEmail: r.customer_email,
      customerName: r.customer_name,
      message: r.message,
      status: r.status,
      createdAt: r.created_at,
      itemCount: r.item_count,
      productNames: r.product_names ?? '',
    })),
    total: total?.n ?? 0,
    limit,
    offset,
  });
});

// ─── GET /api/account/inquiries/:id �?inquiry detail ───────────────────────

accountApp.get('/inquiries/:id', async (c) => {
  const { id: userId } = c.get('user');
  const inquiryId = parseInt(c.req.param('id'), 10);
  if (isNaN(inquiryId)) return c.json({ error: 'invalid id' }, 400);

  const inquiry = await c.env.DB
    .prepare(
      `SELECT id, customer_email, customer_name, message, status, created_at, user_id
       FROM inquiries WHERE id = ? AND user_id = ?`,
    )
    .bind(inquiryId, userId)
    .first<{
      id: number;
      customer_email: string;
      customer_name: string;
      message: string;
      status: string;
      created_at: string;
      user_id: string | null;
    }>();

  if (!inquiry) return c.json({ error: 'not found' }, 404);

  const items = await c.env.DB
    .prepare(
      'SELECT id, product_slug, product_name, quantity FROM inquiry_items WHERE inquiry_id = ?',
    )
    .bind(inquiryId)
    .all<{ id: number; product_slug: string; product_name: string; quantity: number }>();

  return c.json({
    id: inquiry.id,
    customerEmail: inquiry.customer_email,
    customerName: inquiry.customer_name,
    message: inquiry.message,
    status: inquiry.status,
    createdAt: inquiry.created_at,
    items: (items.results ?? []).map((it) => ({
      id: it.id,
      productSlug: it.product_slug,
      productName: it.product_name,
      quantity: it.quantity,
    })),
  });
});

accountApp.get('/inquiries/:id/notes', async (c) => {
  const { id: userId } = c.get('user');
  const inquiryId = parseInt(c.req.param('id'), 10);
  if (isNaN(inquiryId)) return c.json({ error: 'invalid id' }, 400);

  const inquiry = await c.env.DB
    .prepare('SELECT id FROM inquiries WHERE id = ? AND user_id = ?')
    .bind(inquiryId, userId)
    .first();
  if (!inquiry) return c.json({ error: 'not found' }, 404);

  const rows = await c.env.DB
    .prepare(
      `SELECT id, content, created_at
       FROM inquiry_notes WHERE inquiry_id = ? AND visibility = 'customer'
       ORDER BY created_at ASC`,
    )
    .bind(inquiryId)
    .all<{ id: number; content: string; created_at: string }>();

  return c.json({
    notes: (rows.results ?? []).map((r) => ({
      id: r.id,
      content: r.content,
      createdAt: r.created_at,
    })),
  });
});

// ─── F2: Customer inquiry messages ─────────────────────────────────────────

accountApp.get('/inquiries/:id/messages', async (c) => {
  const { id: userId } = c.get('user');
  const inquiryId = parseInt(c.req.param('id'), 10);
  if (isNaN(inquiryId)) return c.json({ error: 'invalid id' }, 400);

  const inquiry = await c.env.DB
    .prepare('SELECT id FROM inquiries WHERE id = ? AND user_id = ?')
    .bind(inquiryId, userId)
    .first();
  if (!inquiry) return c.json({ error: 'not found' }, 404);

  const rows = await c.env.DB
    .prepare(
      `SELECT id, sender_type, content, created_at
       FROM inquiry_messages WHERE inquiry_id = ? ORDER BY created_at ASC`,
    )
    .bind(inquiryId)
    .all<{ id: number; sender_type: string; content: string; created_at: string }>();

  return c.json({
    messages: (rows.results ?? []).map((r) => ({
      id: r.id,
      senderType: r.sender_type,
      content: r.content,
      createdAt: r.created_at,
    })),
  });
});

accountApp.post('/inquiries/:id/messages', async (c) => {
  const { id: userId } = c.get('user');
  const inquiryId = parseInt(c.req.param('id'), 10);
  if (isNaN(inquiryId)) return c.json({ error: 'invalid id' }, 400);

  const inquiry = await c.env.DB
    .prepare('SELECT id FROM inquiries WHERE id = ? AND user_id = ?')
    .bind(inquiryId, userId)
    .first();
  if (!inquiry) return c.json({ error: 'not found' }, 404);

  const body = await c.req.json().catch(() => ({}));
  const content = typeof body.content === 'string' ? body.content.trim() : '';
  if (!content) return c.json({ error: 'content required' }, 400);

  await c.env.DB
    .prepare(
      `INSERT INTO inquiry_messages (inquiry_id, sender_type, sender_id, content)
       VALUES (?, 'customer', ?, ?)`,
    )
    .bind(inquiryId, userId, content)
    .run();

  return c.json({ ok: true });
});

// ─── F2: Customer inquiry quotes ───────────────────────────────────────────

accountApp.get('/inquiries/:id/quotes', async (c) => {
  const { id: userId } = c.get('user');
  const inquiryId = parseInt(c.req.param('id'), 10);
  if (isNaN(inquiryId)) return c.json({ error: 'invalid id' }, 400);

  const inquiry = await c.env.DB
    .prepare('SELECT id FROM inquiries WHERE id = ? AND user_id = ?')
    .bind(inquiryId, userId)
    .first();
  if (!inquiry) return c.json({ error: 'not found' }, 404);

  const rows = await c.env.DB
    .prepare(
      `SELECT id, filename, r2_key, size, mime, created_at
       FROM inquiry_quotes WHERE inquiry_id = ? ORDER BY created_at DESC`,
    )
    .bind(inquiryId)
    .all<{ id: number; filename: string; r2_key: string; size: number; mime: string; created_at: string }>();

  return c.json({
    quotes: (rows.results ?? []).map((r) => ({
      id: r.id,
      filename: r.filename,
      r2Key: r.r2_key,
      size: r.size,
      mime: r.mime,
      createdAt: r.created_at,
    })),
  });
});

// ─── PUT /api/account/profile — update name ────────────────────────────────

const profileSchema = z.object({
  name: z.string().min(1).max(100),
});

accountApp.put('/profile', async (c) => {
  const { id } = c.get('user');
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'invalid JSON' }, 400);
  }
  const parsed = profileSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'validation', issues: parsed.error.issues }, 422);

  await c.env.DB
    .prepare('UPDATE user SET name = ?, updatedAt = CURRENT_TIMESTAMP WHERE id = ?')
    .bind(parsed.data.name, id)
    .run();

  return c.json({ ok: true });
});

// ─── Basket sync routes ────────────────────────────────────────────────────

const basketItemSchema = z.object({
  productSlug: z.string().min(1),
  productName: z.string().min(1),
  quantity: z.number().int().min(1),
});

const basketSchema = z.object({
  items: z.array(basketItemSchema),
});

accountApp.get('/basket', async (c) => {
  const { id } = c.get('user');
  const row = await c.env.DB
    .prepare('SELECT items_json FROM user_basket WHERE user_id = ?')
    .bind(id)
    .first<{ items_json: string }>();

  const items = row ? JSON.parse(row.items_json) : [];
  return c.json({ items });
});

accountApp.put('/basket', async (c) => {
  const { id } = c.get('user');
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'invalid JSON' }, 400);
  }
  const parsed = basketSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'validation', issues: parsed.error.issues }, 422);

  await c.env.DB
    .prepare(
      `INSERT INTO user_basket (user_id, items_json, updated_at)
       VALUES (?, ?, CURRENT_TIMESTAMP)
       ON CONFLICT(user_id) DO UPDATE SET items_json = excluded.items_json, updated_at = CURRENT_TIMESTAMP`,
    )
    .bind(id, JSON.stringify(parsed.data.items))
    .run();

  return c.json({ ok: true });
});

// ─── PUT /api/account/password �?change password ───────────────────────────

const passwordSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: z.string().min(6).max(100),
});

accountApp.put('/password', async (c) => {
  const { email } = c.get('user');
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'invalid JSON' }, 400);
  }
  const parsed = passwordSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'validation', issues: parsed.error.issues }, 422);

  const auth = createAuth(c.env);
  try {
    const result = await auth.api.changePassword({
      headers: c.req.raw.headers,
      body: {
        currentPassword: parsed.data.currentPassword,
        newPassword: parsed.data.newPassword,
      },
    });
    return c.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'password change failed';
    return c.json({ error: message }, 400);
  }
});