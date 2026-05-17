import { useState, useEffect } from 'preact/hooks';

interface Article {
  slug: string;
  title: string;
  excerpt: string | null;
  source: string;
  qualityScore: number | null;
  status: string;
  publishedAt: string;
  clicks: number;
  impressions: number;
  position: number;
}

interface ContentData {
  articles: Article[];
}

export default function ContentPerformance() {
  const [data, setData] = useState<ContentData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/admin/seo/content', { credentials: 'include' })
      .then(r => r.json())
      .then(setData)
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div class="text-sm text-gray-400 p-4">Loading content performance...</div>;
  if (!data) return <div class="text-sm text-red-500 p-4">Failed to load content data</div>;

  const totalClicks = data.articles.reduce((s, a) => s + a.clicks, 0);
  const totalImpr = data.articles.reduce((s, a) => s + a.impressions, 0);
  const aiArticles = data.articles.filter(a => a.source === 'ai');
  const manualArticles = data.articles.filter(a => a.source === 'manual');
  const aiAvgClicks = aiArticles.length ? Math.round(aiArticles.reduce((s, a) => s + a.clicks, 0) / aiArticles.length) : 0;
  const manualAvgClicks = manualArticles.length ? Math.round(manualArticles.reduce((s, a) => s + a.clicks, 0) / manualArticles.length) : 0;

  return (
    <div class="space-y-6">
      <div>
        <h3 class="text-lg font-semibold text-gray-800">Content Performance</h3>
        <p class="text-xs text-gray-400 mt-1">Published article traffic from GSC data</p>
      </div>

      <div class="grid grid-cols-4 gap-4">
        <div class="bg-white rounded-xl border border-gray-100 shadow-sm p-4 text-center">
          <div class="text-2xl font-bold text-gray-800">{data.articles.length}</div>
          <div class="text-[10px] text-gray-400 mt-1">Articles</div>
        </div>
        <div class="bg-white rounded-xl border border-gray-100 shadow-sm p-4 text-center">
          <div class="text-2xl font-bold text-blue-600">{totalImpr.toLocaleString()}</div>
          <div class="text-[10px] text-gray-400 mt-1">Total Impressions</div>
        </div>
        <div class="bg-white rounded-xl border border-gray-100 shadow-sm p-4 text-center">
          <div class="text-2xl font-bold text-blue-600">{aiAvgClicks}</div>
          <div class="text-[10px] text-gray-400 mt-1">Avg Clicks (AI)</div>
        </div>
        <div class="bg-white rounded-xl border border-gray-100 shadow-sm p-4 text-center">
          <div class="text-2xl font-bold text-blue-600">{manualAvgClicks}</div>
          <div class="text-[10px] text-gray-400 mt-1">Avg Clicks (Manual)</div>
        </div>
      </div>

      <div class="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        <table class="w-full text-xs">
          <thead>
            <tr class="text-gray-400 bg-gray-50">
              <th class="text-left py-2 px-3 font-medium">Title</th>
              <th class="text-center py-2 px-3 font-medium w-16">Source</th>
              <th class="text-right py-2 px-3 font-medium w-16">Score</th>
              <th class="text-right py-2 px-3 font-medium w-16">Clicks</th>
              <th class="text-right py-2 px-3 font-medium w-20">Impr.</th>
              <th class="text-right py-2 px-3 font-medium w-16">Pos.</th>
            </tr>
          </thead>
          <tbody>
            {data.articles.map((a, i) => (
              <tr key={i} class="border-b border-gray-50 hover:bg-gray-50">
                <td class="py-2 px-3 text-gray-700 max-w-[300px] truncate" title={a.title}>
                  <a href={`/admin/cms/news/${a.slug}/edit`} class="hover:text-blue-600">{a.title}</a>
                </td>
                <td class="py-2 px-3 text-center">
                  <span class={`inline-block px-1.5 py-0.5 rounded text-[10px] font-medium ${a.source === 'ai' ? 'bg-purple-50 text-purple-600' : 'bg-gray-100 text-gray-600'}`}>{a.source === 'ai' ? 'AI' : 'Manual'}</span>
                </td>
                <td class="py-2 px-3 text-right text-gray-500">{a.qualityScore ?? '-'}</td>
                <td class="py-2 px-3 text-right text-gray-700 font-medium">{a.clicks}</td>
                <td class="py-2 px-3 text-right text-gray-500">{a.impressions.toLocaleString()}</td>
                <td class="py-2 px-3 text-right text-gray-600">{a.position.toFixed(1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
