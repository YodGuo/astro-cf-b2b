import OpenAI from 'openai';
import { renderMarkdown } from './markdown';

function getClient(env: Env) {
  if (env.DEEPSEEK_API_KEY) {
    return new OpenAI({
      apiKey: env.DEEPSEEK_API_KEY,
      baseURL: env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com/v1',
    });
  }
  if (env.OPENAI_API_KEY) {
    return new OpenAI({ apiKey: env.OPENAI_API_KEY });
  }
  throw new Error('No AI API key configured (DEEPSEEK_API_KEY or OPENAI_API_KEY)');
}

const AGENT_IDENTITY = `You are a senior B2B industry analyst and technical writer with 15 years of experience in industrial manufacturing, new energy, medical devices, chemical raw materials, and global supply chains.

Tone: professional, objective, data-driven. Occasionally deliver sharp industry insights.
Narrative style: like a senior consultant talking to a procurement manager.
Language: third-person, avoid first-person plural (we/us). Use specific cases and data.

Constraints:
- Never fabricate data; cite sources or label estimates.
- At least 3 real industry pain points per article.
- No keyword stuffing; all keywords must read naturally.
- End naturally guiding toward solutions, never hard-selling.
- No specific supplier or brand recommendations.
- Avoid obvious AI-generated phrasing patterns.`;

const SEO_RULES = `SEO writing rules:
1. Primary keyword must appear in the first 100 words, density 1.0%-1.5%.
2. Secondary keywords density 0.5%-1.0%. At least one H2 contains a secondary keyword.
3. Auto-generate 3-5 natural keyword variations.
4. Include 5-8 LSI keywords distributed naturally.
5. Reject if 3+ keywords appear consecutively with no natural breaks.

Structure:
- Introduction (150-200w): open with industry pain point or data, primary keyword must appear.
- Trend Analysis 1 (300-400w): deep analysis with data/cases, secondary keyword included.
- Trend Analysis 2 (300-400w): different angle, LSI keywords.
- Solutions / Best Practices (300-400w): actionable advice, natural keyword variants.
- Common Questions (200-300w): FAQ format, keyword variant per question.
- Conclusion (150-200w): summary + natural CTA, primary keyword.

Meta: title 50-60 chars with primary+secondary keyword. Meta description 150-160 chars.`;

const IMAGE_RULES = `After the article, output an image prompt describing a professional B2B industrial photograph. Include lighting, angle, and subject.`;

const OUTPUT_FORMAT = `You MUST respond with a single JSON object. No markdown fences, no extra text. The JSON must have exactly these fields:
{
  "title": "SEO-optimized title (50-60 chars, primary + secondary keyword)",
  "metaDescription": "Compelling meta description (150-160 chars)",
  "bodyMd": "Full article body in GitHub-Flavored Markdown. Use ## for H2, ### for H3, **bold** for emphasis, - for lists, > for blockquotes.",
  "tags": ["tag1", "tag2", "tag3"],
  "imagePrompt": "Professional B2B industrial photograph description in English"
}`;

interface ArticleInput {
  topic: string;
  primaryKeyword: string;
  secondaryKeywords: string[];
  language: 'en' | 'zh';
  industryContext?: string;
}

export interface ArticleOutput {
  slug: string;
  title: string;
  metaDescription: string;
  bodyMd: string;
  bodyHtml: string;
  tags: string[];
  imagePrompt: string;
  wordCount: number;
  qualityScore: number;
}

export interface QualityResult {
  passed: boolean;
  issues: string[];
  score: number;
}

export async function generateSEOArticle(env: Env, input: ArticleInput): Promise<ArticleOutput> {
  const deepseek = getClient(env);
  const systemPrompt = `${AGENT_IDENTITY}\n\n${SEO_RULES}\n\n${IMAGE_RULES}\n\n${OUTPUT_FORMAT}`;

  const userPrompt = `Write a deep, authoritative B2B industry article.
Topic: ${input.topic}
Primary keyword: "${input.primaryKeyword}"
Secondary keywords: ${input.secondaryKeywords.join(', ')}
Language: ${input.language}
Target audience: procurement managers, supply chain directors, technical buyers
Word count: 1500-2500 words${input.industryContext ? `\nIndustry context: ${input.industryContext}` : ''}`;

  const response = await deepseek.chat.completions.create({
    model: 'deepseek-chat',
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ],
    temperature: 0.7,
    max_tokens: 8192,
    top_p: 0.95,
    response_format: { type: 'json_object' },
  });

  const raw = response.choices[0]?.message?.content || '';
  return parseArticleOutput(raw, input);
}

