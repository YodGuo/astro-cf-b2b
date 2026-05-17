import { Hono } from 'hono';
import { writeAuditAsync } from './audit';
import { verifyTurnstile, checkAkismet } from './security';
import { markStatusTransitioned, markAdminResponse, isSlaStatus, parseAssignedToQuery, assignInquiry, pickAssignee } from './inquiry-sla';
import {
  INQUIRY_STATUSES,
  inquiryAssignSchema,
  inquiryStatusUpdateSchema,
  inquirySubmitSchema,
  type InquiryStatus,
} from './inquiry-schemas';

/**
 * Public POST /api/inquiry — open to the world. Defence in depth:
 *   1. Honeypot field (`hp`) — bots fill non-empty values.
 *   2. KV-backed IP rate limit: 5 / hour per IP.
 *   3. Turnstile CAPTCHA verification (when keys are configured).
 *   4. Akismet spam check (when API key is configured).
 *   5. zod validation of body.
 *
 * On success the inquiry is split across two D1 tables (inquiries +
 * inquiry_items). We do best-effort atomicity: insert parent first to learn
 * the id, batch the items, and roll back the parent if any item fails.
 *
 * Email + webhook notifications are sent via Cloudflare Queues.
 * Consumers in workers/consumer/ handle delivery (Resend / Slack / Discord / WeCom).
 */

const RATE_LIMIT_PER_HOUR = 5;
const RATE_LIMIT_TTL_SECONDS = 3600;

const ATTACHMENT_ALLOWED_MIME = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/vnd.dxf',
  'image/vnd.dwg',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
]);
const ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;

export const publicInquiry = new Hono<{ Bindings: Env }>();

publicInquiry.post('/upload', async (c) => {
  const ip = c.req.header('cf-connecting-ip') ?? 'unknown';

  const rateKey = `inq-upload:${ip}`;
  const prev = await c.env.KV.get(rateKey);
  const next = (prev ? parseInt(prev, 10) || 0 : 0) + 1;
  if (next > 10) {
    return c.json({ error: 'too many uploads, try again later' }, 429);
  }
  await c.env.KV.put(rateKey, String(next), { expirationTtl: 3600 });

  const contentType = c.req.header('content-type') ?? '';
  const mime = contentType.split(';')[0].trim();
  if (!ATTACHMENT_ALLOWED_MIME.has(mime)) {
    return c.json({ error: `unsupported file type: ${mime}` }, 415);
  }

  const contentLength = c.req.header('content-length');
  if (contentLength && Number(contentLength) > ATTACHMENT_MAX_BYTES) {
    return c.json({ error: 'file too large (max 10MB)' }, 413);
  }

  const filenameHeader = c.req.header('x-filename') ?? 'upload';
  const safe = filenameHeader.replace(/[^a-zA-Z0-9._-]+/g, '-').slice(0, 80) || 'upload';
  const rand = crypto.randomUUID().slice(0, 8);
  const key = `inquiry-attachments/${rand}-${safe}`;

  if (!c.req.raw.body) return c.json({ error: 'empty body' }, 400);

  await c.env.R2.put(key, c.req.raw.body, {
    httpMetadata: { contentType: mime },
  });

  return c.json({
    r2Key: key,
    filename: filenameHeader,
    mime,
    publicUrl: `${c.env.R2_PUBLIC_URL}/${key}`,
  });
});

