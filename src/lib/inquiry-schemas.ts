import { z } from 'zod';

/**
 * Schemas for the inquiry flow.
 *
 * Public submission lives at POST /api/inquiry — open to the world but
 * protected by a honeypot, IP rate limit (KV), and (when configured)
 * Turnstile + Akismet. Admin operations live under /api/admin/inquiries
 * with the standard admin gate.
 */

export const INQUIRY_STATUSES = ['new', 'processing', 'quoted', 'closed', 'spam'] as const;
export type InquiryStatus = (typeof INQUIRY_STATUSES)[number];

const itemSchema = z.object({
  /** Slug of a cms_products row. */
  productSlug: z.string().min(1).max(120),
  /** Denormalised at submit time so admin sees the title even if the product is later renamed. */
  productName: z.string().min(1).max(200),
  quantity: z.number().int().min(1).max(99999).default(1),
});

export const inquirySubmitSchema = z.object({
  customerName: z.string().min(1).max(120),
  customerEmail: z.string().email().max(200),
  /** B2B context — almost always present in real inquiries; not required. */
  company: z.string().max(200).optional().nullable(),
  country: z.string().length(2).optional().nullable(),
  message: z.string().min(1).max(4000),
  items: z.array(itemSchema).min(1).max(20),
  /** Product slug that referred this inquiry (for conversion funnel tracking). */
  referrerSlug: z.string().max(200).optional().nullable(),
  /** Full URL of the page where the inquiry was submitted. */
  referrerUrl: z.string().max(500).optional().nullable(),
  /** Structured procurement fields (M1 expansion). */
  moq: z.string().max(200).optional().nullable(),
  targetPrice: z.string().max(200).optional().nullable(),
  deliveryDeadline: z.string().max(200).optional().nullable(),
  destinationPort: z.string().max(200).optional().nullable(),
  applicationIndustry: z.string().max(200).optional().nullable(),
  oemRequired: z.boolean().optional().nullable(),
  fobRequired: z.boolean().optional().nullable(),
  cifRequired: z.boolean().optional().nullable(),
  paymentTerms: z.string().max(200).optional().nullable(),
  /**
   * Honeypot: real browsers leave this empty; bots fill it. We deliberately
   * accept any string (with a length cap to bound payload size) so the runtime
   * handler can return a silent 200 instead of letting bots learn from a 422
   * that the field exists.
   */
  hp: z.string().max(200).optional(),
  hpPhone: z.string().max(200).optional(),
  hpWebsite: z.string().max(200).optional(),
  /** Reserved for Turnstile token when wired in. */
  turnstileToken: z.string().optional(),
  /** R2 keys of pre-uploaded attachments. */
  attachments: z.array(z.object({
    r2Key: z.string().min(1),
    filename: z.string().min(1).max(200),
    size: z.number().int().min(1).max(10 * 1024 * 1024),
    mime: z.string().min(1).max(100),
  })).max(5).optional(),
});

export type InquirySubmitInput = z.infer<typeof inquirySubmitSchema>;

export const inquiryStatusUpdateSchema = z.object({
  status: z.enum(INQUIRY_STATUSES),
});

/**
 * Body for `PATCH /api/admin/inquiries/:id/assign` (SPEC §3.1).
 *
 * `assignedTo` accepts `null` to unassign — the route handler maps null
 * to `UPDATE inquiries SET assigned_to = NULL`. We deliberately do NOT
 * verify the user-id against a `user` table here: the SQL bind is
 * parameterised (zero injection surface) and an unknown id surfaces as
 * "list view shows zero rows for that id", which is a cheap UX problem
 * to spot. Mirrors the read-side `parseAssignedToQuery` decision.
 *
 * `reason` is the optional free-text label that lands in
 * `inquiry_assignments.reason` — typical values are 'manual' (default
 * when the route receives no `reason`), or, in the future, a rule name
 * emitted by the auto-assign pipeline.
 */
export const inquiryAssignSchema = z.object({
  assignedTo: z.string().min(1).max(200).nullable(),
  reason: z.string().max(500).optional(),
});
