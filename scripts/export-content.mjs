#!/usr/bin/env node
/**
 * Export published CMS rows from D1 into a static JSON file that Astro reads
 * during `astro build`.
 *
 * Usage:
 *   node scripts/export-content.mjs --local      (default — local .wrangler state)
 *   node scripts/export-content.mjs --remote     (CI — needs CLOUDFLARE_API_TOKEN + ACCOUNT_ID)
 *
 * Output: src/data/content-export.json
 *
 * Why an export step instead of fetching D1 in Astro pages?
 *   1. Astro prerender runs in Node; D1 bindings only exist in workerd.
 *   2. Cloudflare D1's REST API works but adds CI complexity (rate limits,
 *      auth) where a one-shot dump is plenty.
 *   3. The JSON file is checked-in-able if you want, or generated fresh in CI.
 */

import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const OUT_PATH = resolve(ROOT, 'src/data/content-export.json');

const mode = process.argv.includes('--remote') ? '--remote' : '--local';

// Resolve wrangler from the local install rather than going through npx, which
// has Windows .cmd lookup issues that make execFileSync flaky.
const isWin = process.platform === 'win32';
const wranglerBin = resolve(
  ROOT,
  'node_modules',
  '.bin',
  isWin ? 'wrangler.cmd' : 'wrangler',
);

const SQL = {
  products: `SELECT slug, title, description, image, featured, published_at, tags, specs, body_html
             FROM cms_products WHERE status = 'published'
             ORDER BY featured DESC, published_at DESC, slug`,
  news: `SELECT slug, title, excerpt, author, published_at, tags, body_html
         FROM cms_news WHERE status = 'published'
         ORDER BY published_at DESC, slug`,
  faq: `SELECT slug, question, category, display_order, body_html
        FROM cms_faq WHERE status = 'published'
        ORDER BY category, display_order, slug`,
  // site_settings is a key/value table — pull every row and let the consumer
  // shape it. Empty table → empty array → SSG falls back to defaults.
  settings: `SELECT key, value FROM site_settings`,
  // translations — export all for SSG i18n
  translations: `SELECT locale, key, value FROM translations ORDER BY locale, key`,
};

// One temp dir for all SQL files; cleaned up at the end.
const TMP_DIR = mkdtempSync(resolve(tmpdir(), 'd1-export-'));

function runD1(label, sql) {
  // Write SQL to a temp file so we don't have to escape quotes through the
  // child process boundary (Windows shell handling is finicky).
  const sqlFile = resolve(TMP_DIR, `${label}.sql`);
  writeFileSync(sqlFile, sql + ';\n', 'utf-8');

  const args = ['d1', 'execute', 'DB', mode, '--json', `--file=${sqlFile}`];
  let stdout;
  try {
    stdout = execFileSync(wranglerBin, args, {
      cwd: ROOT,
      encoding: 'utf-8',
      maxBuffer: 64 * 1024 * 1024, // 64MB — content can be heavy
      stdio: ['ignore', 'pipe', 'inherit'],
      // .cmd shims need a shell on Windows.
      shell: isWin,
    });
  } catch (err) {
    console.error(`\nwrangler failed (${mode} ${label}); is .wrangler state initialized (local) or are CLOUDFLARE_API_TOKEN/ACCOUNT_ID set (remote)?`);
    throw err;
  }
  // wrangler also prints status banners on stdout in some versions; find the
  // first '[' that opens the JSON array.
  const idx = stdout.indexOf('[');
  if (idx === -1) throw new Error(`wrangler stdout had no JSON: ${stdout.slice(0, 200)}`);
  const parsed = JSON.parse(stdout.slice(idx));
  const envelope = Array.isArray(parsed) ? parsed[0] : parsed;
  if (!envelope || envelope.success !== true) {
    throw new Error(`wrangler returned non-success: ${JSON.stringify(envelope).slice(0, 300)}`);
  }
  return envelope.results ?? [];
}

