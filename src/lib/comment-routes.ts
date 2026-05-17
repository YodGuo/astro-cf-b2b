import { Hono } from 'hono';
import { writeAuditAsync } from './audit';
import { verifyTurnstile, checkAkismet } from './security';
import {
  COMMENT_STATUSES,
  commentStatusUpdateSchema,
  commentSubmitSchema,
  type CommentStatus,
} from './comment-schemas';

/**
 * Public + admin routes for news comments.
 *
 * Public surface (mounted at /api/comments):
 *   GET  /?post_slug=...   list approved comments for a post (paginated)
 *   POST /                  submit a new comment (status='pending')
 *
 * Admin surface (mounted at /api/admin/comments under the existing auth gate):
 *   GET    /                list with status / search filters
 *   PATCH  /:id/status      approve / mark as spam / reinstate
 *   DELETE /:id             hard delete
 *
 * Defence in depth on the public POST mirrors inquiry-routes.ts:
 *   1. Honeypot field (silent 200 if filled — never let bots learn).
 *   2. KV-backed IP rate limit: 5 / hour.
 *   3. Turnstile CAPTCHA verification (when keys are configured).
 *   4. Akismet spam check (when API key is configured).
 *   5. zod validation.
 */

const RATE_LIMIT_PER_HOUR = 5;
const RATE_LIMIT_TTL_SECONDS = 3600;
const PUBLIC_PAGE_SIZE = 50;

// ─── public ─────────────────────────────────────────────────────────────────

export const publicComments = new Hono<{ Bindings: Env }>();

interface PublicCommentRow {
  id: number;
  author_email: string;
  content: string;
  created_at: string;
}

publicComments.get('/', async (c) => {
  const slug = c.req.query('post_slug')?.trim();
  if (!slug) return c.json({ error: 'post_slug required' }, 400);

  const result = await c.env.DB
    .prepare(
      `SELECT id, author_email, content, created_at
       FROM comments
       WHERE post_slug = ? AND status = 'approved'
       ORDER BY created_at DESC
       LIMIT ?`,
    )
    .bind(slug, PUBLIC_PAGE_SIZE)
    .all<PublicCommentRow>();

  return c.json({
    entries: (result.results ?? []).map((r) => ({
      id: r.id,
      authorName: emailToDisplayName(r.author_email),
      content: r.content,
      createdAt: r.created_at,
    })),
  });
});

publicComments.post('/', async (c) => {
  const ip = c.req.header('cf-connecting-ip') ?? 'unknown';

  // Rate limit (best-effort; KV is eventually consistent).
  const rateKey = `cmt-rate:${ip}`;
  const prev = await c.env.KV.get(rateKey);
  const next = (prev ? parseInt(prev, 10) || 0 : 0) + 1;
  if (next > RATE_LIMIT_PER_HOUR) {
    return c.json({ error: 'too many submissions, try again later' }, 429);
  }
  await c.env.KV.put(rateKey, String(next), { expirationTtl: RATE_LIMIT_TTL_SECONDS });

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'invalid JSON' }, 400);
  }
  const parsed = commentSubmitSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'validation', issues: parsed.error.issues }, 422);

  // Honeypot — silently 200 to avoid telling bots they failed.
  if (parsed.data.hp && parsed.data.hp.length > 0) {
    return c.json({ ok: true, id: 0 });
  }

  const data = parsed.data;

  // Turnstile verification (skip if no keys configured).
  const turnstileOk = await verifyTurnstile(data.turnstileToken, c.env, c.env.DB);
  if (!turnstileOk) {
    return c.json({ error: 'CAPTCHA verification failed. Please try again.' }, 403);
  }

  // Akismet spam check (skip if no API key configured).
  const spamResult = await checkAkismet({
    blog: c.env.PUBLIC_SITE_URL || 'https://localhost',
    userIp: ip,
    userAgent: c.req.header('user-agent') ?? '',
    commentAuthor: data.authorName || data.authorEmail,
    commentAuthorEmail: data.authorEmail,
    commentContent: data.content,
    commentType: 'comment',
  }, c.env, c.env.DB);

  const initialStatus = spamResult === 'spam' ? 'spam' : 'pending';

  // Reject comments on non-existent or unpublished posts. Stops bot fishing
  // for arbitrary slugs and keeps the comments table tidy.
  const post = await c.env.DB
    .prepare(`SELECT 1 FROM cms_news WHERE slug = ? AND status = 'published'`)
    .bind(data.postSlug)
    .first<{ 1: number }>();
  if (!post) return c.json({ error: 'post not found' }, 404);

  const inserted = await c.env.DB
    .prepare(
      `INSERT INTO comments (post_slug, author_email, content, status)
       VALUES (?, ?, ?, ?)
       RETURNING id`,
    )
    .bind(data.postSlug, data.authorEmail, data.content, initialStatus)
    .first<{ id: number }>();
  if (!inserted) return c.json({ error: 'insert failed' }, 500);

  writeAuditAsync(c.env.DB, {
    adminEmail: 'public',
    action: 'comment.create',
    targetType: 'comment',
    detail: { commentId: inserted.id, postSlug: data.postSlug, email: data.authorEmail },
    ip,
  }, c.executionCtx);

  // Email + webhook side-effects.
  await Promise.allSettled([
    c.env.EMAIL_QUEUE.send({
      type: 'comment-pending',
      commentId: inserted.id,
      postSlug: data.postSlug,
      authorEmail: data.authorEmail,
    }),
    c.env.NOTIFY_QUEUE.send({
      event: 'comment.created',
      commentId: inserted.id,
      postSlug: data.postSlug,
      authorEmail: data.authorEmail,
    }),
  ]);

  return c.json({ ok: true, id: inserted.id });
});

