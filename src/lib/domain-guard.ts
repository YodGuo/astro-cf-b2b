import type { MiddlewareHandler } from 'hono';

function isLocalDev(host: string): boolean {
  return (
    !host ||
    host.startsWith('127.0.0.1') ||
    host.startsWith('localhost') ||
    host.startsWith('::1') ||
    host.startsWith('192.168.') ||
    host.startsWith('10.') ||
    host.startsWith('169.254.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  );
}

function cleanHost(host: string): string {
  return host.split(':')[0] ?? host;
}

export function domainGuard(mode: 'public' | 'admin'): MiddlewareHandler<{ Bindings: Env }> {
  return async (c, next) => {
    const host = cleanHost(c.req.header('host') ?? '');

    if (isLocalDev(host)) {
      return next();
    }

    const publicDomain = c.env.PUBLIC_DOMAIN?.trim();
    const adminDomain = c.env.ADMIN_DOMAIN?.trim();

    if (!publicDomain && !adminDomain) {
      return next();
    }

    if (mode === 'public') {
      if (adminDomain && host === adminDomain) {
        return c.json({ error: 'not found' }, 404);
      }
      if (publicDomain && host !== publicDomain && host !== adminDomain) {
        return c.json({ error: 'not found' }, 404);
      }
    }

    if (mode === 'admin') {
      if (publicDomain && host === publicDomain) {
        return c.json({ error: 'not found' }, 404);
      }
      if (adminDomain && host !== adminDomain) {
        return c.json({ error: 'not found' }, 404);
      }
    }

    await next();
  };
}