import { Hono } from 'hono';
import { generateSEOArticle, qualityCheck, type ArticleOutput } from './seo-agent';
import { generateArticleImage } from './image-generator';
import { writeAuditAsync } from './audit';
import { requireAdmin } from './middleware/requireAdmin';
import { stripHtml } from './sanitize';
import OpenAI from 'openai';

type Variables = {
  admin: { id: string; email: string; name: string };
  ip: string;
};

const aiRoutes = new Hono<{ Bindings: Env; Variables: Variables }>();

aiRoutes.use('*', requireAdmin());

aiRoutes.post('/generate-article', async (c) => {
  const admin = c.get('admin');
  const body = await c.req.json<{
    topic: string;
    primaryKeyword: string;
    secondaryKeywords?: string[];
    language?: 'en' | 'zh';
    industryContext?: string;
  }>();

  if (!body.topic?.trim()) return c.json({ error: 'topic required' }, 400);
  if (!body.primaryKeyword?.trim()) return c.json({ error: 'primaryKeyword required' }, 400);

  const input = {
    topic: body.topic.trim(),
    primaryKeyword: body.primaryKeyword.trim(),
    secondaryKeywords: body.secondaryKeywords ?? [],
    language: body.language || 'en',
    industryContext: body.industryContext,
  };

  const article = await generateSEOArticle(c.env, input);
  const quality = await qualityCheck(article, [input.primaryKeyword, ...input.secondaryKeywords]);
  article.qualityScore = quality.score;

  const safeBodyHtml = stripHtml(article.bodyHtml);

  await c.env.DB
    .prepare(
      `INSERT INTO cms_news (slug, title, excerpt, body_md, body_html, tags, status, source, quality_score, published_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(slug) DO UPDATE SET
         title = excluded.title,
         excerpt = excluded.excerpt,
         body_md = excluded.body_md,
         body_html = excluded.body_html,
         updated_at = datetime('now')`,
    )
    .bind(
      article.slug,
      article.title,
      article.metaDescription,
      article.bodyMd,
      safeBodyHtml,
      JSON.stringify(article.tags),
      'draft',
      'ai',
      article.qualityScore,
    )
    .run();

  writeAuditAsync(c.env.DB, {
    adminEmail: admin.email,
    action: 'cms.create',
    targetType: 'news',
    detail: { slug: article.slug, source: 'ai', score: quality.score },
    ip: c.get('ip'),
  }, c.executionCtx);

  return c.json({
    success: true,
    article: {
      slug: article.slug,
      title: article.title,
      wordCount: article.wordCount,
      imagePrompt: article.imagePrompt,
      quality,
    },
  });
});

aiRoutes.post('/generate-batch', async (c) => {
  const admin = c.get('admin');
  const body = await c.req.json<{
    topics: {
      topic: string;
      primaryKeyword: string;
      secondaryKeywords?: string[];
    }[];
    language?: 'en' | 'zh';
  }>();

  if (!body.topics?.length || body.topics.length > 5) {
    return c.json({ error: 'topics must be 1-5 items' }, 400);
  }

  const results: { slug?: string; topic: string; status: string; error?: string }[] = [];

  const tasks = body.topics.map(async (t) => {
    try {
      const article = await generateSEOArticle(c.env, {
        topic: t.topic,
        primaryKeyword: t.primaryKeyword,
        secondaryKeywords: t.secondaryKeywords ?? [],
        language: body.language || 'en',
      });
      const quality = await qualityCheck(article, [t.primaryKeyword, ...(t.secondaryKeywords ?? [])]);
      article.qualityScore = quality.score;

      if (!quality.passed) {
        return { topic: t.topic, status: 'failed' as const, error: `Quality score ${quality.score} too low` };
      }

      const safeBodyHtml = stripHtml(article.bodyHtml);

      await c.env.DB
        .prepare(
          `INSERT INTO cms_news (slug, title, excerpt, body_md, body_html, tags, status, source, quality_score, published_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
           ON CONFLICT(slug) DO UPDATE SET
             title = excluded.title, excerpt = excluded.excerpt,
             body_md = excluded.body_md, body_html = excluded.body_html, updated_at = datetime('now')`,
        )
        .bind(
          article.slug, article.title, article.metaDescription,
          article.bodyMd, safeBodyHtml, JSON.stringify(article.tags),
          'draft', 'ai', article.qualityScore,
        )
        .run();

      return { slug: article.slug, topic: t.topic, status: 'generated' as const };
    } catch (err) {
      return { topic: t.topic, status: 'failed' as const, error: String(err) };
    }
  });

  const settled = await Promise.allSettled(tasks);
  for (const r of settled) {
    if (r.status === 'fulfilled') {
      results.push(r.value);
    } else {
      results.push({ topic: 'unknown', status: 'failed', error: String(r.reason) });
    }
  }

  writeAuditAsync(c.env.DB, {
    adminEmail: admin.email,
    action: 'cms.create',
    targetType: 'news',
    detail: { batch: true, count: body.topics.length },
    ip: c.get('ip'),
  }, c.executionCtx);

  return c.json({ success: true, results });
});

