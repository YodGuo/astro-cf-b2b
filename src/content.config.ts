import { defineCollection } from 'astro:content';

/**
 * Astro content collections. Most CMS content (products / news / faq) lives
 * in D1 cms_* tables now (see migrations/0001_init.sql); the build step
 * exports them to JSON and SSG pages read that file. This config is retained
 * for any future static collections (changelogs, legal pages, etc.).
 */

export const collections: Record<string, ReturnType<typeof defineCollection>> = {};
