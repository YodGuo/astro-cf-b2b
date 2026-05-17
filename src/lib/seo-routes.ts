import { Hono } from 'hono';
import { generateSEOArticle, qualityCheck } from './seo-agent';
import { generateArticleImage } from './image-generator';

type Variables = {
  admin: { id: string; email: string; name: string };
  ip: string;
};

const seoDashboardRoutes = new Hono<{ Bindings: Env; Variables: Variables }>();

seoDashboardRoutes.get('/overview', async (c) => {
  const db = c.env.DB;

  const [totals, topPages, topKeywords, recentSync] = await Promise.all([
    db.prepare(
      `SELECT COALESCE(SUM(clicks), 0) AS total_clicks,
              COALESCE(SUM(impressions), 0) AS total_impressions,
              CASE WHEN SUM(impressions) > 0 THEN ROUND(SUM(clicks) * 100.0 / SUM(impressions), 2) ELSE 0 END AS avg_ctr,
              ROUND(AVG(position), 1) AS avg_position,
              COUNT(DISTINCT keyword) AS keyword_count
       FROM seo_keywords`,
    ).first<{
      total_clicks: number;
      total_impressions: number;
      avg_ctr: number;
      avg_position: number;
      keyword_count: number;
    }>(),
    db.prepare(
      `SELECT page_url, clicks, impressions, avg_position, ctr
       FROM seo_page_performance
       ORDER BY clicks DESC
       LIMIT 10`,
    ).all<{
      page_url: string;
      clicks: number;
      impressions: number;
      avg_position: number;
      ctr: number;
    }>(),
    db.prepare(
      `SELECT keyword, clicks, impressions, ctr, position
       FROM seo_keywords
       ORDER BY impressions DESC
       LIMIT 10`,
    ).all<{
      keyword: string;
      clicks: number;
      impressions: number;
      ctr: number;
      position: number;
    }>(),
    db.prepare(
      `SELECT MAX(last_updated) AS last_sync FROM seo_keywords`,
    ).first<{ last_sync: string | null }>(),
  ]);

  return c.json({
    totals: totals ?? { total_clicks: 0, total_impressions: 0, avg_ctr: 0, avg_position: 0, keyword_count: 0 },
    topPages: (topPages.results ?? []).map(p => ({
      url: p.page_url,
      clicks: p.clicks,
      impressions: p.impressions,
      position: p.avg_position,
      ctr: p.ctr,
    })),
    topKeywords: (topKeywords.results ?? []).map(k => ({
      keyword: k.keyword,
      clicks: k.clicks,
      impressions: k.impressions,
      ctr: k.ctr,
      position: k.position,
    })),
    lastSync: recentSync?.last_sync ?? null,
  });
});

seoDashboardRoutes.get('/keywords', async (c) => {
  const db = c.env.DB;
  const sort = c.req.query('sort') || 'impressions';
  const order = c.req.query('order') || 'desc';
  const filter = c.req.query('q') || '';
  const limit = Math.min(parseInt(c.req.query('limit') ?? '100', 10) || 100, 500);
  const offset = parseInt(c.req.query('offset') ?? '0', 10) || 0;

  const allowedSorts = new Set(['clicks', 'impressions', 'ctr', 'position', 'keyword']);
  const sortCol = allowedSorts.has(sort) ? sort : 'impressions';
  const sortDir = order === 'asc' ? 'ASC' : 'DESC';

  let whereSql = '';
  const args: unknown[] = [];
  if (filter) {
    whereSql = 'WHERE keyword LIKE ?';
    args.push(`%${filter}%`);
  }

  const [rows, total] = await Promise.all([
    db.prepare(
      `SELECT keyword, url, clicks, impressions, ctr, position, position_change_7d, last_updated
       FROM seo_keywords
       ${whereSql}
       ORDER BY ${sortCol} ${sortDir}
       LIMIT ? OFFSET ?`,
    ).bind(...args, limit, offset).all<{
      keyword: string; url: string; clicks: number; impressions: number;
      ctr: number; position: number; position_change_7d: number; last_updated: string;
    }>(),
    db.prepare(
      `SELECT COUNT(*) AS n FROM seo_keywords ${whereSql}`,
    ).bind(...args).first<{ n: number }>(),
  ]);

  const rankingGroups = {
    top3: 0, top10: 0, top30: 0, other: 0,
  };
  if (rows.results) {
    for (const r of rows.results) {
      if (r.position <= 3) rankingGroups.top3++;
      else if (r.position <= 10) rankingGroups.top10++;
      else if (r.position <= 30) rankingGroups.top30++;
      else rankingGroups.other++;
    }
  }

  return c.json({
    entries: (rows.results ?? []).map(r => ({
      keyword: r.keyword,
      url: r.url,
      clicks: r.clicks,
      impressions: r.impressions,
      ctr: r.ctr,
      position: r.position,
      positionChange7d: r.position_change_7d,
      lastUpdated: r.last_updated,
    })),
    total: total?.n ?? 0,
    rankingGroups,
    limit,
    offset,
  });
});