publicInquiry.post('/', async (c) => {
  const ip = c.req.header('cf-connecting-ip') ?? 'unknown';

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'invalid JSON' }, 400);
  }
  const parsed = inquirySubmitSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'validation', issues: parsed.error.issues }, 422);

  // Honeypot — silently 200 to avoid telling bots they failed.
  if (
    (parsed.data.hp && parsed.data.hp.length > 0) ||
    (parsed.data.hpPhone && parsed.data.hpPhone.length > 0) ||
    (parsed.data.hpWebsite && parsed.data.hpWebsite.length > 0)
  ) {
    return c.json({ ok: true, id: 0 });
  }

  const data = parsed.data;

  // Dual-dimension rate limit: IP + email (best-effort; KV is eventually consistent).
  const rateKeyIp = `inq-rate:${ip}`;
  const rateKeyEmail = `inq-rate-email:${data.customerEmail.toLowerCase()}`;
  const [prevIp, prevEmail] = await Promise.all([
    c.env.KV.get(rateKeyIp),
    c.env.KV.get(rateKeyEmail),
  ]);
  const nextIp = (prevIp ? parseInt(prevIp, 10) || 0 : 0) + 1;
  const nextEmail = (prevEmail ? parseInt(prevEmail, 10) || 0 : 0) + 1;
  if (nextIp > RATE_LIMIT_PER_HOUR || nextEmail > RATE_LIMIT_PER_HOUR) {
    return c.json({ error: 'too many submissions, try again later' }, 429);
  }
  await Promise.all([
    c.env.KV.put(rateKeyIp, String(nextIp), { expirationTtl: RATE_LIMIT_TTL_SECONDS }),
    c.env.KV.put(rateKeyEmail, String(nextEmail), { expirationTtl: RATE_LIMIT_TTL_SECONDS }),
  ]);

  // Turnstile verification (skip if no keys configured).
  const turnstileOk = await verifyTurnstile(data.turnstileToken, c.env, c.env.DB);
  if (!turnstileOk) {
    return c.json({ error: 'CAPTCHA verification failed. Please try again.' }, 403);
  }

  // Akismet spam check (skip if no API key configured).
  const spamResult = await checkAkismet({
    blog: c.env.PUBLIC_SITE_URL || 'https://localhost',
    userIp: ip,
    userAgent: c.req.header('user-agent') ?? '',
    commentAuthor: data.customerName,
    commentAuthorEmail: data.customerEmail,
    commentContent: `Inquiry from ${data.customerName} (${data.customerEmail}): ${data.message}`,
    commentType: 'contact',
  }, c.env, c.env.DB);

  const initialStatus = spamResult === 'spam' ? 'spam' : 'new';

  const userId = null;

  // Insert the parent row first so D1 assigns the AUTOINCREMENT id; we then
  // use that id to attach items and attachments. Batching all inserts together
  // is appealing but doesn't work here — items.inquiry_id needs the id that
  // only exists *after* the parent insert has run.
  const parentResult = await c.env.DB
    .prepare(
      `INSERT INTO inquiries (customer_email, customer_name, message, status, user_id, referrer_slug, referrer_url, moq, target_price, delivery_deadline, destination_port, application_industry, oem_required, fob_required, cif_required, payment_terms)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      data.customerEmail,
      data.customerName,
      buildMessage(data),
      initialStatus,
      userId,
      data.referrerSlug ?? null,
      data.referrerUrl ?? null,
      data.moq ?? null,
      data.targetPrice ?? null,
      data.deliveryDeadline ?? null,
      data.destinationPort ?? null,
      data.applicationIndustry ?? null,
      data.oemRequired ? 1 : 0,
      data.fobRequired ? 1 : 0,
      data.cifRequired ? 1 : 0,
      data.paymentTerms ?? null,
    )
    .run();

  const lastRowId = parentResult.meta?.last_row_id;
  if (!parentResult.success || typeof lastRowId !== 'number' || lastRowId <= 0) {
    return c.json({ error: 'insert failed' }, 500);
  }
  const inquiryId = lastRowId;

  // Best-effort atomicity: if any child insert fails, delete the parent so
  // the table never holds an inquiry with no items / no attachments. D1 has
  // no cross-statement transaction; this is the cheapest compensating action.
  if (data.items.length > 0) {
    const itemStmts = data.items.map((it) =>
      c.env.DB
        .prepare(
          `INSERT INTO inquiry_items (inquiry_id, product_slug, product_name, quantity)
           VALUES (?, ?, ?, ?)`,
        )
        .bind(inquiryId, it.productSlug, it.productName, it.quantity),
    );
    const itemResults = await c.env.DB.batch(itemStmts);
    if (itemResults.some((r) => !r.success)) {
      await c.env.DB.prepare('DELETE FROM inquiries WHERE id = ?').bind(inquiryId).run();
      return c.json({ error: 'insert failed' }, 500);
    }
  }

  // Audit. Records the IP and item count without leaking the message body.
  writeAuditAsync(c.env.DB, {
    adminEmail: 'public',
    action: 'inquiry.create',
    targetType: 'inquiry',
    detail: { inquiryId, itemCount: data.items.length, email: data.customerEmail },
    ip,
  }, c.executionCtx);

  // Email + webhook side-effects.
  await Promise.allSettled([
    c.env.EMAIL_QUEUE.send({
      type: 'inquiry-confirm',
      inquiryId,
      customerEmail: data.customerEmail,
      customerName: data.customerName,
    }),
    c.env.NOTIFY_QUEUE.send({
      event: 'inquiry.created',
      inquiryId,
      customerEmail: data.customerEmail,
      customerName: data.customerName,
    }),
  ]);

  // Link pre-uploaded attachments to the inquiry.
  if (data.attachments && data.attachments.length > 0) {
    const attachStmts = data.attachments.map((att) =>
      c.env.DB
        .prepare(
          `INSERT INTO inquiry_attachments (inquiry_id, r2_key, filename, size, mime)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .bind(inquiryId, att.r2Key, att.filename, att.size, att.mime),
    );
    await c.env.DB.batch(attachStmts);
  }

  return c.json({ ok: true, id: inquiryId });
});

