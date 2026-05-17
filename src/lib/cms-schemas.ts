import { z } from 'zod';

/**
 * Input schemas for the CMS write APIs. Validates the JSON body before it's
 * written to the cms_* D1 tables.
 *
 * Note: dates arrive as ISO strings (browser <input type="datetime-local"> +
 * .toISOString() in the editor) and are stored verbatim into SQLite DATETIME
 * columns. We accept both ISO 8601 with TZ and the local form because both
 * round-trip cleanly in SQLite.
 */

const tagsField = z.array(z.string().min(1).max(40)).max(20).default([]);

// Accepts ISO 8601 ("2026-05-04T12:00:00Z") or RFC 3339 with offset.
const dateField = z.string().min(1).regex(
  /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2})?(\.\d+)?(Z|[+-]\d{2}:?\d{2})?)?$/,
  'Invalid date format',
);

export const productInputSchema = z.object({
  title: z.string().min(1).max(120),
  description: z.string().max(500).optional().nullable(),
  image: z.string().url().or(z.string().startsWith('/')).optional().nullable(),
  featured: z.boolean().default(false),
  publishedAt: dateField.optional().nullable(),
  tags: tagsField,
  specs: z.array(z.object({ label: z.string().min(1).max(80), value: z.string().min(1).max(200) })).max(30).default([]),
});

export const newsInputSchema = z.object({
  title: z.string().min(1).max(160),
  excerpt: z.string().max(500).optional().nullable(),
  publishedAt: dateField,
  author: z.string().min(1).max(80).default('Admin'),
  tags: tagsField,
});

export const faqInputSchema = z.object({
  question: z.string().min(1).max(200),
  category: z.string().min(1).max(40).default('general'),
  displayOrder: z.number().int().min(0).max(9999).default(0),
});

export type ProductInput = z.infer<typeof productInputSchema>;
export type NewsInput = z.infer<typeof newsInputSchema>;
export type FaqInput = z.infer<typeof faqInputSchema>;

export const COLLECTIONS = ['products', 'news', 'faq'] as const;
export type Collection = (typeof COLLECTIONS)[number];

export function isCollection(name: string): name is Collection {
  return (COLLECTIONS as readonly string[]).includes(name);
}

export const SCHEMA_BY_COLLECTION = {
  products: productInputSchema,
  news: newsInputSchema,
  faq: faqInputSchema,
} as const;

export const TABLE_BY_COLLECTION: Record<Collection, string> = {
  products: 'cms_products',
  news: 'cms_news',
  faq: 'cms_faq',
};

/** Returned to the editor so it can render the right field widgets. */
export interface FieldDescriptor {
  name: string;
  type: 'text' | 'textarea' | 'datetime' | 'boolean' | 'number' | 'tags' | 'image' | 'specs';
  label: string;
  required: boolean;
}

export const FIELDS_BY_COLLECTION: Record<Collection, FieldDescriptor[]> = {
  products: [
    { name: 'title', type: 'text', label: 'Title', required: true },
    { name: 'description', type: 'textarea', label: 'Description', required: false },
    { name: 'image', type: 'image', label: 'Cover image', required: false },
    { name: 'featured', type: 'boolean', label: 'Featured', required: false },
    { name: 'publishedAt', type: 'datetime', label: 'Published at', required: false },
    { name: 'tags', type: 'tags', label: 'Tags', required: false },
    { name: 'specs', type: 'specs', label: 'Specifications', required: false },
  ],
  news: [
    { name: 'title', type: 'text', label: 'Title', required: true },
    { name: 'excerpt', type: 'textarea', label: 'Excerpt', required: false },
    { name: 'publishedAt', type: 'datetime', label: 'Published at', required: true },
    { name: 'author', type: 'text', label: 'Author', required: false },
    { name: 'tags', type: 'tags', label: 'Tags', required: false },
  ],
  faq: [
    { name: 'question', type: 'text', label: 'Question', required: true },
    { name: 'category', type: 'text', label: 'Category', required: false },
    { name: 'displayOrder', type: 'number', label: 'Display order', required: false },
  ],
};

/** Field used to derive the slug for each collection. */
export const SLUG_FIELD: Record<Collection, string> = {
  products: 'title',
  news: 'title',
  faq: 'question',
};
