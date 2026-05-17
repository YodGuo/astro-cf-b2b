import { Hono } from 'hono';
import { z } from 'zod';
import { createAuth } from './auth';
import { requireAdmin } from './middleware/requireAdmin';
import { AUDIT_ACTIONS, AUDIT_TARGETS, writeAuditAsync } from './audit';

/**
 * User management routes mounted at /api/admin/users/*.
 * Admin-only: list, detail, create, update role, delete.
 */

const ROLES = ['customer', 'operator', 'product', 'admin'] as const;

const updateUserSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  role: z.enum(ROLES).optional(),
  emailVerified: z.boolean().optional(),
});

const createUserSchema = z.object({
  name: z.string().min(1).max(100),
  email: z.string().email().max(200),
  password: z.string().min(6).max(100),
  role: z.enum(ROLES).default('customer'),
});

const userListQuerySchema = z.object({
  q: z.string().optional(),
  role: z.enum(ROLES).optional(),
  limit: z.coerce.number().min(1).max(200).default(50),
  offset: z.coerce.number().min(0).default(0),
});

export const userRoutes = new Hono<{ Bindings: Env; Variables: { admin: { id: string; email: string; name: string }; ip: string } }>();

// Auth gate + admin check
userRoutes.use('*', requireAdmin());

// GET /api/admin/users — list users with search + filter + pagination
userRoutes.get('/', async (c) => {
  const query = userListQuerySchema.safeParse({
    q: c.req.query('q'),
    role: c.req.query('role'),
    limit: c.req.query('limit'),
    offset: c.req.query('offset'),
  });
  if (!query.success) {
    return c.json({ error: 'invalid query', issues: query.error.issues }, 400);
  }

  const { q, role, limit, offset } = query.data;

  const where: string[] = [];
  const args: unknown[] = [];

  if (q) {
    where.push('(name LIKE ? OR email LIKE ?)');
    args.push(`%${q}%`, `%${q}%`);
  }
  if (role) {
    where.push('role = ?');
    args.push(role);
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const rowsP = c.env.DB
    .prepare(
      `SELECT id, name, email, emailVerified, image, role, createdAt, updatedAt
       FROM user
       ${whereSql}
       ORDER BY createdAt DESC
       LIMIT ? OFFSET ?`,
    )
    .bind(...args, limit, offset)
    .all<{
      id: string;
      name: string;
      email: string;
      emailVerified: number;
      image: string | null;
      role: string;
      createdAt: string;
      updatedAt: string;
    }>();

  const totalP = c.env.DB
    .prepare(`SELECT COUNT(*) AS n FROM user ${whereSql}`)
    .bind(...args)
    .first<{ n: number }>();

  const [rows, total] = await Promise.all([rowsP, totalP]);

  const users = (rows.results ?? []).map((u) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    emailVerified: !!u.emailVerified,
    image: u.image,
    role: u.role,
    createdAt: u.createdAt,
    updatedAt: u.updatedAt,
    inquiryCount: 0,
  }));

  // Batch fetch inquiry counts
  if (users.length > 0) {
    const userIds = users.map((u) => u.id);
    const placeholders = userIds.map(() => '?').join(',');
    const counts = await c.env.DB
      .prepare(`SELECT user_id, COUNT(*) AS n FROM inquiries WHERE user_id IN (${placeholders}) GROUP BY user_id`)
      .bind(...userIds)
      .all<{ user_id: string; n: number }>();
    const countMap = new Map((counts.results ?? []).map((c) => [c.user_id, c.n]));
    for (const u of users) {
      u.inquiryCount = countMap.get(u.id) ?? 0;
    }
  }

  return c.json({
    users,
    total: total?.n ?? 0,
    limit,
    offset,
  });
});

// POST /api/admin/users — create user directly (admin only)
userRoutes.post('/', async (c) => {
  const admin = c.get('admin');
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'invalid JSON' }, 400);
  }

  const parsed = createUserSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'validation', issues: parsed.error.issues }, 422);
  }

  const { name, email, password, role } = parsed.data;

  // Check email uniqueness
  const existing = await c.env.DB
    .prepare('SELECT id FROM user WHERE email = ?')
    .bind(email)
    .first<{ id: string }>();
  if (existing) {
    return c.json({ error: 'email already exists' }, 409);
  }

  const auth = createAuth(c.env);

  const result = await auth.api.signUpEmail({
    body: { name, email, password },
    headers: new Headers(),
  });

  if (!result?.user?.id) {
    return c.json({ error: 'failed to create user via auth system' }, 500);
  }

  const userId = result.user.id;

  if (role !== 'customer') {
    await c.env.DB
      .prepare('UPDATE user SET role = ? WHERE id = ?')
      .bind(role, userId)
      .run();
  }

  writeAuditAsync(c.env.DB, {
    adminEmail: admin.email,
    action: AUDIT_ACTIONS.USER_CREATE,
    targetType: AUDIT_TARGETS.USER,
    detail: { userId, name, email, role },
    ip: c.get('ip'),
  }, c.executionCtx);

  return c.json({ ok: true, id: userId }, 201);
});