/**
 * Combine free-text message + item table into a single message column. The
 * inquiry_items rows hold the structured form; the inquiries.message is what
 * the admin reads. Keep the original prose at the top so the buyer's intent
 * stays prominent.
 */
function buildMessage(data: ReturnType<typeof inquirySubmitSchema.parse>): string {
  const lines: string[] = [data.message.trim(), ''];
  if (data.company) lines.push(`Company: ${data.company}`);
  if (data.country) lines.push(`Country: ${data.country}`);
  if (data.moq) lines.push(`MOQ: ${data.moq}`);
  if (data.targetPrice) lines.push(`Target Price: ${data.targetPrice}`);
  if (data.deliveryDeadline) lines.push(`Delivery Deadline: ${data.deliveryDeadline}`);
  if (data.destinationPort) lines.push(`Destination Port: ${data.destinationPort}`);
  if (data.applicationIndustry) lines.push(`Application Industry: ${data.applicationIndustry}`);
  if (data.oemRequired) lines.push('OEM Required: Yes');
  if (data.fobRequired) lines.push('FOB Quote Required: Yes');
  if (data.cifRequired) lines.push('CIF Quote Required: Yes');
  if (data.paymentTerms) lines.push(`Payment Terms: ${data.paymentTerms}`);
  return lines.filter(Boolean).join('\n');
}

// =============================================================================
// Admin sub-router — mounted on adminApp at /inquiries.
// Auth + admin role check are inherited from the parent.
// =============================================================================

type Variables = {
  admin: { id: string; email: string; name: string };
  ip: string;
};

export const adminInquiry = new Hono<{ Bindings: Env; Variables: Variables }>();

/**
 * SLA + assignment columns added in migration 0009. Kept as a separate
 * interface so both the list and the detail queries share one source of
 * truth — adding a column means updating it once here instead of two
 * inline shapes drifting over time. All fields are nullable: legacy rows
 * that escaped the 0009 backfill, or rows in closed/spam status, can
 * legitimately have NULL here.
 */
interface InquirySlaColumns {
  assigned_to: string | null;
  responded_at: string | null;
  last_activity_at: string | null;
  sla_status: string | null;
  sla_due_at: string | null;
}

interface InquiryRow extends InquirySlaColumns {
  id: number;
  customer_email: string;
  customer_name: string;
  message: string;
  status: string;
  created_at: string;
  user_id: string | null;
  item_count: number; // joined
  product_names: string | null; // GROUP_CONCAT
}