aiRoutes.post('/quality-check', async (c) => {
  const body = await c.req.json<{
    slug?: string;
    bodyMd?: string;
    keywords: string[];
  }>();

  let bodyMd = body.bodyMd;
  if (!bodyMd && body.slug) {
    const row = await c.env.DB
      .prepare('SELECT body_md FROM cms_news WHERE slug = ?')
      .bind(body.slug)
      .first<{ body_md: string }>();
    bodyMd = row?.body_md;
  }

  if (!bodyMd) return c.json({ error: 'no content to check' }, 400);

  const article: ArticleOutput = {
    slug: body.slug || 'check',
    title: '',
    metaDescription: '',
    bodyMd,
    bodyHtml: '',
    tags: body.keywords,
    imagePrompt: 'test',
    wordCount: bodyMd.split(/\s+/).length,
    qualityScore: 0,
  };

  const result = await qualityCheck(article, body.keywords);
  return c.json(result);
});

aiRoutes.post('/generate-image', async (c) => {
  const admin = c.get('admin');
  const body = await c.req.json<{
    slug: string;
    prompt: string;
  }>();

  if (!body.slug?.trim()) return c.json({ error: 'slug required' }, 400);
  if (!body.prompt?.trim()) return c.json({ error: 'prompt required' }, 400);

  const imageUrl = await generateArticleImage(body.prompt, body.slug, c.env);
  if (!imageUrl) return c.json({ error: 'image generation failed' }, 500);

  await c.env.DB
    .prepare(`UPDATE cms_news SET image = ? WHERE slug = ?`)
    .bind(imageUrl, body.slug)
    .run();

  writeAuditAsync(c.env.DB, {
    adminEmail: admin.email,
    action: 'cms.update',
    targetType: 'news',
    detail: { slug: body.slug, imageAdded: true },
    ip: c.get('ip'),
  }, c.executionCtx);

  return c.json({ success: true, imageUrl });
});

aiRoutes.post('/publish', async (c) => {
  const admin = c.get('admin');
  const body = await c.req.json<{ slug: string }>();

  if (!body.slug?.trim()) return c.json({ error: 'slug required' }, 400);

  const result = await c.env.DB
    .prepare(
      `UPDATE cms_news SET status = 'published', published_at = datetime('now'), updated_at = datetime('now')
       WHERE slug = ? AND status = 'draft'`,
    )
    .bind(body.slug)
    .run();

  if ((result.meta.changes ?? 0) === 0) {
    return c.json({ error: 'article not found or not in draft status' }, 404);
  }

  writeAuditAsync(c.env.DB, {
    adminEmail: admin.email,
    action: 'cms.update',
    targetType: 'news',
    detail: { slug: body.slug, published: true },
    ip: c.get('ip'),
  }, c.executionCtx);

  return c.json({ success: true, slug: body.slug });
});

// ─── P3-1: Product Description Generation ────────────────────────────────────

aiRoutes.post('/generate-description', async (c) => {
  const admin = c.get('admin');
  const body = await c.req.json<{
    productName: string;
    category?: string;
    features?: string[];
    language?: 'en' | 'zh';
  }>();

  if (!body.productName?.trim()) return c.json({ error: 'productName required' }, 400);

  const deepseek = new OpenAI({
    apiKey: c.env.DEEPSEEK_API_KEY,
    baseURL: c.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com/v1',
  });

  const lang = body.language || 'en';
  const featuresText = body.features?.length ? `\nKey features: ${body.features.join(', ')}` : '';
  const categoryText = body.category ? `\nCategory: ${body.category}` : '';

  const response = await deepseek.chat.completions.create({
    model: 'deepseek-chat',
    messages: [
      {
        role: 'system',
        content: lang === 'zh'
          ? '你是资深B2B工业产品文案专家。用专业、客观的语言撰写产品描述，突出技术参数和应用场景。输出纯文本，不要markdown格式。'
          : 'You are a senior B2B industrial product copywriter. Write professional, objective product descriptions highlighting technical specs and applications. Output plain text, no markdown.',
      },
      {
        role: 'user',
        content: `Write a compelling B2B product description for: ${body.productName}${categoryText}${featuresText}\n\nRequirements:\n- 150-300 words\n- Highlight key technical advantages\n- Include typical application scenarios\n- Professional tone suitable for procurement managers\n- Language: ${lang}`,
      },
    ],
    temperature: 0.7,
    max_tokens: 1024,
  });

  const description = response.choices[0]?.message?.content?.trim() || '';

  writeAuditAsync(c.env.DB, {
    adminEmail: admin.email,
    action: 'cms.create',
    targetType: 'product',
    detail: { productName: body.productName, aiGenerated: true },
    ip: c.get('ip'),
  }, c.executionCtx);

  return c.json({ description });
});

