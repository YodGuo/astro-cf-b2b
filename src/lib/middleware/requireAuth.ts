import type { MiddlewareHandler } from 'hono';
import { createAuth } from '../auth';

type AuthVariables = {
  user: { id: string; email: string; name: string; role: string };
  ip: string;
};

export const requireAuth = (): MiddlewareHandler<{ Bindings: Env; Variables: AuthVariables }> =>
  async (c, next) => {
    const auth = createAuth(c.env);
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    const user = session?.user as
      | { id: string; email: string; name: string; role?: string }
      | undefined;
    if (!user) return c.json({ error: 'unauthenticated' }, 401);
    c.set('user', { id: user.id, email: user.email, name: user.name, role: user.role ?? 'customer' });
    c.set('ip', c.req.header('cf-connecting-ip') ?? 'unknown');
    await next();
  };