adminInquiry.get('/', async (c) => {
  const status = c.req.query('status');
  const slaStatusQuery = c.req.query('slaStatus');
  const assignedTo = parseAssignedToQuery(c.req.query('assignedTo'));
  const search = c.req.query('q');
  const limit = Math.min(parseInt(c.req.query('limit') ?? '50', 10) || 50, 200);
  const offset = parseInt(c.req.query('offset') ?? '0', 10) || 0;

  const where: string[] = [];
  const args: unknown[] = [];
  if (status && (INQUIRY_STATUSES as readonly string[]).includes(status)) {
    where.push('i.status = ?');
    args.push(status);
  }
  // M5 SLA filter — silently ignored when the value is not a known
  // SlaStatus literal, matching the existing `status` filter's defensive
  // behaviour (admin tooling sometimes round-trips empty strings or
  // unknown future values). The guard also rules out array / null /
  // number shapes from misbehaving query libraries.
  if (isSlaStatus(slaStatusQuery)) {
    where.push('i.sla_status = ?');
    args.push(slaStatusQuery);
  }
  // M5 assignment filter — two paths, mutually exclusive at the parser
  // level: 'unassigned' uses `IS NULL` (no bind arg), any other plausible
  // id uses `= ?`. null result means "filter absent", matching ?status /
  // ?slaStatus's silent-ignore convention.
  if (assignedTo?.kind === 'unassigned') {
    where.push('i.assigned_to IS NULL');
  } else if (assignedTo?.kind === 'user') {
    where.push('i.assigned_to = ?');
    args.push(assignedTo.id);
  }
  if (search) {
    where.push('(i.customer_email LIKE ? OR i.customer_name LIKE ?)');
    args.push(`%${search}%`, `%${search}%`);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const sql = `
    SELECT i.id, i.customer_email, i.customer_name, i.message, i.status,
           i.created_at, i.user_id,
           i.assigned_to, i.responded_at, i.last_activity_at,
           i.sla_status, i.sla_due_at,
           COUNT(it.id) AS item_count,
           GROUP_CONCAT(it.product_name, ', ') AS product_names
    FROM inquiries i
    LEFT JOIN inquiry_items it ON it.inquiry_id = i.id
    ${whereSql}
    GROUP BY i.id
    ORDER BY i.created_at DESC
    LIMIT ? OFFSET ?`;
  args.push(limit, offset);

  const result = await c.env.DB.prepare(sql).bind(...args).all<InquiryRow>();
  return c.json({
    entries: (result.results ?? []).map((r) => ({
      id: r.id,
      customerEmail: r.customer_email,
      customerName: r.customer_name,
      status: r.status,
      createdAt: r.created_at,
      userId: r.user_id,
      itemCount: r.item_count,
      productNames: r.product_names ?? '',
      // M5 SLA badge fields. All null-tolerant for legacy/closed rows;
      // the UI renders a neutral "—" when sla_status is null rather than
      // a colored badge.
      assignedTo: r.assigned_to,
      respondedAt: r.responded_at,
      lastActivityAt: r.last_activity_at,
      slaStatus: r.sla_status,
      slaDueAt: r.sla_due_at,
    })),
    limit,
    offset,
  });
});

adminInquiry.get('/export.csv', async (c) => {
  const result = await c.env.DB
    .prepare(
      `SELECT i.id, i.customer_email, i.customer_name, i.status, i.created_at,
              GROUP_CONCAT(it.product_name || ' x' || it.quantity, '; ') AS items,
              i.message
       FROM inquiries i
       LEFT JOIN inquiry_items it ON it.inquiry_id = i.id
       GROUP BY i.id
       ORDER BY i.created_at DESC`,
    )
    .all<{
      id: number;
      customer_email: string;
      customer_name: string;
      status: string;
      created_at: string;
      items: string | null;
      message: string;
    }>();

  const rows = result.results ?? [];
  const header = ['id', 'email', 'name', 'status', 'created_at', 'items', 'message'];
  const csv = [
    header.join(','),
    ...rows.map((r) =>
      [
        r.id,
        csvCell(r.customer_email),
        csvCell(r.customer_name),
        r.status,
        r.created_at,
        csvCell(r.items ?? ''),
        csvCell(r.message),
      ].join(','),
    ),
  ].join('\n');

  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="inquiries-${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  });
});

adminInquiry.get('/kanban', async (c) => {
  const assignedTo = parseAssignedToQuery(c.req.query('assignedTo'));
  const slaStatusQuery = c.req.query('slaStatus');

  const where: string[] = [];
  const args: unknown[] = [];
  if (assignedTo?.kind === 'unassigned') {
    where.push('i.assigned_to IS NULL');
  } else if (assignedTo?.kind === 'user') {
    where.push('i.assigned_to = ?');
    args.push(assignedTo.id);
  }
  if (isSlaStatus(slaStatusQuery)) {
    where.push('i.sla_status = ?');
    args.push(slaStatusQuery);
  }
  const whereSql = where.length ? `AND ${where.join(' AND ')}` : '';

  const selectFields = `
    i.id, i.customer_email, i.customer_name, i.status, i.created_at,
    i.assigned_to, i.responded_at, i.last_activity_at,
    i.sla_status, i.sla_due_at,
    COUNT(it.id) AS item_count,
    GROUP_CONCAT(it.product_name, ', ') AS product_names`;

  const activeSql = `
    SELECT ${selectFields}
    FROM inquiries i
    LEFT JOIN inquiry_items it ON it.inquiry_id = i.id
    WHERE i.status IN ('new','processing','quoted') ${whereSql}
    GROUP BY i.id
    ORDER BY i.created_at DESC`;

  const closedSql = `
    SELECT ${selectFields}
    FROM inquiries i
    LEFT JOIN inquiry_items it ON it.inquiry_id = i.id
    WHERE i.status = 'closed'
      AND i.created_at >= datetime('now', '-30 days')
      ${whereSql}
    GROUP BY i.id
    ORDER BY i.created_at DESC
    LIMIT 20`;

  const [activeResult, closedResult] = await Promise.all([
    c.env.DB.prepare(activeSql).bind(...args).all<InquiryRow>(),
    c.env.DB.prepare(closedSql).bind(...args).all<InquiryRow>(),
  ]);

  const mapEntry = (r: InquiryRow) => ({
    id: r.id,
    customerEmail: r.customer_email,
    customerName: r.customer_name,
    status: r.status,
    createdAt: r.created_at,
    itemCount: r.item_count,
    productNames: r.product_names ?? '',
    assignedTo: r.assigned_to,
    respondedAt: r.responded_at,
    lastActivityAt: r.last_activity_at,
    slaStatus: r.sla_status,
    slaDueAt: r.sla_due_at,
  });

  const activeRows = activeResult.results ?? [];
  const closedRows = closedResult.results ?? [];

  const columns = {
    new:        [] as ReturnType<typeof mapEntry>[],
    processing: [] as ReturnType<typeof mapEntry>[],
    quoted:     [] as ReturnType<typeof mapEntry>[],
    closed:     [] as ReturnType<typeof mapEntry>[],
  };

  for (const r of activeRows) {
    const key = r.status as keyof typeof columns;
    if (key in columns) columns[key].push(mapEntry(r));
  }
  for (const r of closedRows) {
    columns.closed.push(mapEntry(r));
  }

  const allRows = [...activeRows, ...closedRows];
  const breachCount = allRows.filter((r) => r.sla_status === 'red').length;

  return c.json({
    columns: {
      new:        { entries: columns.new,        total: columns.new.length },
      processing: { entries: columns.processing, total: columns.processing.length },
      quoted:     { entries: columns.quoted,     total: columns.quoted.length },
      closed:     { entries: columns.closed,     total: columns.closed.length },
    },
    meta: {
      counts: {
        new:        columns.new.length,
        processing: columns.processing.length,
        quoted:     columns.quoted.length,
        closed:     columns.closed.length,
      },
      breachCount,
    },
  });
});

adminInquiry.get('/:id', async (c) => {
  const id = parseInt(c.req.param('id'), 10);
  if (!Number.isFinite(id)) return c.json({ error: 'invalid id' }, 400);

  const inquiry = await c.env.DB
    .prepare(
      `SELECT id, customer_email, customer_name, message, status, created_at, user_id,
              assigned_to, responded_at, last_activity_at, sla_status, sla_due_at
       FROM inquiries WHERE id = ?`,
    )
    .bind(id)
    .first<{
      id: number;
      customer_email: string;
      customer_name: string;
      message: string;
      status: string;
      created_at: string;
      user_id: string | null;
    } & InquirySlaColumns>();
  if (!inquiry) return c.json({ error: 'not found' }, 404);

  const items = await c.env.DB
    .prepare(
      `SELECT id, product_slug, product_name, quantity
       FROM inquiry_items WHERE inquiry_id = ? ORDER BY id`,
    )
    .bind(id)
    .all<{ id: number; product_slug: string | null; product_name: string | null; quantity: number }>();

  return c.json({
    inquiry: {
      id: inquiry.id,
      customerEmail: inquiry.customer_email,
      customerName: inquiry.customer_name,
      message: inquiry.message,
      status: inquiry.status,
      createdAt: inquiry.created_at,
      userId: inquiry.user_id,
      // Same SLA fields as the list endpoint, so the detail page can render
      // the badge without a second list lookup.
      assignedTo: inquiry.assigned_to,
      respondedAt: inquiry.responded_at,
      lastActivityAt: inquiry.last_activity_at,
      slaStatus: inquiry.sla_status,
      slaDueAt: inquiry.sla_due_at,
    },
    items: (items.results ?? []).map((r) => ({
      id: r.id,
      productSlug: r.product_slug,
      productName: r.product_name,
      quantity: r.quantity,
    })),
  });
});

adminInquiry.patch('/:id/status', async (c) => {
  const id = parseInt(c.req.param('id'), 10);
  if (!Number.isFinite(id)) return c.json({ error: 'invalid id' }, 400);
  const admin = c.get('admin');

  const body = await c.req.json().catch(() => ({}));
  const parsed = inquiryStatusUpdateSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'validation', issues: parsed.error.issues }, 422);

  const result = await markStatusTransitioned(c.env.DB, id, parsed.data.status as InquiryStatus);
  if (!result.found) return c.json({ error: 'not found' }, 404);

  writeAuditAsync(c.env.DB, {
    adminEmail: admin.email,
    action: 'inquiry.update',
    targetType: 'inquiry',
    detail: { inquiryId: id, newStatus: parsed.data.status },
    ip: c.get('ip'),
  }, c.executionCtx);

  return c.json({ ok: true, status: parsed.data.status, sla: result.sla });
});

