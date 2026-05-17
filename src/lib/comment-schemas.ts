import { z } from 'zod';

/**
 * Schemas for the news-comment flow.
 *
 * Public submission lives at POST /api/comments — open to the world but
 * protected by a honeypot, IP rate limit (KV) and (when configured) Akismet.
 * New rows always start `status='pending'`; admins approve/reject from
 * /admin/comments. Reads via GET /api/comments?post_slug=... are restricted
 * to status='approved' so unmoderated content never reaches readers.
 */

export const COMMENT_STATUSES = ['pending', 'approved', 'spam', 'deleted'] as const;
export type CommentStatus = (typeof COMMENT_STATUSES)[number];

export const commentSubmitSchema = z.object({
  postSlug: z.string().min(1).max(120),
  authorEmail: z.string().email().max(200),
  /** Display name. Optional — falls back to "Anonymous" in render. */
  authorName: z.string().max(120).optional(),
  /** Plain text only. Markdown is intentionally NOT rendered to side-step
   *  XSS surface; the public renderer escapes line-breaks via CSS. */
  content: z.string().min(2).max(2000),
  /** Honeypot: real browsers leave this empty; bots fill it. We accept any
   *  string (capped) so the runtime returns silent 200 instead of 422. */
  hp: z.string().max(200).optional(),
  /** Reserved for Turnstile token; validated when keys are wired in. */
  turnstileToken: z.string().optional(),
});

export type CommentSubmitInput = z.infer<typeof commentSubmitSchema>;

export const commentStatusUpdateSchema = z.object({
  status: z.enum(COMMENT_STATUSES),
});
