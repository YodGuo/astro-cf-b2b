import { handleEmailBatch, type EmailPayload } from './email';
import {
  handleNotifyBatch,
  type NotifyPayload,
  type InquirySlaBreachedPayload,
} from './notification';
import {
  recomputeSlaBatch,
  fetchSlaBreachedSnapshots,
} from '../../../src/lib/inquiry-sla';

interface Env {
  KV: KVNamespace;
  DB: D1Database;
  NOTIFY_QUEUE: Queue<NotifyPayload>;
  RESEND_API_KEY: string;
  SENDER_EMAIL: string;
  PUBLIC_SITE_URL: string;
  SLACK_WEBHOOK: string;
  DISCORD_WEBHOOK: string;
  WECOM_WEBHOOK: string;
}

export default {
  async queue(batch: MessageBatch, env: Env): Promise<void> {
    switch (batch.queue) {
      case 'email-queue':
        await handleEmailBatch(batch as MessageBatch<EmailPayload>, env);
        break;
      case 'notify-queue':
        await handleNotifyBatch(batch as MessageBatch<NotifyPayload>, env);
        break;
      default:
        console.error(`Unknown queue: ${batch.queue}`);
        batch.ackAll();
    }
  },

  /**
   * M5 SLA cron entry. Runs every 5 minutes (see wrangler.toml [triggers]).
   *
   * Pipeline:
   *   1. recomputeSlaBatch — single SELECT + per-row maybe-UPDATE; returns
   *      ids that flipped INTO red on this tick.
   *   2. fetchSlaBreachedSnapshots — second SELECT (only when 1 found new
   *      breaches) to pull customer info + overdue minutes for the payload.
   *   3. NOTIFY_QUEUE.send — one message per snapshot, the consumer above
   *      will fan it out to whichever webhook channels are configured.
   *
   * Idempotence: recomputeSlaBatch is a no-op when nothing changed, so a
   * retried/duplicate cron tick produces zero writes and zero notifications.
   * The `newlyBreached` filter ensures a row already-red on the previous
   * tick is NOT re-enqueued.
   *
   * Error handling: any throw bubbles out of `scheduled()` — Cloudflare
   * marks the invocation as failed (visible in dashboard), and the next
   * tick re-runs from scratch. We deliberately don't try/catch around
   * individual sends: at-least-once semantics on the notify queue plus the
   * already-red guard above make duplicate delivery cheap and missed
   * delivery the bigger risk.
   */
  async scheduled(
    _controller: ScheduledController,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<void> {
    const tick = async () => {
      const now = new Date();
      const { newlyBreached } = await recomputeSlaBatch(env.DB, { now });
      if (newlyBreached.length === 0) return;

      const snapshots = await fetchSlaBreachedSnapshots(env.DB, newlyBreached, now);
      await Promise.allSettled(
        snapshots.map((s) => {
          const payload: InquirySlaBreachedPayload = {
            event: 'inquiry.sla_breached',
            inquiryId: s.id,
            customerEmail: s.customerEmail,
            customerName: s.customerName,
            status: s.status,
            overdueMinutes: s.overdueMinutes,
          };
          return env.NOTIFY_QUEUE.send(payload);
        }),
      );
    };

    // waitUntil keeps the runtime alive for queue sends after scheduled()
    // returns — Workers cron handlers are otherwise free to be torn down
    // the instant the function resolves.
    ctx.waitUntil(tick());
  },
};