// M5 SPEC §3.1: manual assignment endpoint.
// Body: { assignedTo: string | null, reason?: string }  — null unassigns.
// Writes inquiries.assigned_to/assigned_at and, on assign, an
// inquiry_assignments history row. admin_audit_log captures both branches
// for global tamper-evident tracking.
adminInquiry.patch('/:id/assign', async (c) => {
  const id = parseInt(c.req.param('id'), 10);
  if (!Number.isFinite(id)) return c.json({ error: 'invalid id' }, 400);
  const admin = c.get('admin');

  const body = await c.req.json().catch(() => ({}));
  const parsed = inquiryAssignSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'validation', issues: parsed.error.issues }, 422);

  const reason = parsed.data.reason ?? 'manual';
  const result = await assignInquiry(c.env.DB, id, parsed.data.assignedTo, {
    assignedBy: admin.id,
    reason,
  });
  if (!result.found) return c.json({ error: 'not found' }, 404);

  writeAuditAsync(c.env.DB, {
    adminEmail: admin.email,
    action: 'inquiry.assign',
    targetType: 'inquiry',
    detail: { inquiryId: id, assignedTo: parsed.data.assignedTo, reason },
    ip: c.get('ip'),
  }, c.executionCtx);

  return c.json({
    ok: true,
    assignedTo: result.assignedTo,
    assignedAt: result.assignedAt,
  });
});

