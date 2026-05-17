import { betterAuth } from 'better-auth';

/**
 * Build the Better Auth instance bound to the current Cloudflare env.
 * Called per-request inside Astro routes / middleware so it picks up the
 * request-scoped D1 binding (Workers do not allow top-level env access).
 *
 * Schema: see migrations/0001_init.sql — tables & columns match Better Auth
 * defaults (singular table names, camelCase columns) so no field overrides
 * are needed here.
 */
export function createAuth(env: Env) {
  // Trusted origins for Better Auth — independent of CORS, used to validate
  // sign-up/sign-in Origin headers and the BASE_URL for redirects. Sources
  // mirror src/lib/hono.ts: PUBLIC_SITE_URL canonical + ALLOWED_ORIGINS extras
  // + localhost dev fallbacks when no real site URL is set.
  const trustedOrigins = new Set<string>();
  const site = env.PUBLIC_SITE_URL?.trim();
  if (site) trustedOrigins.add(site.replace(/\/$/, ''));
  for (const o of (env.ALLOWED_ORIGINS ?? '').split(',')) {
    const v = o.trim().replace(/\/$/, '');
    if (v) trustedOrigins.add(v);
  }
  if (!site || site.startsWith('http://localhost') || site.startsWith('http://127.0.0.1')) {
    trustedOrigins.add('http://localhost:4321');
    trustedOrigins.add('http://127.0.0.1:4321');
  }

  return betterAuth({
    // Kysely adapter auto-detects D1 via the "batch/exec/prepare" interface.
    database: env.DB,
    secret: env.BETTER_AUTH_SECRET,
    baseURL: site || 'http://localhost:4321',
    trustedOrigins: Array.from(trustedOrigins),

    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      sendResetPassword: async (data) => {
        await env.EMAIL_QUEUE.send({
          type: 'password-reset',
          email: data.user.email,
          name: data.user.name,
          url: data.url,
          token: data.token,
        });
      },
    },

    emailVerification: {
      sendOnSignUp: true,
      sendVerificationEmail: async (data) => {
        await env.EMAIL_QUEUE.send({
          type: 'email-verification',
          email: data.user.email,
          name: data.user.name,
          url: data.url,
          token: data.token,
        });
      },
    },

    user: {
      additionalFields: {
        // Stored on the `user` table; not user-settable on signup.
        role: {
          type: 'string' as const,
          defaultValue: 'customer',
          input: false,
        },
      },
    },

    session: {
      expiresIn: 60 * 60 * 8,
      updateAge: 60 * 60 * 4,
    },

    // Per-route brute-force protection on /api/auth/sign-in (readme §14).
    rateLimit: {
      enabled: true,
      window: 60 * 15,
      max: 5,
    },
  });
}
