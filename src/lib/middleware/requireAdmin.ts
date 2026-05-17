import type { MiddlewareHandler } from 'hono';
import { createAuth } from '../auth';

type AdminVariables = {
  admin: { id: string; email: string; name: string };
  ip: string;
};

export const requireAdmin = (): MiddlewareHandler<{ Bindings: Env; Variables: AdminVariables }> =>
  async (c, next) => {
    const auth = createAuth(c.env);
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    const user = session?.user as
      | { id: string; email: string; name: string; role?: string }
      | undefined;
    if (!user) return c.json({ error: 'unauthenticated' }, 401);
    if (user.role !== 'admin') return c.json({ error: 'forbidden' }, 403);
    c.set('admin', { id: user.id, email: user.email, name: user.name });
    c.set('ip', c.req.header('cf-connecting-ip') ?? 'unknown');
    await next();
  };