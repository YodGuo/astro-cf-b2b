/**
 * Build-time loader for content-export.json. Used by SSG pages to enumerate
 * slugs and read pre-rendered HTML produced by the CMS.
 *
 * If the file is missing (fresh checkout, forgot to run `npm run export-content`),
 * we fall back to empty arrays. The build still succeeds — pages just have
 * no content. The dev sees this in the build summary ("0 products generated").
 *
 * This module is dev/build-time only; node:fs is unavailable in workerd. All
 * pages that import it must be prerendered (which is the default for Astro
 * pages — no `prerender = false` needed).
 */

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DEFAULT_SETTINGS, type SiteSettings } from './settings';

export interface PublicProduct {
  slug: string;
  title: string;
  description: string | null;
  image: string | null;
  featured: boolean;
  publishedAt: string | null;
  tags: string[];
  bodyHtml: string;
  specs: { label: string; value: string }[];
  galleryImages: string[];
  documents: { type: string; name: string; url: string; size: string }[];
}

export interface PublicNews {
  slug: string;
  title: string;
  excerpt: string | null;
  author: string;
  publishedAt: string;
  tags: string[];
  bodyHtml: string;
}

export interface PublicFaq {
  slug: string;
  question: string;
  category: string;
  displayOrder: number;
  bodyHtml: string;
}

export interface PublicCertification {
  slug: string;
  title: string;
  image: string | null;
  description: string | null;
  displayOrder: number;
}

export interface PublicCase {
  slug: string;
  title: string;
  excerpt: string | null;
  image: string | null;
  industry: string | null;
  tags: string[];
  bodyHtml: string;
}

export interface ContentExport {
  exportedAt: string;
  mode: 'local' | 'remote' | 'fallback';
  products: PublicProduct[];
  news: PublicNews[];
  faq: PublicFaq[];
  certifications: PublicCertification[];
  cases: PublicCase[];
  /** Partial settings — missing keys fall back to DEFAULT_SETTINGS at read. */
  settings: Partial<SiteSettings>;
}

const EMPTY: ContentExport = {
  exportedAt: '',
  mode: 'fallback',
  products: [],
  news: [],
  faq: [],
  certifications: [],
  cases: [],
  settings: {},
};

let cached: ContentExport | null = null;

export function loadContent(): ContentExport {
  if (cached) return cached;
  // Anchor at process.cwd() (the project root during `astro build` / dev) so
  // we don't get tripped up by Vite bundling moving this module around.
  const path = resolve(process.cwd(), 'src', 'data', 'content-export.json');
  if (!existsSync(path)) {
    console.warn('[content] src/data/content-export.json missing — using empty fallback. Run `npm run export-content` to populate.');
    cached = EMPTY;
    return cached;
  }
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf-8')) as ContentExport;
    cached = {
      ...EMPTY,
      ...parsed,
      settings: { ...EMPTY.settings, ...parsed.settings },
    };
  } catch (err) {
    console.error('[content] failed to parse content-export.json:', err);
    cached = EMPTY;
  }
  return cached;
}

export function getProducts(): PublicProduct[] {
  return loadContent().products;
}
export function getNews(): PublicNews[] {
  return loadContent().news;
}
export function getFaqs(): PublicFaq[] {
  return loadContent().faq;
}

export function getCertifications(): PublicCertification[] {
  return loadContent().certifications;
}

export function getCases(): PublicCase[] {
  return loadContent().cases;
}

export function getProduct(slug: string): PublicProduct | undefined {
  return getProducts().find((p) => p.slug === slug);
}

export function getRelatedProducts(slug: string, limit = 4): PublicProduct[] {
  const all = getProducts();
  const current = all.find((p) => p.slug === slug);
  if (!current || current.tags.length === 0) {
    return all
      .filter((p) => p.slug !== slug)
      .sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0))
      .slice(0, limit);
  }

  const currentTags = new Set(current.tags);
  const scored = all
    .filter((p) => p.slug !== slug)
    .map((p) => {
      const overlap = p.tags.filter((t) => currentTags.has(t)).length;
      return { product: p, score: overlap };
    })
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return (b.product.featured ? 1 : 0) - (a.product.featured ? 1 : 0);
    });

  return scored.slice(0, limit).map((s) => s.product);
}
export function getNewsItem(slug: string): PublicNews | undefined {
  return getNews().find((n) => n.slug === slug);
}

/**
 * Build-time settings reader. Merges the exported partial with the static
 * defaults so callers always get a fully-populated object — covers fresh
 * checkouts (missing JSON) and partial admin configs (only siteName set).
 *
 * socialLinks is the only nested struct, merged per-platform so a save that
 * only set `linkedin` doesn't drop the other keys' defaults.
 */
export function getSettings(): SiteSettings {
  const partial = loadContent().settings ?? {};
  return {
    ...DEFAULT_SETTINGS,
    ...partial,
    socialLinks: {
      ...DEFAULT_SETTINGS.socialLinks,
      ...(partial.socialLinks ?? {}),
    },
  };
}
