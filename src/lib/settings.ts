import { z } from 'zod';
import { sanitizeHtml } from './sanitize';

/**
 * Site-wide settings (company name, contacts, social links, …).
 *
 * Storage strategy
 * ─────────────────
 *   D1 site_settings   key/value rows, source of truth, auditable.
 *   KV  site_config    single aggregate JSON blob, hot-path read for SSR
 *                      routes that need fresh values without a D1 round-trip.
 *   content-export.json  build-time snapshot for SSG pages (Header / Footer
 *                      / PublicLayout title) so static pages stay zero-RPC.
 *
 * Why three places? Because each consumer has different latency / freshness
 * needs. Admin updates write D1 + bust KV; SSG only refreshes when the admin
 * hits "publish & redeploy" (intentional — static-as-a-feature).
 *
 * The KV-write quota (1k/day on free tier) is why we aggregate into one key
 * instead of per-field keys: every save = 1 write regardless of how many
 * fields changed.
 */

export const KV_AGGREGATE_KEY = 'site_config';

/** Default values used when D1 is empty (fresh install, fallback render). */
export const DEFAULT_SETTINGS = {
  siteName: 'CompanyName',
  tagline: 'Professional B2B Manufacturing Solutions',
  contactEmail: 'info@example.com',
  contactPhone: '',
  logoUrl: '',
  copyrightText: '',
  aboutContent: '',
  homeHeroTitle: '',
  homeHeroSubtext: '',
  socialLinks: { linkedin: '', youtube: '', twitter: '' },
  publicDomain: '',
  adminDomain: '',
  whatsappNumber: '',
  yearsInBusiness: '',
  countriesServed: '',
  annualCapacity: '',
  factorySize: '',
  engineerCount: '',
  clientLogos: [] as string[],
} satisfies SiteSettings;

const socialLinksSchema = z.object({
  linkedin: z.string().url().or(z.literal('')).default(''),
  youtube: z.string().url().or(z.literal('')).default(''),
  twitter: z.string().url().or(z.literal('')).default(''),
});

export const settingsSchema = z.object({
  siteName: z.string().min(1).max(80),
  tagline: z.string().max(200).default(''),
  contactEmail: z.string().email().max(200).or(z.literal('')).default(''),
  contactPhone: z.string().max(40).default(''),
  logoUrl: z.string().url().or(z.literal('')).default(''),
  copyrightText: z.string().max(200).default(''),
  aboutContent: z.string().max(50000).default('').transform((v) => sanitizeHtml(v)),
  homeHeroTitle: z.string().max(120).default(''),
  homeHeroSubtext: z.string().max(500).default(''),
  socialLinks: socialLinksSchema.default({
    linkedin: '',
    youtube: '',
    twitter: '',
  }),
  publicDomain: z.string().max(120).default(''),
  adminDomain: z.string().max(120).default(''),
  whatsappNumber: z.string().max(30).default(''),
  yearsInBusiness: z.string().max(20).default(''),
  countriesServed: z.string().max(20).default(''),
  annualCapacity: z.string().max(40).default(''),
  factorySize: z.string().max(40).default(''),
  engineerCount: z.string().max(20).default(''),
  clientLogos: z.array(z.string()).default([]),
});

export type SiteSettings = z.infer<typeof settingsSchema>;

/** Read settings from D1, falling back to defaults for missing keys. */
export async function readSettingsFromDb(db: D1Database): Promise<SiteSettings> {
  const result = await db
    .prepare('SELECT key, value FROM site_settings')
    .all<{ key: string; value: string | null }>();
  const raw: Record<string, unknown> = {};
  for (const r of result.results ?? []) {
    if (r.value === null) continue;
    raw[r.key] = decode(r.key, r.value);
  }
  // Merge defaults so the consumer never has to deal with missing fields.
  const merged = { ...DEFAULT_SETTINGS, ...raw } as Record<string, unknown>;
  // socialLinks is the only nested struct — merge per-platform too.
  if (typeof merged.socialLinks === 'object' && merged.socialLinks !== null) {
    merged.socialLinks = { ...DEFAULT_SETTINGS.socialLinks, ...(merged.socialLinks as object) };
  } else {
    merged.socialLinks = DEFAULT_SETTINGS.socialLinks;
  }
  return settingsSchema.parse(merged);
}

/** Persist settings: rewrite all keys in D1 (transactional batch) + push the
 *  aggregate to KV. KV may be undefined in test rigs that pass a partial env.  */
export async function writeSettings(
  db: D1Database,
  kv: KVNamespace | undefined,
  settings: SiteSettings,
): Promise<void> {
  const flat = flatten(settings);
  // D1 batch — REPLACE handles upsert against the PRIMARY KEY (`key`).
  const stmts = Object.entries(flat).map(([k, v]) =>
    db.prepare(
      'REPLACE INTO site_settings (key, value, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)',
    ).bind(k, v),
  );
  await db.batch(stmts);

  if (kv) {
    // One write per save, regardless of how many fields changed.
    await kv.put(KV_AGGREGATE_KEY, JSON.stringify(settings));
  }
}

/** Try KV first (warm path), fall back to D1, fall back to defaults. Use
 *  this from SSR routes; SSG should pull from content-export.json instead. */
export async function readSettings(
  db: D1Database,
  kv: KVNamespace | undefined,
): Promise<SiteSettings> {
  if (kv) {
    const cached = await kv.get(KV_AGGREGATE_KEY, 'json');
    if (cached) {
      const parsed = settingsSchema.safeParse(cached);
      if (parsed.success) return parsed.data;
      // KV corrupt — fall through to D1 + log so the next save fixes it.
      console.warn('[settings] KV value failed schema, falling back to D1');
    }
  }
  return readSettingsFromDb(db);
}

// ─── helpers ────────────────────────────────────────────────────────────────

/** Flatten the typed object into the (key,value) shape D1 expects. Nested
 *  socialLinks is JSON-encoded as a single column so we don't need to alter
 *  the table for new platforms. */
function flatten(s: SiteSettings): Record<string, string> {
  return {
    siteName: s.siteName,
    tagline: s.tagline,
    contactEmail: s.contactEmail,
    contactPhone: s.contactPhone,
    logoUrl: s.logoUrl,
    copyrightText: s.copyrightText,
    aboutContent: s.aboutContent,
    homeHeroTitle: s.homeHeroTitle,
    homeHeroSubtext: s.homeHeroSubtext,
    socialLinks: JSON.stringify(s.socialLinks),
    publicDomain: s.publicDomain,
    adminDomain: s.adminDomain,
    whatsappNumber: s.whatsappNumber,
    yearsInBusiness: s.yearsInBusiness,
    countriesServed: s.countriesServed,
    annualCapacity: s.annualCapacity,
    factorySize: s.factorySize,
    engineerCount: s.engineerCount,
    clientLogos: JSON.stringify(s.clientLogos),
  };
}

function decode(key: string, raw: string): unknown {
  if (key === 'socialLinks' || key === 'clientLogos') {
    try {
      return JSON.parse(raw);
    } catch {
      return key === 'socialLinks' ? DEFAULT_SETTINGS.socialLinks : [];
    }
  }
  return raw;
}
