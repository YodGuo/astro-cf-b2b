import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { app } from '../../lib/hono';

export const ALL: APIRoute = (context) => {
  return app.fetch(context.request, env, context.locals.cfContext);
};

export const prerender = false;
