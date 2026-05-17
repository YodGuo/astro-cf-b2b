/**
 * Structured logger for Cloudflare Workers.
 *
 * Outputs one JSON line per event via console.log so Logpush / `wrangler tail`
 * can parse them. We deliberately stay on console.log (rather than .info/.warn/
 * .error) because the Workers runtime serialises those differently across logs
 * and we want a single uniform stream.
 *
 * Phase 0 scaffolding: thin wrapper, no transports/sinks yet. Phase 3 will add
 * trace_id propagation; v5.0 observability adds metric counters and Logpush
 * routing.
 */

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface LogContext {
  [key: string]: unknown;
}

export interface Logger {
  debug(msg: string, ctx?: LogContext): void;
  info(msg: string, ctx?: LogContext): void;
  warn(msg: string, ctx?: LogContext): void;
  error(msg: string, ctx?: LogContext): void;
  child(ctx: LogContext): Logger;
}

function emit(level: LogLevel, msg: string, ctx: LogContext): void {
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    msg,
    ...ctx,
  });
  console.log(line);
}

export function createLogger(baseCtx: LogContext = {}): Logger {
  return {
    debug: (msg, ctx) => emit('debug', msg, { ...baseCtx, ...ctx }),
    info:  (msg, ctx) => emit('info',  msg, { ...baseCtx, ...ctx }),
    warn:  (msg, ctx) => emit('warn',  msg, { ...baseCtx, ...ctx }),
    error: (msg, ctx) => emit('error', msg, { ...baseCtx, ...ctx }),
    child: (ctx) => createLogger({ ...baseCtx, ...ctx }),
  };
}

export const logger = createLogger();
