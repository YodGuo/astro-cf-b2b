import { Hono } from 'hono';
import { writeAuditAsync } from './audit';
import { TABLE_BY_COLLECTION, type Collection } from './cms-schemas';
import { renderMarkdown } from './markdown';

type Variables = {
  admin: { id: string; email: string; name: string };
  ip: string;
};

const VALID_COLLECTIONS = ['products', 'news', 'faq'] as const;

const revisionRoutes = new Hono<{ Bindings: Env; Variables: Variables }>();

revisionRoutes.get('/:collection/:slug', async (c) => {
  const collection = c.req.param('collection');
  const slug = c.req.param('slug');

  if (!VALID_COLLECTIONS.includes(collection as typeof VALID_COLLECTIONS[number])) {
    return c.json({ error: 'invalid collection' }, 400);
  }

  const rows = await c.env.DB
    .prepare(
      `SELECT id, body_md, frontmatter, saved_by, saved_at
       FROM cms_revisions
       WHERE collection = ? AND item_slug = ?
       ORDER BY saved_at DESC
       LIMIT 50`,
    )
    .bind(collection, slug)
    .all<{
      id: number;
      body_md: string;
      frontmatter: string;
      saved_by: string;
      saved_at: string;
    }>();

  return c.json({
    revisions: (rows.results ?? []).map((r) => ({
      id: r.id,
      bodyMd: r.body_md,
      frontmatter: JSON.parse(r.frontmatter || '{}'),
      savedBy: r.saved_by,
      savedAt: r.saved_at,
    })),
  });
});

revisionRoutes.post('/:collection/:slug/restore', async (c) => {
  const admin = c.get('admin');
  const collection = c.req.param('collection');
  const slug = c.req.param('slug');
  const body = await c.req.json<{ revisionId: number }>();

  if (!VALID_COLLECTIONS.includes(collection as typeof VALID_COLLECTIONS[number])) {
    return c.json({ error: 'invalid collection' }, 400);
  }
  if (!body.revisionId) return c.json({ error: 'revisionId required' }, 400);

  const revision = await c.env.DB
    .prepare('SELECT body_md, frontmatter FROM cms_revisions WHERE id = ? AND collection = ? AND item_slug = ?')
    .bind(body.revisionId, collection, slug)
    .first<{ body_md: string; frontmatter: string }>();

  if (!revision) return c.json({ error: 'revision not found' }, 404);

  const table = TABLE_BY_COLLECTION[collection as Collection];
  const fm = JSON.parse(revision.frontmatter || '{}');
  const bodyHtml = renderMarkdown(revision.body_md);

  const setCols: string[] = ['body_md = ?', 'body_html = ?', 'updated_at = datetime(\'now\')'];
  const setVals: unknown[] = [revision.body_md, bodyHtml];

  if (fm.title !== undefined) { setCols.push('title = ?'); setVals.push(fm.title); }
  if (fm.description !== undefined) { setCols.push('description = ?'); setVals.push(fm.description); }
  if (fm.excerpt !== undefined) { setCols.push('excerpt = ?'); setVals.push(fm.excerpt); }
  if (fm.question !== undefined) { setCols.push('question = ?'); setVals.push(fm.question); }
  if (fm.tags !== undefined) { setCols.push('tags = ?'); setVals.push(JSON.stringify(fm.tags)); }
  if (fm.publishedAt !== undefined) { setCols.push('published_at = ?'); setVals.push(fm.publishedAt); }
  if (fm.category !== undefined) { setCols.push('category = ?'); setVals.push(fm.category); }
  if (fm.displayOrder !== undefined) { setCols.push('display_order = ?'); setVals.push(fm.displayOrder); }

  await c.env.DB
    .prepare(`UPDATE ${table} SET ${setCols.join(', ')} WHERE slug = ?`)
    .bind(...setVals, slug)
    .run();

  writeAuditAsync(c.env.DB, {
    adminEmail: admin.email,
    action: 'cms.update',
    targetType: collection === 'products' ? 'product' : collection === 'news' ? 'news' : 'faq',
    detail: { slug, restoredFromRevision: body.revisionId },
    ip: c.get('ip'),
  }, c.executionCtx);

  return c.json({ ok: true, restoredFrom: body.revisionId });
});

export { revisionRoutes };