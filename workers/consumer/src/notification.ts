/**
 * Notification queue consumer.
 *
 * Two payload shapes are accepted on NOTIFY_QUEUE:
 *
 * 1. **Channel-form** (legacy / direct): `{ channel, text, title? }` — the
 *    caller already decided where to send and what to say. We just POST it.
 *
 * 2. **Event-form** (business event): `{ event: 'inquiry.created', ... }` —
 *    the caller emits a semantic event; this consumer formats the message
 *    and fans it out to every webhook that's configured in env (SLACK /
 *    DISCORD / WECOM). Empty env strings disable that channel.
 *
 * The two shapes are discriminated by the presence of `event`. Future M5
 * events (`inquiry.sla_breached`, `inquiry.assigned`, …) extend the union
 * here; the producer in `src/lib/inquiry-routes.ts` is the source of truth
 * for what gets enqueued.
 */

interface ChannelNotifyPayload {
  channel: 'slack' | 'discord' | 'wecom';
  text: string;
  title?: string;
}

export interface InquiryCreatedPayload {
  event: 'inquiry.created';
  inquiryId: number;
  customerEmail: string;
  customerName: string;
}

export interface InquirySlaBreachedPayload {
  event: 'inquiry.sla_breached';
  inquiryId: number;
  customerEmail: string;
  customerName: string;
  /** Current SLA stage at breach time — disambiguates "new" / "processing" / "quoted" deadlines. */
  status: 'new' | 'processing' | 'quoted';
  /**
   * Whole minutes past the SLA deadline at the moment the producer enqueued
   * the message. Sized at enqueue time (not on receipt) so retries / queue
   * delays don't drift the headline number; the renderer is pure.
   */
  overdueMinutes: number;
}

type EventPayload = InquiryCreatedPayload | InquirySlaBreachedPayload;

export type NotifyPayload = ChannelNotifyPayload | EventPayload;

interface NotifyEnv {
  SLACK_WEBHOOK: string;
  DISCORD_WEBHOOK: string;
  WECOM_WEBHOOK: string;
}

async function postJson(url: string, body: unknown): Promise<boolean> {
  if (!url) return false;
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return res.ok;
  } catch (err) {
    console.error('Webhook POST failed:', (err as Error).message);
    return false;
  }
}

function slackPayload(p: ChannelNotifyPayload) {
  return { text: p.title ? `*${p.title}*\n${p.text}` : p.text };
}

function discordPayload(p: ChannelNotifyPayload) {
  return {
    content: p.title ? `**${p.title}**\n${p.text}` : p.text,
  };
}

function wecomPayload(p: ChannelNotifyPayload) {
  return {
    msgtype: 'markdown',
    markdown: { content: p.title ? `# ${p.title}\n${p.text}` : p.text },
  };
}

/**
 * Render an inquiry.created event into the channel-form fields consumed by
 * the per-channel payload helpers. Pure function — no env, no fetch — so it
 * can be unit tested without mocking the runtime.
 */
export function formatInquiryCreated(p: InquiryCreatedPayload): { title: string; text: string } {
  return {
    title: `New Inquiry #${p.inquiryId}`,
    text: `📩 From ${p.customerName} <${p.customerEmail}>`,
  };
}

/**
 * Compact "Xh Ymin" / "Xh" / "Ymin" rendering for an integer minute count.
 * 0 minutes is rendered as "0min" rather than empty so a zero-duration
 * breach (deadline just barely passed) still produces readable output.
 */
function formatDuration(minutes: number): string {
  const abs = Math.max(0, Math.floor(minutes));
  if (abs < 60) return `${abs}min`;
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}min`;
}

/**
 * Render an inquiry.sla_breached event. Pure function — same testability
 * contract as `formatInquiryCreated`. Title carries the inquiry id +
 * current stage (so a glance tells reader which SLA window expired); text
 * carries the overdue duration + customer identity.
 */
export function formatSlaBreached(p: InquirySlaBreachedPayload): { title: string; text: string } {
  return {
    title: `🔴 SLA Breach #${p.inquiryId} (${p.status})`,
    text: `Overdue by ${formatDuration(p.overdueMinutes)} — ${p.customerName} <${p.customerEmail}>`,
  };
}

function renderEvent(p: EventPayload): { title: string; text: string } {
  switch (p.event) {
    case 'inquiry.created':      return formatInquiryCreated(p);
    case 'inquiry.sla_breached': return formatSlaBreached(p);
  }
}

async function fanoutEvent(p: EventPayload, env: NotifyEnv): Promise<boolean> {
  const { title, text } = renderEvent(p);
  // Reuse the same per-channel formatters so the rendered message stays
  // consistent with anything a direct ChannelNotifyPayload would produce.
  const base: ChannelNotifyPayload = { channel: 'slack', text, title };

  const targets: Array<{ url: string; payload: unknown }> = [];
  if (env.SLACK_WEBHOOK)   targets.push({ url: env.SLACK_WEBHOOK,   payload: slackPayload({ ...base, channel: 'slack' }) });
  if (env.DISCORD_WEBHOOK) targets.push({ url: env.DISCORD_WEBHOOK, payload: discordPayload({ ...base, channel: 'discord' }) });
  if (env.WECOM_WEBHOOK)   targets.push({ url: env.WECOM_WEBHOOK,   payload: wecomPayload({ ...base, channel: 'wecom' }) });

  // No channels configured = nothing to do. Ack the message so we don't
  // retry forever waiting for someone to add a webhook URL.
  if (targets.length === 0) return true;

  const results = await Promise.allSettled(targets.map((t) => postJson(t.url, t.payload)));
  // At-least-once success policy: if any channel delivered, ack the message.
  // Retrying for the channel that failed would re-send to the channel that
  // succeeded — duplicate-delivery is worse than skip-one in this domain.
  return results.some((r) => r.status === 'fulfilled' && r.value === true);
}

export async function handleNotifyBatch(
  batch: MessageBatch<NotifyPayload>,
  env: NotifyEnv,
): Promise<void> {
  for (const msg of batch.messages) {
    const p = msg.body;
    let ok = false;

    if ('event' in p) {
      switch (p.event) {
        case 'inquiry.created':
        case 'inquiry.sla_breached':
          ok = await fanoutEvent(p, env);
          break;
        default: {
          // Unknown event — ack to avoid an infinite retry loop, but log so
          // we notice. The producer should be the source of truth; if a new
          // event lands here, the consumer needs a matching case.
          //
          // `_exhaustive: never = p` is the compile-time exhaustiveness
          // guard: TS narrows p to `never` once every case above has
          // handled its union member, so any new event added to the
          // EventPayload union without a matching case here will fail to
          // compile. Logging stringified `p` keeps a runtime trail too.
          const _exhaustive: never = p;
          console.error('Unknown notify event:', JSON.stringify(_exhaustive));
          ok = true;
        }
      }
    } else {
      switch (p.channel) {
        case 'slack':
          ok = await postJson(env.SLACK_WEBHOOK, slackPayload(p));
          break;
        case 'discord':
          ok = await postJson(env.DISCORD_WEBHOOK, discordPayload(p));
          break;
        case 'wecom':
          ok = await postJson(env.WECOM_WEBHOOK, wecomPayload(p));
          break;
      }
    }

    if (ok) {
      msg.ack();
    } else {
      msg.retry({ delaySeconds: 120 });
    }
  }
}