adminInquiry.post('/:id/auto-assign', async (c) => {
  const id = parseInt(c.req.param('id'), 10);
  if (!Number.isFinite(id)) return c.json({ error: 'invalid id' }, 400);

  const row = await c.env.DB
    .prepare('SELECT * FROM inquiries WHERE id = ?')
    .bind(id)
    .first<Record<string, unknown>>();
  if (!row) return c.json({ error: 'not found' }, 404);

  const result = await pickAssignee(c.env.DB, c.env.KV, row);
  if (!result) return c.json({ error: 'no matching rule' }, 422);

  const assignResult = await assignInquiry(c.env.DB, id, result.assignedTo, {
    reason: `auto:${result.ruleName}`,
  });
  if (!assignResult.found) return c.json({ error: 'not found' }, 404);

  writeAuditAsync(c.env.DB, {
    adminEmail: c.get('admin').email,
    action: 'inquiry.auto_assign',
    targetType: 'inquiry',
    detail: { inquiryId: id, assignedTo: result.assignedTo, ruleName: result.ruleName },
    ip: c.get('ip'),
  }, c.executionCtx);

  return c.json({
    ok: true,
    assignedTo: result.assignedTo,
    ruleName: result.ruleName,
  });
});

adminInquiry.get('/:id/notes', async (c) => {
  const id = parseInt(c.req.param('id'), 10);
  if (!Number.isFinite(id)) return c.json({ error: 'invalid id' }, 400);

  const rows = await c.env.DB
    .prepare(
      `SELECT id, admin_email, content, visibility, created_at
       FROM inquiry_notes WHERE inquiry_id = ? ORDER BY created_at ASC`,
    )
    .bind(id)
    .all<{
      id: number;
      admin_email: string;
      content: string;
      visibility: string;
      created_at: string;
    }>();

  return c.json({
    notes: (rows.results ?? []).map((r) => ({
      id: r.id,
      adminEmail: r.admin_email,
      content: r.content,
      visibility: r.visibility,
      createdAt: r.created_at,
    })),
  });
});

