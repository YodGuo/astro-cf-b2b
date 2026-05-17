import { useState, useEffect } from 'preact/hooks';

interface Overall {
  total: number;
  ai_count: number;
  manual_count: number;
  ai_avg_score: number;
  manual_avg_score: number;
}

interface MonthlyPoint {
  month: string;
  ai_count: number;
  manual_count: number;
}

interface TopAi {
  slug: string;
  title: string;
  qualityScore: number | null;
  publishedAt: string;
}

interface QualityDist {
  excellent: number;
  good: number;
  needs_improvement: number;
}

interface AIStatsData {
  overall: Overall;
  monthly: MonthlyPoint[];
  topAi: TopAi[];
  qualityDistribution: QualityDist;
}

export default function AIContentStats() {
  const [data, setData] = useState<AIStatsData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/admin/seo/ai-stats', { credentials: 'include' })
      .then(r => r.json())
      .then(setData)
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div class="text-sm text-gray-400 p-4">Loading AI content stats...</div>;
  if (!data) return <div class="text-sm text-red-500 p-4">Failed to load AI stats</div>;

  const o = data.overall;
  const q = data.qualityDistribution;
  const aiPct = o.total ? Math.round((o.ai_count / o.total) * 100) : 0;

  const maxBar = Math.max(o.ai_count, o.manual_count, 1);

  return (
    <div class="space-y-6">
      <div>
        <h3 class="text-lg font-semibold text-gray-800">AI Content Statistics</h3>
        <p class="text-xs text-gray-400 mt-1">AI-generated vs manual content comparison</p>
      </div>

      <div class="grid grid-cols-4 gap-4">
        <div class="bg-white rounded-xl border border-gray-100 shadow-sm p-4 text-center">
          <div class="text-2xl font-bold text-purple-600">{o.ai_count}</div>
          <div class="text-[10px] text-gray-400 mt-1">AI Articles</div>
          <div class="text-[10px] text-gray-400">{aiPct}% of total</div>
        </div>
        <div class="bg-white rounded-xl border border-gray-100 shadow-sm p-4 text-center">
          <div class="text-2xl font-bold text-gray-600">{o.manual_count}</div>
          <div class="text-[10px] text-gray-400 mt-1">Manual Articles</div>
        </div>
        <div class="bg-white rounded-xl border border-gray-100 shadow-sm p-4 text-center">
          <div class="text-2xl font-bold text-purple-600">{o.ai_avg_score ?? '-'}</div>
          <div class="text-[10px] text-gray-400 mt-1">Avg AI Score</div>
        </div>
        <div class="bg-white rounded-xl border border-gray-100 shadow-sm p-4 text-center">
          <div class="text-2xl font-bold text-gray-600">{o.manual_avg_score ?? '-'}</div>
          <div class="text-[10px] text-gray-400 mt-1">Avg Manual Score</div>
        </div>
      </div>

      <div class="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
        <h4 class="text-sm font-semibold text-gray-700 mb-4">AI vs Manual (Bar Chart)</h4>
        <div class="flex items-end gap-3 h-32 mb-2">
          <div class="flex flex-col items-center gap-1 flex-1">
            <span class="text-xs text-gray-500">{o.ai_count}</span>
            <div class="w-full bg-purple-500 rounded-t" style={{ height: `${(o.ai_count / maxBar) * 100}%` }} />
            <span class="text-[10px] text-gray-400">AI</span>
          </div>
          <div class="flex flex-col items-center gap-1 flex-1">
            <span class="text-xs text-gray-500">{o.manual_count}</span>
            <div class="w-full bg-gray-400 rounded-t" style={{ height: `${(o.manual_count / maxBar) * 100}%` }} />
            <span class="text-[10px] text-gray-400">Manual</span>
          </div>
        </div>
      </div>

      <div class="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
        <h4 class="text-sm font-semibold text-gray-700 mb-3">Quality Score Distribution (AI)</h4>
        <div class="grid grid-cols-3 gap-3">
          <div class="bg-green-50 rounded-lg p-3 text-center">
            <div class="text-lg font-bold text-green-700">{q.excellent}</div>
            <div class="text-[10px] text-green-600">Excellent (≥85)</div>
          </div>
          <div class="bg-amber-50 rounded-lg p-3 text-center">
            <div class="text-lg font-bold text-amber-700">{q.good}</div>
            <div class="text-[10px] text-amber-600">Good (65-84)</div>
          </div>
          <div class="bg-red-50 rounded-lg p-3 text-center">
            <div class="text-lg font-bold text-red-700">{q.needs_improvement}</div>
            <div class="text-[10px] text-red-600">Needs Work (&lt;65)</div>
          </div>
        </div>
      </div>

      <div class="bg-white rounded-xl border border-gray-100 shadow-sm p-4">
        <h4 class="text-sm font-semibold text-gray-700 mb-3">Top AI Articles by Score</h4>
        <table class="w-full text-xs">
          <thead>
            <tr class="text-gray-400 border-b border-gray-50">
              <th class="text-left py-1.5 font-medium">Title</th>
              <th class="text-right py-1.5 font-medium">Score</th>
              <th class="text-right py-1.5 font-medium">Published</th>
            </tr>
          </thead>
          <tbody>
            {data.topAi.map((a, i) => (
              <tr key={i} class="border-b border-gray-50 hover:bg-gray-50">
                <td class="py-2 text-gray-700 max-w-[300px] truncate">
                  <a href={`/admin/cms/news/${a.slug}/edit`} class="hover:text-blue-600">{a.title}</a>
                </td>
                <td class="py-2 text-right text-gray-600 font-medium">{a.qualityScore ?? '-'}</td>
                <td class="py-2 text-right text-gray-400">{a.publishedAt?.slice(0, 10)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {data.monthly.length > 0 && (
        <div class="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
          <h4 class="text-sm font-semibold text-gray-700 mb-3">Monthly Content Trend</h4>
          <table class="w-full text-xs">
            <thead>
              <tr class="text-gray-400 border-b border-gray-50">
                <th class="text-left py-1.5 font-medium">Month</th>
                <th class="text-right py-1.5 font-medium">AI</th>
                <th class="text-right py-1.5 font-medium">Manual</th>
                <th class="text-right py-1.5 font-medium">Total</th>
              </tr>
            </thead>
            <tbody>
              {data.monthly.map((m, i) => (
                <tr key={i} class="border-b border-gray-50">
                  <td class="py-2 text-gray-600">{m.month}</td>
                  <td class="py-2 text-right text-purple-600">{m.ai_count}</td>
                  <td class="py-2 text-right text-gray-500">{m.manual_count}</td>
                  <td class="py-2 text-right text-gray-700 font-medium">{m.ai_count + m.manual_count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