function parseTags(raw) {
  if (typeof raw !== 'string' || !raw) return [];
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function parseSpecs(raw) {
  if (typeof raw !== 'string' || !raw) return [];
  try {
    const v = JSON.parse(raw);
    if (!Array.isArray(v)) return [];
    return v.filter(
      (x) =>
        typeof x === 'object' && x !== null &&
        typeof x.label === 'string' && x.label.length > 0 &&
        typeof x.value === 'string' && x.value.length > 0,
    );
  } catch {
    return [];
  }
}

function shapeProduct(r) {
  return {
    slug: r.slug,
    title: r.title,
    description: r.description ?? null,
    image: r.image ?? null,
    featured: !!r.featured,
    publishedAt: r.published_at,
    tags: parseTags(r.tags),
    specs: parseSpecs(r.specs),
    bodyHtml: r.body_html ?? '',
  };
}

function shapeNews(r) {
  return {
    slug: r.slug,
    title: r.title,
    excerpt: r.excerpt ?? null,
    author: r.author,
    publishedAt: r.published_at,
    tags: parseTags(r.tags),
    bodyHtml: r.body_html ?? '',
  };
}

function shapeFaq(r) {
  return {
    slug: r.slug,
    question: r.question,
    category: r.category,
    displayOrder: r.display_order,
    bodyHtml: r.body_html ?? '',
  };
}

/** Reduce key/value rows into a settings object. socialLinks is a JSON
 *  string in D1 (single column), parse it back here. Anything we don't
 *  recognise is forwarded as-is so the consumer can do its own validation. */
function shapeSettings(rows) {
  const out = {};
  for (const r of rows) {
    if (r.value === null || r.value === undefined) continue;
    if (r.key === 'socialLinks') {
      try { out.socialLinks = JSON.parse(r.value); } catch { /* skip malformed */ }
    } else {
      out[r.key] = r.value;
    }
  }
  return out;
}

/** Reduce translation rows into { locale: { key: value } } */
function shapeTranslations(rows) {
  const out = {};
  for (const r of rows) {
    if (!out[r.locale]) out[r.locale] = {};
    out[r.locale][r.key] = r.value;
  }
  return out;
}

console.log(`Exporting D1 (${mode}) → ${OUT_PATH}`);

const TRANSLATION_OUT_PATH = resolve(ROOT, 'src/data/translation-export.json');

try {
  const products = runD1('products', SQL.products).map(shapeProduct);
  const news = runD1('news', SQL.news).map(shapeNews);
  const faq = runD1('faq', SQL.faq).map(shapeFaq);
  const settings = shapeSettings(runD1('settings', SQL.settings));
  const translations = shapeTranslations(runD1('translations', SQL.translations));

  const out = {
    exportedAt: new Date().toISOString(),
    mode: mode.replace('--', ''),
    products,
    news,
    faq,
    settings,
  };

  mkdirSync(dirname(OUT_PATH), { recursive: true });
  writeFileSync(OUT_PATH, JSON.stringify(out, null, 2) + '\n', 'utf-8');

  // Also write standalone translation-export.json for SSG i18n
  mkdirSync(dirname(TRANSLATION_OUT_PATH), { recursive: true });
  writeFileSync(TRANSLATION_OUT_PATH, JSON.stringify(translations, null, 2) + '\n', 'utf-8');

  const settingsKeys = Object.keys(settings).length;
  const translationLocales = Object.keys(translations).length;
  const translationKeys = Object.values(translations).reduce((sum, m) => sum + Object.keys(m).length, 0);
  console.log(
    `✓ products: ${products.length}, news: ${news.length}, faq: ${faq.length}, settings: ${settingsKeys} key${settingsKeys === 1 ? '' : 's'}, translations: ${translationKeys} keys in ${translationLocales} locale${translationLocales === 1 ? '' : 's'}`,
  );
} finally {
  rmSync(TMP_DIR, { recursive: true, force: true });
}