seoDashboardRoutes.get('/content', async (c) => {
  const db = c.env.DB;

  const [newsArticles, pagePerformance] = await Promise.all([
    db.prepare(
      `SELECT slug, title, excerpt, source, quality_score, status, published_at
       FROM cms_news
       WHERE status = 'published'
       ORDER BY published_at DESC
       LIMIT 50`,
    ).all<{
      slug: string; title: string; excerpt: string | null;
      source: string; quality_score: number | null; status: string; published_at: string;
    }>(),
    db.prepare(
      `SELECT page_url, clicks, impressions, avg_position, ctr
       FROM seo_page_performance
       ORDER BY clicks DESC
       LIMIT 50`,
    ).all<{
      page_url: string; clicks: number; impressions: number; avg_position: number; ctr: number;
    }>(),
  ]);

  const pageMap = new Map<string, { clicks: number; impressions: number; position: number; ctr: number }>();
  for (const p of (pagePerformance.results ?? [])) {
    pageMap.set(p.page_url, {
      clicks: p.clicks,
      impressions: p.impressions,
      position: p.avg_position,
      ctr: p.ctr,
    });
  }

  const articles = (newsArticles.results ?? []).map(a => {
    const perf = pageMap.get(a.slug) || { clicks: 0, impressions: 0, position: 0, ctr: 0 };
    // Try matching by partial URL
    let bestMatch = perf;
    for (const [url, p] of pageMap) {
      if (url.includes(a.slug)) {
        bestMatch = p;
        break;
      }
    }
    return {
      slug: a.slug,
      title: a.title,
      excerpt: a.excerpt,
      source: a.source,
      qualityScore: a.quality_score,
      status: a.status,
      publishedAt: a.published_at,
      clicks: bestMatch.clicks,
      impressions: bestMatch.impressions,
      position: bestMatch.position,
    };
  });

  return c.json({ articles });
});

seoDashboardRoutes.get('/ai-stats', async (c) => {
  const db = c.env.DB;

  const [overall, monthly, topAi, qualityDist] = await Promise.all([
    db.prepare(
      `SELECT
         COUNT(*) AS total,
         SUM(CASE WHEN source = 'ai' THEN 1 ELSE 0 END) AS ai_count,
         SUM(CASE WHEN source = 'manual' THEN 1 ELSE 0 END) AS manual_count,
         ROUND(AVG(CASE WHEN source = 'ai' THEN quality_score END), 1) AS ai_avg_score,
         ROUND(AVG(CASE WHEN source = 'manual' THEN quality_score END), 1) AS manual_avg_score
       FROM cms_news
       WHERE status = 'published'`,
    ).first<{
      total: number; ai_count: number; manual_count: number;
      ai_avg_score: number | null; manual_avg_score: number | null;
    }>(),
    db.prepare(
      `SELECT substr(published_at, 1, 7) AS month,
              SUM(CASE WHEN source = 'ai' THEN 1 ELSE 0 END) AS ai_count,
              SUM(CASE WHEN source = 'manual' THEN 1 ELSE 0 END) AS manual_count
       FROM cms_news
       WHERE status = 'published'
       GROUP BY 1
       ORDER BY 1 DESC
       LIMIT 12`,
    ).all<{ month: string; ai_count: number; manual_count: number }>(),
    db.prepare(
      `SELECT slug, title, quality_score, published_at
       FROM cms_news
       WHERE source = 'ai' AND status = 'published'
       ORDER BY quality_score DESC
       LIMIT 10`,
    ).all<{ slug: string; title: string; quality_score: number | null; published_at: string }>(),
    db.prepare(
      `SELECT
         SUM(CASE WHEN quality_score >= 85 THEN 1 ELSE 0 END) AS excellent,
         SUM(CASE WHEN quality_score >= 65 AND quality_score < 85 THEN 1 ELSE 0 END) AS good,
         SUM(CASE WHEN quality_score < 65 THEN 1 ELSE 0 END) AS needs_improvement
       FROM cms_news
       WHERE source = 'ai' AND quality_score IS NOT NULL`,
    ).first<{ excellent: number; good: number; needs_improvement: number }>(),
  ]);

  return c.json({
    overall: overall ?? { total: 0, ai_count: 0, manual_count: 0, ai_avg_score: 0, manual_avg_score: 0 },
    monthly: (monthly.results ?? []).reverse(),
    topAi: (topAi.results ?? []).map(a => ({
      slug: a.slug,
      title: a.title,
      qualityScore: a.quality_score,
      publishedAt: a.published_at,
    })),
    qualityDistribution: qualityDist ?? { excellent: 0, good: 0, needs_improvement: 0 },
  });
});

