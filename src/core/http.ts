/**
 * HTTP layer helpers built on top of Hono.
 *
 * Phase 0 scaffolding: typed factory + conventional shapes only. Phase 2 adds
 * the global error middleware that maps AppError → JSON response. Phase 6
 * replaces src/lib/hono.ts with this module entirely.
 */

import { Hono } from 'hono';

/**
 * Standard env binding used by every admin/account/public sub-app. Mirrors
 * the current src/lib/hono.ts pattern so we can migrate one feature at a time
 * without churning the rest.
 */
export type AppEnv = { Bindings: Env };

/**
 * Factory for a new Hono sub-app pre-typed with our Env bindings. Kept thin —
 * feature code composes middleware on top, this doesn't try to bake in cross
 * cutting concerns yet.
 */
export function createApp(): Hono<AppEnv> {
  return new Hono<AppEnv>();
}

/**
 * Conventional pagination envelope returned by list endpoints.
 */
export interface Page<T> {
  entries: T[];
  total?: number;
  limit: number;
  offset: number;
}