adminInquiry.post('/:id/notes', async (c) => {
  const id = parseInt(c.req.param('id'), 10);
  if (!Number.isFinite(id)) return c.json({ error: 'invalid id' }, 400);
  const admin = c.get('admin');

  const body = await c.req.json().catch(() => ({}));
  const content = typeof body.content === 'string' ? body.content.trim() : '';
  if (!content) return c.json({ error: 'content required' }, 400);

  const visibility = body.visibility === 'customer' ? 'customer' : 'internal';

  const result = await c.env.DB
    .prepare(
      `INSERT INTO inquiry_notes (inquiry_id, admin_email, content, visibility)
       VALUES (?, ?, ?, ?)`,
    )
    .bind(id, admin.email, content, visibility)
    .run();

  writeAuditAsync(c.env.DB, {
    adminEmail: admin.email,
    action: 'inquiry.note',
    targetType: 'inquiry',
    detail: { inquiryId: id, visibility },
    ip: c.get('ip'),
  }, c.executionCtx);

  if (visibility === 'customer') {
    const inquiry = await c.env.DB
      .prepare('SELECT customer_email, customer_name FROM inquiries WHERE id = ?')
      .bind(id)
      .first<{ customer_email: string; customer_name: string }>();

    if (inquiry?.customer_email) {
      c.executionCtx.waitUntil(
        c.env.EMAIL_QUEUE.send({
          type: 'quote-ready',
          inquiryId: id,
          customerEmail: inquiry.customer_email,
          customerName: inquiry.customer_name,
          noteContent: content,
        }),
      );
    }

    // SPEC §1.4: customer-visible note counts as an admin response — set
    // responded_at on first occurrence + advance last_activity_at, then
    // refresh the SLA cache so the admin list reflects the new badge
    // immediately. Synchronous because the SLA badge is part of the
    // response payload (mirrors PATCH /:id/status). Internal notes do NOT
    // count as a response and skip this entirely.
    const slaResult = await markAdminResponse(c.env.DB, id);
    return c.json({ ok: true, sla: slaResult.sla });
  }

  return c.json({ ok: true });
});

// ---------------------------------------------------------------------------
// F2: Inquiry messages (customer ↔ admin dialogue)
// ---------------------------------------------------------------------------

adminInquiry.get('/:id/messages', async (c) => {
  const id = parseInt(c.req.param('id'), 10);
  if (!Number.isFinite(id)) return c.json({ error: 'invalid id' }, 400);

  const rows = await c.env.DB
    .prepare(
      `SELECT id, sender_type, sender_id, content, created_at
       FROM inquiry_messages WHERE inquiry_id = ? ORDER BY created_at ASC`,
    )
    .bind(id)
    .all<{ id: number; sender_type: string; sender_id: string | null; content: string; created_at: string }>();

  return c.json({
    messages: (rows.results ?? []).map((r) => ({
      id: r.id,
      senderType: r.sender_type,
      senderId: r.sender_id,
      content: r.content,
      createdAt: r.created_at,
    })),
  });
});

adminInquiry.post('/:id/messages', async (c) => {
  const id = parseInt(c.req.param('id'), 10);
  if (!Number.isFinite(id)) return c.json({ error: 'invalid id' }, 400);
  const admin = c.get('admin');

  const body = await c.req.json().catch(() => ({}));
  const content = typeof body.content === 'string' ? body.content.trim() : '';
  if (!content) return c.json({ error: 'content required' }, 400);

  await c.env.DB
    .prepare(
      `INSERT INTO inquiry_messages (inquiry_id, sender_type, sender_id, content)
       VALUES (?, 'admin', ?, ?)`,
    )
    .bind(id, admin.id, content)
    .run();

  writeAuditAsync(c.env.DB, {
    adminEmail: admin.email,
    action: 'inquiry.message',
    targetType: 'inquiry',
    detail: { inquiryId: id },
    ip: c.get('ip'),
  }, c.executionCtx);

  // SPEC §1.4: every admin message counts as a response — first occurrence
  // sets responded_at, every occurrence advances last_activity_at and
  // refreshes the SLA cache. No "spam" carve-out applies here (the helper
  // is intentionally narrower than markStatusTransitioned).
  const slaResult = await markAdminResponse(c.env.DB, id);
  return c.json({ ok: true, sla: slaResult.sla });
});

