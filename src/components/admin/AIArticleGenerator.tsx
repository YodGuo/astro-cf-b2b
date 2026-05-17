import { useState } from 'preact/hooks';

interface QualityResult {
  passed: boolean;
  score: number;
  issues: string[];
}

interface GeneratedArticle {
  slug: string;
  title: string;
  wordCount: number;
  imagePrompt: string;
  quality: QualityResult;
}

export default function AIArticleGenerator() {
  const [topic, setTopic] = useState('');
  const [primaryKw, setPrimaryKw] = useState('');
  const [secondaryKws, setSecondaryKws] = useState('');
  const [language, setLanguage] = useState<'en' | 'zh'>('en');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<GeneratedArticle | null>(null);
  const [imageLoading, setImageLoading] = useState(false);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);

  async function generate(e: Event) {
    e.preventDefault();
    if (!topic.trim() || !primaryKw.trim()) return;
    setLoading(true);
    setError(null);
    setResult(null);
    setImageUrl(null);

    try {
      const res = await fetch('/api/admin/ai/generate-article', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: topic.trim(),
          primaryKeyword: primaryKw.trim(),
          secondaryKeywords: secondaryKws.split(',').map((s) => s.trim()).filter(Boolean),
          language,
        }),
      });

      const data = (await res.json()) as {
        success?: boolean;
        error?: string;
        article?: GeneratedArticle;
      };

      if (!res.ok || !data.success) {
        setError(data.error || `HTTP ${res.status}`);
        return;
      }

      setResult(data.article!);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }

  async function generateImage() {
    if (!result) return;
    setImageLoading(true);
    try {
      const res = await fetch('/api/admin/ai/generate-image', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug: result.slug, prompt: result.imagePrompt }),
      });
      const data = (await res.json()) as { success?: boolean; error?: string; imageUrl?: string };
      if (!res.ok || !data.success) throw new Error(data.error || `HTTP ${res.status}`);
      setImageUrl(data.imageUrl!);
    } catch (e) {
      setError(String(e));
    } finally {
      setImageLoading(false);
    }
  }

  async function publish() {
    if (!result) return;
    setPublishing(true);
    try {
      const res = await fetch('/api/admin/ai/publish', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug: result.slug }),
      });
      const data = (await res.json()) as { success?: boolean; error?: string };
      if (!res.ok || !data.success) throw new Error(data.error || `HTTP ${res.status}`);
      setResult((prev) => prev ? { ...prev } : null);
    } catch (e) {
      setError(String(e));
    } finally {
      setPublishing(false);
    }
  }

  return (
    <div class="space-y-6">
      <form onSubmit={generate} class="bg-white rounded-xl border border-gray-100 shadow-sm p-5 space-y-4 max-w-2xl">
        <h2 class="text-sm font-semibold text-gray-700">AI Article Generator</h2>
        <p class="text-xs text-gray-400">DeepSeek V3 will generate a professional SEO-optimized B2B industry article.</p>

        <label class="block">
          <span class="text-xs text-gray-500 mb-1 block">Article Topic *</span>
          <textarea
            class="w-full border border-gray-200 rounded-md px-3 py-2 text-sm"
            rows={2}
            placeholder="CNC machining trends for medical devices 2026"
            value={topic}
            onInput={(e) => setTopic((e.target as HTMLTextAreaElement).value)}
            required
          />
        </label>

        <div class="grid grid-cols-2 gap-4">
          <label class="block">
            <span class="text-xs text-gray-500 mb-1 block">Primary Keyword *</span>
            <input
              class="w-full border border-gray-200 rounded-md px-3 py-2 text-sm"
              placeholder="precision CNC machining services"
              value={primaryKw}
              onInput={(e) => setPrimaryKw((e.target as HTMLInputElement).value)}
              required
            />
          </label>
          <label class="block">
            <span class="text-xs text-gray-500 mb-1 block">Secondary Keywords</span>
            <input
              class="w-full border border-gray-200 rounded-md px-3 py-2 text-sm"
              placeholder="medical device manufacturing, ISO 13485 machining (comma-separated)"
              value={secondaryKws}
              onInput={(e) => setSecondaryKws((e.target as HTMLInputElement).value)}
            />
          </label>
        </div>

        <div class="flex items-center gap-4">
          <label class="flex items-center gap-2 text-sm">
            <span class="text-gray-500">Language:</span>
            <select
              class="border border-gray-200 rounded-md px-3 py-1.5 text-sm"
              value={language}
              onChange={(e) => setLanguage((e.target as HTMLSelectElement).value as 'en' | 'zh')}
            >
              <option value="en">English</option>
              <option value="zh">中文</option>
            </select>
          </label>
          <button
            type="submit"
            disabled={loading}
            class="ml-auto bg-blue-600 text-white px-5 py-2 rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50"
          >
            {loading ? 'Generating...' : 'Generate Article'}
          </button>
        </div>
      </form>

      {error && (
        <div class="bg-red-50 border border-red-100 text-red-600 text-sm rounded-lg p-4">{error}</div>
      )}

      {result && (
        <div class="bg-white rounded-xl border border-gray-100 shadow-sm p-5 space-y-4 max-w-2xl">
          <div class="flex items-center justify-between">
            <h3 class="text-lg font-semibold text-gray-800">{result.title}</h3>
            <span class={`text-xs px-2 py-0.5 rounded ${result.quality.passed ? 'bg-green-50 text-green-700' : 'bg-amber-50 text-amber-700'}`}>
              Score: {result.quality.score}/100
            </span>
          </div>

          <div class="grid grid-cols-3 gap-3 text-center">
            <div class="bg-gray-50 rounded-lg p-3">
              <div class="text-lg font-bold text-blue-700">{result.wordCount}</div>
              <div class="text-[10px] text-gray-400">Words</div>
            </div>
            <div class="bg-gray-50 rounded-lg p-3">
              <div class="text-lg font-bold text-blue-700">{result.quality.passed ? '✓' : '✗'}</div>
              <div class="text-[10px] text-gray-400">Quality</div>
            </div>
            <div class="bg-gray-50 rounded-lg p-3">
              <div class="text-lg font-bold text-blue-700 font-mono text-xs truncate">{result.slug}</div>
              <div class="text-[10px] text-gray-400">Slug</div>
            </div>
          </div>

          {result.quality.issues.length > 0 && (
            <div class="bg-amber-50 border border-amber-100 rounded-lg p-3">
              <p class="text-xs font-medium text-amber-700 mb-1">Issues:</p>
              <ul class="text-xs text-amber-600 space-y-1">
                {result.quality.issues.map((iss, i) => (
                  <li key={i} class="list-disc ml-4">{iss}</li>
                ))}
              </ul>
            </div>
          )}

          {imageUrl && (
            <div>
              <img src={imageUrl} alt={result.title} class="w-full rounded-lg border border-gray-100" style="max-height:300px;object-fit:cover" />
            </div>
          )}

          <div class="flex gap-3">
            {!imageUrl && result.imagePrompt && (
              <button
                onClick={generateImage}
                disabled={imageLoading}
                class="border border-blue-300 text-blue-600 px-4 py-2 rounded-lg text-sm hover:bg-blue-50 disabled:opacity-50"
              >
                {imageLoading ? 'Generating...' : 'Generate Cover Image'}
              </button>
            )}
            <button
              onClick={publish}
              disabled={publishing}
              class="bg-green-600 text-white px-4 py-2 rounded-lg text-sm hover:bg-green-700 disabled:opacity-50"
            >
              {publishing ? 'Publishing...' : 'Publish'}
            </button>
            <a
              href={`/admin/cms/news/${result.slug}/edit`}
              class="border border-gray-200 text-gray-600 px-4 py-2 rounded-lg text-sm hover:border-gray-300"
            >
              Edit in CMS
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
