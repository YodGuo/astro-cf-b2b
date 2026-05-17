import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { adminApp } from './cms-routes';
import { publicComments } from './comment-routes';
import { publicInquiry } from './inquiry-routes';
import { translationRoutes } from './translation-routes';
import { domainGuard } from './domain-guard';
import { accountApp } from './account-routes';

const app = new Hono<{ Bindings: Env }>().basePath('/api');

/**
 * CORS allowlist sources, in priority order:
 *   1. PUBLIC_SITE_URL — the canonical site origin (always allowed).
 *   2. ALLOWED_ORIGINS — optional comma-separated extras (staging mirrors,
 *      preview branches, internal tools).
 *   3. Localhost dev fallbacks — only when PUBLIC_SITE_URL is the dev value
 *      or unset, so production never silently allows localhost.
 *
 * We compute this per-request via a function-form `origin` so the values are
 * read from `c.env` (Cloudflare bindings), not the worker's module init.
 */
function buildAllowlist(env: Env): Set<string> {
  const list = new Set<string>();
  const site = env.PUBLIC_SITE_URL?.trim();
  if (site) list.add(site.replace(/\/$/, ''));
  for (const o of (env.ALLOWED_ORIGINS ?? '').split(',')) {
    const v = o.trim().replace(/\/$/, '');
    if (v) list.add(v);
  }
  // Dev convenience: only when no real site URL is configured, or it points
  // at localhost itself. Production deployments set PUBLIC_SITE_URL to the
  // real origin and these never apply.
  if (!site || site.startsWith('http://localhost') || site.startsWith('http://127.0.0.1')) {
    list.add('http://localhost:4321');
    list.add('http://127.0.0.1:4321');
  }
  return list;
}

app.use('*', async (c, next) => {
  const allow = buildAllowlist(c.env);
  return cors({
    origin: (origin) => (origin && allow.has(origin) ? origin : null),
    credentials: true,
  })(c, next);
});

app.get('/health', async (c) => {
  try {
    await c.env.DB.prepare('SELECT 1').run();
    return c.json({ status: 'ok', db: 'connected', ts: new Date().toISOString() });
  } catch (err) {
    return c.json({ status: 'error', db: 'disconnected', message: String(err) }, 500);
  }
});

// ─── Domain-separated routes ──────────────────────────────────────────────
// Public routes: if adminDomain is set, accessing these on admin domain → 404
// Admin routes: if publicDomain is set, accessing /admin on public domain → 404

// Public inquiry submission. Open route — protected by honeypot + KV rate
// limit inside the handler.
app.use('/inquiry/*', domainGuard('public'));
app.route('/inquiry', publicInquiry);

// Public news comments — GET approved + POST pending. Same defence layers
// as /inquiry; admin moderation lives under /api/admin/comments.
app.use('/comments/*', domainGuard('public'));
app.route('/comments', publicComments);

// Translation routes — public read + admin CRUD
app.use('/translations/*', domainGuard('public'));
app.route('/translations', translationRoutes);

// Customer portal routes — require authenticated session (role=customer+)
app.use('/account/*', domainGuard('public'));
app.route('/account', accountApp);

// Admin sub-router (CMS CRUD + R2 media + inquiries + comments). All routes
// require role=admin; see the global middleware in cms-routes.ts.
app.use('/admin/*', domainGuard('admin'));
app.route('/admin', adminApp);

export { app };