// ─── P3-2: Inquiry Classification ────────────────────────────────────────────

aiRoutes.post('/classify-inquiry', async (c) => {
  const admin = c.get('admin');
  const body = await c.req.json<{
    inquiryId: string;
    message: string;
    customerName: string;
    customerEmail: string;
  }>();

  if (!body.inquiryId || !body.message?.trim()) {
    return c.json({ error: 'inquiryId and message required' }, 400);
  }

  const deepseek = new OpenAI({
    apiKey: c.env.DEEPSEEK_API_KEY,
    baseURL: c.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com/v1',
  });

  const response = await deepseek.chat.completions.create({
    model: 'deepseek-chat',
    messages: [
      {
        role: 'system',
        content: `You are a B2B inquiry classifier. Analyze the inquiry and output JSON only:
{
  "priority": "urgent" | "normal" | "low",
  "category": "pricing" | "technical" | "sample" | "partnership" | "general",
  "sentiment": "positive" | "neutral" | "urgent",
  "suggestedTags": ["tag1", "tag2"],
  "summary": "one-line summary in original language"
}`,
      },
      {
        role: 'user',
        content: `Classify this B2B inquiry:\nFrom: ${body.customerName} (${body.customerEmail})\nMessage: ${body.message}`,
      },
    ],
    temperature: 0.3,
    max_tokens: 512,
  });

  const raw = response.choices[0]?.message?.content || '{}';
  let classification: Record<string, unknown> = {};
  try {
    classification = JSON.parse(raw.replace(/```json\n?|```/g, '').trim());
  } catch {
    classification = { priority: 'normal', category: 'general', raw };
  }

  await c.env.DB
    .prepare('UPDATE inquiries SET ai_category = ?, ai_priority = ? WHERE id = ?')
    .bind(
      String(classification.category || 'general'),
      String(classification.priority || 'normal'),
      body.inquiryId,
    )
    .run();

  writeAuditAsync(c.env.DB, {
    adminEmail: admin.email,
    action: 'inquiry.update',
    targetType: 'inquiry',
    detail: { inquiryId: body.inquiryId, classification },
    ip: c.get('ip'),
  }, c.executionCtx);

  return c.json({ classification });
});

// ─── P3-3: Multi-language Translation ────────────────────────────────────────

aiRoutes.post('/translate', async (c) => {
  const admin = c.get('admin');
  const body = await c.req.json<{
    text: string;
    sourceLang?: string;
    targetLang: string;
    contentType?: 'product' | 'news' | 'faq' | 'general';
  }>();

  if (!body.text?.trim()) return c.json({ error: 'text required' }, 400);
  if (!body.targetLang) return c.json({ error: 'targetLang required' }, 400);

  const deepseek = new OpenAI({
    apiKey: c.env.DEEPSEEK_API_KEY,
    baseURL: c.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com/v1',
  });

  const contentType = body.contentType || 'general';
  const styleGuide = contentType === 'product'
    ? 'Maintain technical accuracy. Preserve measurements and specifications exactly.'
    : contentType === 'news'
    ? 'Maintain journalistic tone. Preserve dates and proper nouns.'
    : 'Maintain original tone and formatting.';

  const response = await deepseek.chat.completions.create({
    model: 'deepseek-chat',
    messages: [
      {
        role: 'system',
        content: `You are a professional B2B translator. Translate the following text to ${body.targetLang}. ${styleGuide} Output only the translated text, no explanations.`,
      },
      {
        role: 'user',
        content: body.text,
      },
    ],
    temperature: 0.3,
    max_tokens: 4096,
  });

  const translated = response.choices[0]?.message?.content?.trim() || '';

  writeAuditAsync(c.env.DB, {
    adminEmail: admin.email,
    action: 'translation.create',
    targetType: 'translation',
    detail: { targetLang: body.targetLang, contentType, charCount: body.text.length },
    ip: c.get('ip'),
  }, c.executionCtx);

  return c.json({ translated });
});