// ---------------------------------------------------------------------------
// F2: Quote attachments (admin uploads PDF quotes)
// ---------------------------------------------------------------------------

adminInquiry.get('/:id/quotes', async (c) => {
  const id = parseInt(c.req.param('id'), 10);
  if (!Number.isFinite(id)) return c.json({ error: 'invalid id' }, 400);

  const rows = await c.env.DB
    .prepare(
      `SELECT id, filename, r2_key, size, mime, uploaded_by, created_at
       FROM inquiry_quotes WHERE inquiry_id = ? ORDER BY created_at DESC`,
    )
    .bind(id)
    .all<{ id: number; filename: string; r2_key: string; size: number; mime: string; uploaded_by: string | null; created_at: string }>();

  return c.json({
    quotes: (rows.results ?? []).map((r) => ({
      id: r.id,
      filename: r.filename,
      r2Key: r.r2_key,
      size: r.size,
      mime: r.mime,
      uploadedBy: r.uploaded_by,
      createdAt: r.created_at,
    })),
  });
});

adminInquiry.post('/:id/quotes', async (c) => {
  const id = parseInt(c.req.param('id'), 10);
  if (!Number.isFinite(id)) return c.json({ error: 'invalid id' }, 400);
  const admin = c.get('admin');

  const formData = await c.req.formData().catch(() => null);
  if (!formData) return c.json({ error: 'invalid form data' }, 400);

  const file = formData.get('file') as File | null;
  if (!file) return c.json({ error: 'file required' }, 400);

  const allowedMimes = ['application/pdf', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
  if (!allowedMimes.includes(file.type)) {
    return c.json({ error: 'Only PDF, XLSX, DOCX files are allowed' }, 400);
  }
  if (file.size > 20 * 1024 * 1024) {
    return c.json({ error: 'File too large (max 20MB)' }, 400);
  }

  const r2Key = `quotes/${id}/${Date.now()}-${file.name}`;
  await c.env.R2.put(r2Key, file.stream(), {
    httpMetadata: { contentType: file.type },
  });

  await c.env.DB
    .prepare(
      `INSERT INTO inquiry_quotes (inquiry_id, filename, r2_key, size, mime, uploaded_by)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .bind(id, file.name, r2Key, file.size, file.type, admin.email)
    .run();

  writeAuditAsync(c.env.DB, {
    adminEmail: admin.email,
    action: 'inquiry.quote',
    targetType: 'inquiry',
    detail: { inquiryId: id, filename: file.name },
    ip: c.get('ip'),
  }, c.executionCtx);

  return c.json({ ok: true, r2Key, filename: file.name });
});

adminInquiry.get('/report/attribution', async (c) => {
  const rows = await c.env.DB
    .prepare(
      `SELECT
         COALESCE(i.referrer_slug, 'direct') AS source,
         COUNT(*) AS inquiry_count,
         COUNT(CASE WHEN i.status = 'quoted' THEN 1 END) AS quoted_count,
         COUNT(CASE WHEN i.status = 'closed' THEN 1 END) AS closed_count
       FROM inquiries i
       WHERE i.created_at >= datetime('now', '-90 days')
       GROUP BY i.referrer_slug
       ORDER BY inquiry_count DESC
       LIMIT 50`,
    )
    .all<{
      source: string;
      inquiry_count: number;
      quoted_count: number;
      closed_count: number;
    }>();

  const total = (rows.results ?? []).reduce((s, r) => s + r.inquiry_count, 0);

  return c.json({
    entries: (rows.results ?? []).map((r) => ({
      source: r.source,
      inquiryCount: r.inquiry_count,
      quotedCount: r.quoted_count,
      closedCount: r.closed_count,
      conversionRate: r.inquiry_count > 0 ? ((r.quoted_count + r.closed_count) / r.inquiry_count * 100).toFixed(1) : '0',
    })),
    total,
    period: '90 days',
  });
});

function csvCell(s: string): string {
  if (s == null) return '';
  if (s.includes('"') || s.includes(',') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}
