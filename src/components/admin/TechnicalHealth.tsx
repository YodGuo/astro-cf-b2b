import { useState, useEffect } from 'preact/hooks';

interface HealthData {
  totalPages: number;
  indexedPages: number;
  keywordCount: number;
  aiArticles: number;
  indexRate: number;
}

interface OnPageIssue {
  slug: string;
  title: string;
  issues: string[];
}

interface TechnicalData {
  health: HealthData;
  onPageIssues: OnPageIssue[];
}

export default function TechnicalHealth() {
  const [data, setData] = useState<TechnicalData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/admin/seo/technical', { credentials: 'include' })
      .then(r => r.json())
      .then(setData)
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div class="text-sm text-gray-400 p-4">Loading technical health...</div>;
  if (!data) return <div class="text-sm text-red-500 p-4">Failed to load technical data</div>;

  const { health } = data;
  const healthItems = [
    { label: 'Published Pages', value: health.totalPages, icon: '📄', status: 'info' },
    { label: 'Indexed in GSC', value: health.indexedPages, icon: '🔍', status: 'info' },
    { label: 'Keywords Tracked', value: health.keywordCount, icon: '🔑', status: 'info' },
    { label: 'AI Articles', value: health.aiArticles, icon: '🤖', status: 'info' },
  ];

  return (
    <div class="space-y-6">
      <div>
        <h3 class="text-lg font-semibold text-gray-800">Technical Health</h3>
        <p class="text-xs text-gray-400 mt-1">On-page SEO audit and indexability check</p>
      </div>

      <div class="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
        <h4 class="text-sm font-semibold text-gray-700 mb-4">Core Web Vitals & Indexability</h4>
        <div class="grid grid-cols-4 gap-4 mb-4">
          {healthItems.map(h => (
            <div key={h.label} class="bg-gray-50 rounded-lg p-3 text-center">
              <span class="text-lg">{h.icon}</span>
              <div class="text-xl font-bold text-gray-800 mt-1">{h.value}</div>
              <div class="text-[10px] text-gray-400">{h.label}</div>
            </div>
          ))}
        </div>

        <div class="bg-blue-50 border border-blue-100 rounded-lg p-4">
          <div class="flex items-center gap-3">
            <div class="text-2xl font-bold text-blue-700">{health.indexRate}%</div>
            <div>
              <div class="text-sm font-medium text-blue-700">Index Rate</div>
              <div class="text-xs text-blue-500">{health.indexedPages} of {health.totalPages} pages indexed in GSC</div>
            </div>
          </div>
          <div class="mt-3 bg-blue-200 rounded-full h-2">
            <div class="bg-blue-600 rounded-full h-2 transition-all" style={{ width: `${Math.min(100, health.indexRate)}%` }} />
          </div>
        </div>
      </div>

      <div class="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
        <h4 class="text-sm font-semibold text-gray-700 mb-3">On-Page SEO Issues</h4>
        {data.onPageIssues.length === 0 ? (
          <div class="text-xs text-green-600 bg-green-50 rounded-lg p-3">✓ No on-page SEO issues detected in recent articles</div>
        ) : (
          <table class="w-full text-xs">
            <thead>
              <tr class="text-gray-400 border-b border-gray-50">
                <th class="text-left py-1.5 font-medium">Article</th>
                <th class="text-left py-1.5 font-medium">Issues Found</th>
                <th class="text-right py-1.5 font-medium">Action</th>
              </tr>
            </thead>
            <tbody>
              {data.onPageIssues.map((item, i) => (
                <tr key={i} class="border-b border-gray-50">
                  <td class="py-2 text-gray-700 max-w-[200px] truncate">{item.title}</td>
                  <td class="py-2">
                    <div class="flex flex-wrap gap-1">
                      {item.issues.map((iss, j) => (
                        <span key={j} class="inline-block bg-amber-50 text-amber-700 text-[10px] px-1.5 py-0.5 rounded">{iss}</span>
                      ))}
                    </div>
                  </td>
                  <td class="py-2 text-right">
                    <a href={`/admin/cms/news/${item.slug}/edit`} class="text-blue-600 hover:text-blue-800 text-[11px]">Edit →</a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div class="grid grid-cols-3 gap-4">
        <div class="bg-white rounded-xl border border-gray-100 shadow-sm p-4">
          <h4 class="text-xs font-semibold text-gray-600 mb-2">On-Page Checklist</h4>
          <ul class="text-[11px] text-gray-500 space-y-1.5">
            <li class="flex items-center gap-2">
              <span class="text-green-500">✓</span> Title 50-60 chars
            </li>
            <li class="flex items-center gap-2">
              <span class="text-green-500">✓</span> Meta description 150-160 chars
            </li>
            <li class="flex items-center gap-2">
              <span class="text-green-500">✓</span> H1 per page
            </li>
            <li class="flex items-center gap-2">
              <span class="text-green-500">✓</span> Alt text on images
            </li>
            <li class="flex items-center gap-2">
              <span class="text-gray-400">○</span> Internal links ≥ 3
            </li>
            <li class="flex items-center gap-2">
              <span class="text-gray-400">○</span> Canonical URL set
            </li>
          </ul>
        </div>

        <div class="bg-white rounded-xl border border-gray-100 shadow-sm p-4">
          <h4 class="text-xs font-semibold text-gray-600 mb-2">Technical Checklist</h4>
          <ul class="text-[11px] text-gray-500 space-y-1.5">
            <li class="flex items-center gap-2">
              <span class="text-green-500">✓</span> HTTPS enforced
            </li>
            <li class="flex items-center gap-2">
              <span class="text-green-500">✓</span> Mobile responsive
            </li>
            <li class="flex items-center gap-2">
              <span class="text-green-500">✓</span> sitemap.xml generated
            </li>
            <li class="flex items-center gap-2">
              <span class="text-green-500">✓</span> robots.txt configured
            </li>
            <li class="flex items-center gap-2">
              <span class="text-gray-400">○</span> Core Web Vitals audit
            </li>
            <li class="flex items-center gap-2">
              <span class="text-gray-400">○</span> Structured data (JSON-LD)
            </li>
          </ul>
        </div>

        <div class="bg-white rounded-xl border border-gray-100 shadow-sm p-4">
          <h4 class="text-xs font-semibold text-gray-600 mb-2">Next Steps</h4>
          <ul class="text-[11px] text-gray-500 space-y-1.5">
            <li>1. Run Lighthouse audit</li>
            <li>2. Add structured data</li>
            <li>3. Build internal linking</li>
            <li>4. Monitor Core Web Vitals</li>
            <li>5. Check mobile usability</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