// ─── P3-4: FAQ Generation ────────────────────────────────────────────────────

aiRoutes.post('/generate-faq', async (c) => {
  const admin = c.get('admin');
  const body = await c.req.json<{
    productName: string;
    description?: string;
    specs?: { label: string; value: string }[];
    language?: 'en' | 'zh';
  }>();

  if (!body.productName?.trim()) return c.json({ error: 'productName required' }, 400);

  const deepseek = new OpenAI({
    apiKey: c.env.DEEPSEEK_API_KEY,
    baseURL: c.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com/v1',
  });

  const lang = body.language || 'en';
  const specsText = body.specs?.length
    ? `\nSpecifications:\n${body.specs.map((s) => `- ${s.label}: ${s.value}`).join('\n')}`
    : '';
  const descText = body.description ? `\nDescription: ${body.description}` : '';

  const response = await deepseek.chat.completions.create({
    model: 'deepseek-chat',
    messages: [
      {
        role: 'system',
        content: lang === 'zh'
          ? '你是资深B2B工业产品技术支持专家。根据产品信息生成5-8个常见FAQ问答对。输出JSON数组格式：[{"question":"...","answer":"..."}]。答案要专业、准确、有帮助。'
          : 'You are a senior B2B industrial product support specialist. Generate 5-8 FAQ Q&A pairs based on product info. Output JSON array: [{"question":"...","answer":"..."}]. Answers must be professional, accurate, and helpful.',
      },
      {
        role: 'user',
        content: `Generate FAQs for this B2B product:\nProduct: ${body.productName}${descText}${specsText}\n\nLanguage: ${lang}`,
      },
    ],
    temperature: 0.7,
    max_tokens: 2048,
  });

  const raw = response.choices[0]?.message?.content || '[]';
  let faqs: { question: string; answer: string }[] = [];
  try {
    faqs = JSON.parse(raw.replace(/```json\n?|```/g, '').trim());
  } catch {
    faqs = [];
  }

  writeAuditAsync(c.env.DB, {
    adminEmail: admin.email,
    action: 'cms.create',
    targetType: 'faq',
    detail: { productName: body.productName, faqCount: faqs.length },
    ip: c.get('ip'),
  }, c.executionCtx);

  return c.json({ faqs });
});

// ─── P3-5: SEO Keyword Suggestions ───────────────────────────────────────────

aiRoutes.post('/keyword-suggestions', async (c) => {
  const admin = c.get('admin');
  const body = await c.req.json<{
    topic: string;
    industry?: string;
    language?: 'en' | 'zh';
  }>();

  if (!body.topic?.trim()) return c.json({ error: 'topic required' }, 400);

  const deepseek = new OpenAI({
    apiKey: c.env.DEEPSEEK_API_KEY,
    baseURL: c.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com/v1',
  });

  const lang = body.language || 'en';
  const industryText = body.industry ? `\nIndustry: ${body.industry}` : '';

  const response = await deepseek.chat.completions.create({
    model: 'deepseek-chat',
    messages: [
      {
        role: 'system',
        content: `You are an SEO keyword research expert for B2B industrial websites. Analyze the topic and output JSON:
{
  "primaryKeyword": "best primary keyword",
  "secondaryKeywords": ["kw1", "kw2", "kw3", "kw4", "kw5"],
  "longTailKeywords": ["long tail 1", "long tail 2", "long tail 3"],
  "lsiKeywords": ["lsi1", "lsi2", "lsi3", "lsi4"],
  "searchIntent": "informational" | "commercial" | "transactional" | "navigational",
  "difficulty": "low" | "medium" | "high",
  "suggestedTitle": "SEO-optimized title under 60 chars"
}
Output only JSON, no markdown.`,
      },
      {
        role: 'user',
        content: `Analyze SEO keywords for: ${body.topic}${industryText}\nLanguage: ${lang}`,
      },
    ],
    temperature: 0.5,
    max_tokens: 1024,
  });

  const raw = response.choices[0]?.message?.content || '{}';
  let suggestions: Record<string, unknown> = {};
  try {
    suggestions = JSON.parse(raw.replace(/```json\n?|```/g, '').trim());
  } catch {
    suggestions = { error: 'parse failed', raw };
  }

  writeAuditAsync(c.env.DB, {
    adminEmail: admin.email,
    action: 'cms.create',
    targetType: 'product',
    detail: { topic: body.topic, aiKeywords: true },
    ip: c.get('ip'),
  }, c.executionCtx);

  return c.json({ suggestions });
});

export { aiRoutes };