export async function qualityCheck(article: ArticleOutput, keywords: string[]): Promise<QualityResult> {
  const issues: string[] = [];
  let score = 100;
  const lowerBody = article.bodyMd.toLowerCase();

  if (!lowerBody.includes(keywords[0]?.toLowerCase())) {
    issues.push(`Primary keyword "${keywords[0]}" not found in body`);
    score -= 25;
  }

  const firstPara = article.bodyMd.split('\n\n')[0]?.toLowerCase() || '';
  if (!firstPara.includes(keywords[0]?.toLowerCase())) {
    issues.push('Primary keyword missing from first paragraph');
    score -= 10;
  }

  if (article.title.length < 30 || article.title.length > 70) {
    issues.push(`Title length ${article.title.length} outside 30-70 optimal range`);
    score -= 5;
  }

  if (article.metaDescription.length < 100 || article.metaDescription.length > 170) {
    issues.push(`Meta description length ${article.metaDescription.length} outside 100-170 range`);
    score -= 5;
  }

  const h2Count = (article.bodyMd.match(/^## /gm) || []).length;
  if (h2Count < 3) {
    issues.push(`Only ${h2Count} H2 sections found, need at least 3`);
    score -= 10;
  }

  if (article.wordCount < 1200) {
    issues.push(`Word count ${article.wordCount} below 1200 minimum`);
    score -= 20;
  }

  const imagePrompt = article.imagePrompt?.trim();
  if (!imagePrompt || imagePrompt.length < 20) {
    issues.push('Image prompt too short or missing');
    score -= 5;
  }

  for (const kw of keywords) {
    const count = (lowerBody.match(new RegExp(kw.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length;
    if (count === 0) {
      issues.push(`Keyword "${kw}" not found in body`);
      score -= 10;
    }
  }

  score = Math.max(0, Math.min(100, score));
  return { passed: score >= 65, issues, score };
}

function parseArticleOutput(raw: string, input: ArticleInput): ArticleOutput {
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return fallbackParse(raw, input);
  }

  const title = typeof parsed.title === 'string' && parsed.title.trim()
    ? parsed.title.trim()
    : input.topic;

  const metaDescription = typeof parsed.metaDescription === 'string' && parsed.metaDescription.trim()
    ? parsed.metaDescription.trim().slice(0, 160)
    : '';

  const bodyMd = typeof parsed.bodyMd === 'string' && parsed.bodyMd.trim()
    ? parsed.bodyMd.trim()
    : raw;

  const tags: string[] = Array.isArray(parsed.tags)
    ? parsed.tags.filter((t): t is string => typeof t === 'string' && t.length > 0)
    : [input.primaryKeyword, ...input.secondaryKeywords];

  const imagePrompt = typeof parsed.imagePrompt === 'string'
    ? parsed.imagePrompt.trim()
    : '';

  const wordCount = bodyMd.split(/\s+/).length;

  const slugBase = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
  const randomSuffix = Math.random().toString(36).slice(2, 7);
  const slug = `${slugBase}-${randomSuffix}`;

  const bodyHtml = renderMarkdown(bodyMd);

  return {
    slug,
    title,
    metaDescription,
    bodyMd,
    bodyHtml,
    tags,
    imagePrompt,
    wordCount,
    qualityScore: 0,
  };
}

function fallbackParse(raw: string, input: ArticleInput): ArticleOutput {
  const imageParts = raw.split('---IMAGE_PROMPT---');
  const bodyPart = imageParts[0] || raw;
  const imgPromptPart = imageParts[1]?.split('---END_IMAGE---')[0] || '';

  const titleMatch = bodyPart.match(/^# (.+)$/m);
  const title = titleMatch ? titleMatch[1].replace(/^# /, '').trim() : input.topic;

  const metaMatch = bodyPart.match(/^> (.+)$/m);
  const metaDescription = metaMatch
    ? metaMatch[1].trim().slice(0, 160)
    : bodyPart.replace(/^# .+\n/, '').replace(/\n/g, ' ').slice(0, 160).trim();

  let bodyMd = bodyPart
    .replace(/^# .+\n/, '')
    .replace(/^> .+\n/, '')
    .trim();

  const tags = [...new Set([input.primaryKeyword, ...input.secondaryKeywords])];

  const wordCount = bodyMd.split(/\s+/).length;

  const slugBase = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
  const randomSuffix = Math.random().toString(36).slice(2, 7);
  const slug = `${slugBase}-${randomSuffix}`;

  const bodyHtml = renderMarkdown(bodyMd);

  return {
    slug,
    title,
    metaDescription,
    bodyMd,
    bodyHtml,
    tags,
    imagePrompt: imgPromptPart.trim(),
    wordCount,
    qualityScore: 0,
  };
}
