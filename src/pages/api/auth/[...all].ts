import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { createAuth } from '../../../lib/auth';

/**
 * Better Auth catch-all route. Mounts every Better Auth endpoint under
 * /api/auth/* (sign-in, sign-up, sign-out, get-session, etc.).
 */
export const ALL: APIRoute = async (context) => {
  const auth = createAuth(env);
  return auth.handler(context.request);
};

export const prerender = false;
