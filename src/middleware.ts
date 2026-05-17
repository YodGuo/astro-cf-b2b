import { defineMiddleware } from 'astro:middleware';

async function sha256(message: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(message);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function isSessionRevoked(env: Env, request: Request): Promise<boolean> {
  const cookieHeader = request.headers.get('cookie') || '';
  const match = cookieHeader.match(/(?:^|;\s*)better-auth\.session_token=([^;]+)/);
  if (!match) return false;

  const token = match[1];
  const fingerprint = await sha256(token);

  const row = await env.DB
    .prepare('SELECT 1 FROM session_revocations WHERE token_fingerprint = ?')
    .bind(fingerprint)
    .first();
  return !!row;
}

/**
 * Route prefixes that require an authenticated `admin` user. Anything else
 * passes through; per-API authorisation lives in Hono routes (cms-routes.ts).
 *
 * Side-effect: when the request is for an /admin page, we put the user object
 * on context.locals so layouts can render the admin email / role without a
 * second round-trip to Better Auth.
 *
 * Note on imports: we deliberately load `cloudflare:workers` *dynamically*.
 * That module exists only in the workerd runtime; resolving it statically
 * would crash `astro build` while it prerenders public pages in Node. The
 * try/catch lets prerender pass through (admin pages should set
 * prerender=false so this only fires at real request time anyway).
 */
const ADMIN_PREFIXES = ['/admin'];
const ACCOUNT_PREFIXES = ['/account'];
const PUBLIC_ADMIN_PATHS = ['/admin/login', '/admin/logout'];
const PUBLIC_ACCOUNT_PATHS = ['/account/login', '/account/forgot-password', '/account/reset-password'];

function sanitizeNext(raw: string): string {
  if (!raw || raw === '/') return '';
  if (!raw.startsWith('/')) return '';
  if (/^\/\/+/.test(raw)) return '';
  if (/[<>"'{}|\\^`]/.test(raw)) return '';
  return encodeURIComponent(raw);
}

export const onRequest = defineMiddleware(async (context, next) => {
  const url = new URL(context.request.url);
  const isAdminRoute = ADMIN_PREFIXES.some((p) => url.pathname.startsWith(p));
  const isAccountRoute = ACCOUNT_PREFIXES.some((p) => url.pathname.startsWith(p));

  let env: Env;
  let createAuth: (env: Env) => { api: { getSession: (opts: { headers: Headers }) => Promise<{ user?: { id: string; email: string; name: string; role?: string } } | null> } };
  try {
    env = (await import('cloudflare:workers')).env;
    createAuth = (await import('./lib/auth')).createAuth;
  } catch {
    return next();
  }

  const auth = createAuth(env);
  const session = await auth.api.getSession({ headers: context.request.headers });

  // For public routes, set user on locals if session exists (for pre-filling forms, etc.)
  if (!isAdminRoute && !isAccountRoute) {
    if (session?.user) {
      context.locals.user = {
        id: session.user.id,
        email: session.user.email,
        name: session.user.name,
        role: session.user.role ?? 'customer',
      };
    }
    return next();
  }

  // The login page must stay reachable without a session.
  if (isAdminRoute && PUBLIC_ADMIN_PATHS.includes(url.pathname)) return next();
  if (isAccountRoute && PUBLIC_ACCOUNT_PATHS.includes(url.pathname)) return next();

  if (!session?.user) {
    if (isAccountRoute) {
      const next = sanitizeNext(url.pathname + url.search);
      return Response.redirect(new URL(`/account/login?next=${next}`, url), 302);
    }
    const next = sanitizeNext(url.pathname + url.search);
    return Response.redirect(new URL(`/admin/login?next=${next}`, url), 302);
  }

  if (await isSessionRevoked(env, context.request)) {
    if (isAccountRoute) {
      const next = sanitizeNext(url.pathname + url.search);
      return Response.redirect(new URL(`/account/login?next=${next}`, url), 302);
    }
    const next = sanitizeNext(url.pathname + url.search);
    return Response.redirect(new URL(`/admin/login?next=${next}`, url), 302);
  }

  const user = session.user;

  // Account routes: allow any authenticated user (customer, admin, etc.)
  if (isAccountRoute) {
    context.locals.user = {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role ?? 'customer',
    };
    return next();
  }

  // Admin routes: require admin role
  if (user.role !== 'admin') {
    return new Response('Forbidden', { status: 403 });
  }

  context.locals.user = {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
  };

  return next();
});