seoDashboardRoutes.get('/technical', async (c) => {
  const db = c.env.DB;

  const [pageCount, indexedPages, keywordCount, aiArticles, recentPublished] = await Promise.all([
    db.prepare('SELECT COUNT(*) AS n FROM cms_news WHERE status = ?').bind('published').first<{ n: number }>(),
    db.prepare('SELECT COUNT(DISTINCT page_url) AS n FROM seo_page_performance').first<{ n: number }>(),
    db.prepare('SELECT COUNT(DISTINCT keyword) AS n FROM seo_keywords').first<{ n: number }>(),
    db.prepare('SELECT COUNT(*) AS n FROM cms_news WHERE source = ? AND status = ?').bind('ai', 'published').first<{ n: number }>(),
    db.prepare(
      `SELECT slug, title, excerpt,
              CASE WHEN excerpt IS NULL OR excerpt = '' THEN 1 ELSE 0 END AS missing_excerpt,
              CASE WHEN image IS NULL OR image = '' THEN 1 ELSE 0 END AS missing_image,
              published_at
       FROM cms_news
       WHERE status = 'published'
       ORDER BY published_at DESC
       LIMIT 20`,
    ).all<{
      slug: string; title: string; excerpt: string | null;
      missing_excerpt: number; missing_image: number; published_at: string;
    }>(),
  ]);

  const issues: { slug: string; title: string; issues: string[] }[] = [];
  for (const r of (recentPublished.results ?? [])) {
    const itemIssues: string[] = [];
    if (r.missing_excerpt) itemIssues.push('Missing excerpt (meta description)');
    if (r.missing_image) itemIssues.push('Missing cover image');
    if (itemIssues.length > 0) {
      issues.push({ slug: r.slug, title: r.title, issues: itemIssues });
    }
  }

  return c.json({
    health: {
      totalPages: pageCount?.n ?? 0,
      indexedPages: indexedPages?.n ?? 0,
      keywordCount: keywordCount?.n ?? 0,
      aiArticles: aiArticles?.n ?? 0,
      indexRate: pageCount?.n ? Math.round(((indexedPages?.n ?? 0) / (pageCount.n || 1)) * 100) : 0,
    },
    onPageIssues: issues,
  });
});

const cronTopics = new Hono<{ Bindings: Env }>();

cronTopics.post('/run', async (c) => {
  const db = c.env.DB;
  const topics: { topic: string; primaryKeyword: string; priority: number }[] = [];

  const inquiryKws = await db.prepare(
    `SELECT DISTINCT ii.product_name AS keyword, COUNT(*) AS cnt
     FROM inquiry_items ii
     JOIN inquiries i ON i.id = ii.inquiry_id
     WHERE i.created_at >= datetime('now', '-30 days')
     GROUP BY 1 ORDER BY cnt DESC LIMIT 10`,
  ).all<{ keyword: string; cnt: number }>();

  for (const kw of (inquiryKws.results ?? [])) {
    topics.push({
      topic: `Industry trends and procurement guide for ${kw.keyword}`,
      primaryKeyword: kw.keyword.toLowerCase(),
      priority: 30 + Math.min(kw.cnt, 20),
    });
  }

  const gaps = await db.prepare(
    `SELECT DISTINCT p.title FROM cms_products p
     WHERE p.status = 'published'
       AND NOT EXISTS (SELECT 1 FROM cms_news n
                       WHERE n.status = 'published' AND n.tags LIKE '%' || p.title || '%')`,
  ).all<{ title: string }>();

  for (const g of (gaps.results ?? [])) {
    topics.push({
      topic: `How to source high-quality ${g.title}`,
      primaryKeyword: g.title.toLowerCase(),
      priority: 20,
    });
  }

  const unique = topics
    .filter((t, i, arr) => arr.findIndex(x => x.primaryKeyword === t.primaryKeyword) === i)
    .sort((a, b) => b.priority - a.priority)
    .slice(0, 3);

  const results: { topic: string; slug?: string; status: string }[] = [];
  for (const t of unique) {
    try {
      const article = await generateSEOArticle(c.env, {
        topic: t.topic,
        primaryKeyword: t.primaryKeyword,
        secondaryKeywords: [],
        language: 'en',
      });
      const quality = await qualityCheck(article, [t.primaryKeyword]);
      article.qualityScore = quality.score;

      await c.env.DB
        .prepare(
          `INSERT INTO cms_news (slug, title, excerpt, body_md, body_html, tags, status, source, quality_score, published_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
           ON CONFLICT(slug) DO UPDATE SET
             title = excluded.title, excerpt = excluded.excerpt,
             body_md = excluded.body_md, body_html = excluded.body_html,
             updated_at = datetime('now')`,
        )
        .bind(
          article.slug, article.title, article.metaDescription,
          article.bodyMd, article.bodyHtml, JSON.stringify(article.tags),
          quality.passed && quality.score >= 85 ? 'published' : 'draft',
          'ai', article.qualityScore,
        )
        .run();

      if (quality.score >= 65) {
        try {
          await generateArticleImage(article.imagePrompt, article.slug, c.env);
        } catch { /* image is optional */ }
      }

      results.push({
        topic: t.topic,
        slug: article.slug,
        status: quality.score >= 85 ? 'auto-published' : 'draft',
      });
    } catch (err) {
      results.push({ topic: t.topic, status: 'failed' });
    }
  }

  return c.json({ success: true, topicsProcessed: unique.length, results });
});

export { seoDashboardRoutes, cronTopics };
