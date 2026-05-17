/**
 * Shared security helpers for Turnstile CAPTCHA verification and Akismet
 * spam detection. Both read their credentials from env vars first, then
 * fall back to the api_configs D1 table so admins can update keys via the
 * UI without a redeploy.
 */

interface AkismetParams {
  blog: string;
  userIp: string;
  userAgent: string;
  commentAuthor?: string;
  commentAuthorEmail: string;
  commentContent: string;
  commentType?: string;
}

/**
 * Verify a Cloudflare Turnstile token.
 *
 * Returns `true` when:
 *   1. No Turnstile secret is configured (skip mode — backward compatible).
 *   2. The token passes verification.
 *
 * Returns `false` when the token is missing or verification fails.
 */
export async function verifyTurnstile(
  token: string | undefined,
  env: Env,
  db: D1Database,
): Promise<boolean> {
  let secret = env.TURNSTILE_SECRET_KEY?.trim();

  if (!secret) {
    const row = await db
      .prepare("SELECT secret FROM api_configs WHERE provider = 'turnstile' AND enabled = 1")
      .first<{ secret: string }>();
    if (row?.secret) secret = row.secret.trim();
  }

  if (!secret) return true;

  if (!token) return false;

  try {
    const formData = new FormData();
    formData.append('secret', secret);
    formData.append('response', token);

    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: formData,
    });
    const data = (await res.json()) as { success: boolean };
    return data.success === true;
  } catch {
    return false;
  }
}

/**
 * Check a submission against Akismet spam detection.
 *
 * Returns `'spam'` when Akismet marks it as spam, `'ham'` when legitimate,
 * and `'unknown'` when no Akismet key is configured or the check fails.
 */
export async function checkAkismet(
  params: AkismetParams,
  env: Env,
  db: D1Database,
): Promise<'spam' | 'ham' | 'unknown'> {
  let apiKey = env.AKISMET_API_KEY?.trim();

  if (!apiKey) {
    const row = await db
      .prepare("SELECT key FROM api_configs WHERE provider = 'akismet' AND enabled = 1")
      .first<{ key: string }>();
    if (row?.key) apiKey = row.key.trim();
  }

  if (!apiKey) return 'unknown';

  try {
    const formData = new FormData();
    formData.append('blog', params.blog);
    formData.append('user_ip', params.userIp);
    formData.append('user_agent', params.userAgent);
    if (params.commentAuthor) formData.append('comment_author', params.commentAuthor);
    formData.append('comment_author_email', params.commentAuthorEmail);
    formData.append('comment_content', params.commentContent);
    if (params.commentType) formData.append('comment_type', params.commentType);

    const res = await fetch(`https://${apiKey}.rest.akismet.com/1.1/comment-check`, {
      method: 'POST',
      body: formData,
    });
    const text = await res.text();
    return text.trim() === 'true' ? 'spam' : 'ham';
  } catch {
    return 'unknown';
  }
}