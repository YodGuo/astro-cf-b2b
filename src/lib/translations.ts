/**
 * Build-time loader for translation-export.json.
 *
 * SSG pages import this to get translated strings at build time.
 * If the export file is missing, falls back to empty objects.
 */

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export type TranslationMap = Record<string, string>;
export type TranslationsExport = Record<string, TranslationMap>;

const EMPTY: TranslationsExport = {};

let cached: TranslationsExport | null = null;

export function loadTranslations(): TranslationsExport {
  if (cached) return cached;
  const path = resolve(process.cwd(), 'src', 'data', 'translation-export.json');
  if (!existsSync(path)) {
    cached = EMPTY;
    return cached;
  }
  try {
    cached = JSON.parse(readFileSync(path, 'utf-8')) as TranslationsExport;
  } catch (err) {
    console.error('[translations] failed to parse translation-export.json:', err);
    cached = EMPTY;
  }
  return cached;
}

/** Get translations for a specific locale, falling back to empty map. */
export function getTranslations(locale: string): TranslationMap {
  return loadTranslations()[locale] ?? {};
}

/** Get a single translation string by key, with optional fallback. */
export function t(locale: string, key: string, fallback?: string): string {
  const map = getTranslations(locale);
  return map[key] ?? fallback ?? key;
}