// GET /api/admin/users/:id — user detail
userRoutes.get('/:id', async (c) => {
  const id = c.req.param('id');
  const user = await c.env.DB
    .prepare(
      `SELECT id, name, email, emailVerified, image, role, createdAt, updatedAt
       FROM user WHERE id = ?`,
    )
    .bind(id)
    .first<{
      id: string;
      name: string;
      email: string;
      emailVerified: number;
      image: string | null;
      role: string;
      createdAt: string;
      updatedAt: string;
    }>();

  if (!user) return c.json({ error: 'not found' }, 404);

  // Get inquiry count
  const inquiryCount = await c.env.DB
    .prepare('SELECT COUNT(*) AS n FROM inquiries WHERE user_id = ?')
    .bind(id)
    .first<{ n: number }>();

  // Get comment count
  const commentCount = await c.env.DB
    .prepare('SELECT COUNT(*) AS n FROM comments WHERE author_email = ?')
    .bind(user.email)
    .first<{ n: number }>();

  return c.json({
    user: {
      ...user,
      emailVerified: !!user.emailVerified,
      inquiryCount: inquiryCount?.n ?? 0,
      commentCount: commentCount?.n ?? 0,
    },
  });
});

// PUT /api/admin/users/:id — update user
userRoutes.put('/:id', async (c) => {
  const admin = c.get('admin');
  const id = c.req.param('id');

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'invalid JSON' }, 400);
  }

  const parsed = updateUserSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'validation', issues: parsed.error.issues }, 422);
  }

  const updates = parsed.data;
  if (Object.keys(updates).length === 0) {
    return c.json({ error: 'no fields to update' }, 400);
  }

  // Prevent self-demotion from admin
  if (id === admin.id && updates.role && updates.role !== 'admin') {
    return c.json({ error: 'cannot demote yourself' }, 400);
  }

  const setClauses: string[] = [];
  const args: unknown[] = [];

  if (updates.name !== undefined) {
    setClauses.push('name = ?');
    args.push(updates.name);
  }
  if (updates.role !== undefined) {
    setClauses.push('role = ?');
    args.push(updates.role);
  }
  if (updates.emailVerified !== undefined) {
    setClauses.push('emailVerified = ?');
    args.push(updates.emailVerified ? 1 : 0);
  }

  setClauses.push('updatedAt = CURRENT_TIMESTAMP');
  args.push(id);

  const result = await c.env.DB
    .prepare(`UPDATE user SET ${setClauses.join(', ')} WHERE id = ?`)
    .bind(...args)
    .run();

  if (result.meta.changes === 0) {
    return c.json({ error: 'not found or no changes' }, 404);
  }

  writeAuditAsync(c.env.DB, {
    adminEmail: admin.email,
    action: AUDIT_ACTIONS.USER_UPDATE,
    targetType: AUDIT_TARGETS.USER,
    detail: { userId: id, updates },
    ip: c.get('ip'),
  }, c.executionCtx);

  return c.json({ ok: true });
});

// DELETE /api/admin/users/:id — delete user (and related data)
userRoutes.delete('/:id', async (c) => {
  const admin = c.get('admin');
  const id = c.req.param('id');

  // Prevent self-deletion
  if (id === admin.id) {
    return c.json({ error: 'cannot delete yourself' }, 400);
  }

  // Get user email for cleanup
  const user = await c.env.DB
    .prepare('SELECT email FROM user WHERE id = ?')
    .bind(id)
    .first<{ email: string }>();

  if (!user) return c.json({ error: 'not found' }, 404);

  // Delete related sessions, accounts, and user atomically
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM session WHERE userId = ?').bind(id),
    c.env.DB.prepare('DELETE FROM account WHERE userId = ?').bind(id),
    c.env.DB.prepare('DELETE FROM user WHERE id = ?').bind(id),
  ]);

  writeAuditAsync(c.env.DB, {
    adminEmail: admin.email,
    action: AUDIT_ACTIONS.USER_DELETE,
    targetType: AUDIT_TARGETS.USER,
    detail: { userId: id, email: user.email },
    ip: c.get('ip'),
  }, c.executionCtx);

  return c.json({ ok: true });
});