/** Take "alice@example.com" → "alice". Cheap pseudonymisation so we don't
 *  splash full email addresses on the public page. */
function emailToDisplayName(email: string): string {
  const at = email.indexOf('@');
  if (at <= 0) return 'Anonymous';
  const local = email.slice(0, at);
  // First letter uppercased; rest unchanged. Truncate so weird long locals
  // don't break layout.
  return (local[0]?.toUpperCase() ?? '') + local.slice(1, 24);
}

// ─── admin ──────────────────────────────────────────────────────────────────
// Mounted under /api/admin/comments. Auth gate is on the parent adminApp.

type Variables = {
  admin: { id: string; email: string; name: string };
  ip: string;
};

export const adminComments = new Hono<{ Bindings: Env; Variables: Variables }>();

interface AdminCommentRow {
  id: number;
  post_slug: string;
  author_email: string;
  content: string;
  status: string;
  created_at: string;
}

adminComments.get('/', async (c) => {
  const status = c.req.query('status');
  const search = c.req.query('q');
  const limit = Math.min(parseInt(c.req.query('limit') ?? '100', 10) || 100, 500);
  const offset = parseInt(c.req.query('offset') ?? '0', 10) || 0;

  const where: string[] = [];
  const args: unknown[] = [];
  if (status && (COMMENT_STATUSES as readonly string[]).includes(status)) {
    where.push('status = ?');
    args.push(status);
  }
  if (search) {
    where.push('(author_email LIKE ? OR content LIKE ? OR post_slug LIKE ?)');
    args.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const sql = `
    SELECT id, post_slug, author_email, content, status, created_at
    FROM comments
    ${whereSql}
    ORDER BY created_at DESC
    LIMIT ? OFFSET ?`;
  args.push(limit, offset);

  const result = await c.env.DB.prepare(sql).bind(...args).all<AdminCommentRow>();
  return c.json({
    entries: (result.results ?? []).map((r) => ({
      id: r.id,
      postSlug: r.post_slug,
      authorEmail: r.author_email,
      content: r.content,
      status: r.status,
      createdAt: r.created_at,
    })),
    limit,
    offset,
  });
});

adminComments.patch('/:id/status', async (c) => {
  const id = parseInt(c.req.param('id'), 10);
  if (!Number.isFinite(id)) return c.json({ error: 'invalid id' }, 400);
  const admin = c.get('admin');

  const body = await c.req.json().catch(() => ({}));
  const parsed = commentStatusUpdateSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'validation', issues: parsed.error.issues }, 422);

  const result = await c.env.DB
    .prepare('UPDATE comments SET status = ? WHERE id = ?')
    .bind(parsed.data.status as CommentStatus, id)
    .run();
  if ((result.meta.changes ?? 0) === 0) return c.json({ error: 'not found' }, 404);

  writeAuditAsync(c.env.DB, {
    adminEmail: admin.email,
    action: 'comment.update',
    targetType: 'comment',
    detail: { commentId: id, newStatus: parsed.data.status },
    ip: c.get('ip'),
  }, c.executionCtx);

  return c.json({ ok: true, status: parsed.data.status });
});

adminComments.delete('/:id', async (c) => {
  const id = parseInt(c.req.param('id'), 10);
  if (!Number.isFinite(id)) return c.json({ error: 'invalid id' }, 400);
  const admin = c.get('admin');

  const result = await c.env.DB.prepare('DELETE FROM comments WHERE id = ?').bind(id).run();
  if ((result.meta.changes ?? 0) === 0) return c.json({ error: 'not found' }, 404);

  writeAuditAsync(c.env.DB, {
    adminEmail: admin.email,
    action: 'comment.delete',
    targetType: 'comment',
    detail: { commentId: id },
    ip: c.get('ip'),
  }, c.executionCtx);

  return c.json({ ok: true });
});
