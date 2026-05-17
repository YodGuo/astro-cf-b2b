import { useState, useEffect } from 'preact/hooks';

type Tab = 'overview' | 'keywords' | 'content' | 'ai' | 'technical';

interface KpiTotals {
  total_clicks: number;
  total_impressions: number;
  avg_ctr: number;
  avg_position: number;
  keyword_count: number;
}

interface PageItem {
  url: string;
  clicks: number;
  impressions: number;
  position: number;
  ctr: number;
}

interface KeywordItem {
  keyword: string;
  url: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
  positionChange7d: number;
  lastUpdated: string;
}

interface ArticleItem {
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

interface AiStats {
  overall: {
    total: number;
    ai_count: number;
    manual_count: number;
    ai_avg_score: number | null;
    manual_avg_score: number | null;
  };
  monthly: { month: string; ai_count: number; manual_count: number }[];
  topAi: { slug: string; title: string; qualityScore: number | null; publishedAt: string }[];
  qualityDistribution: { excellent: number; good: number; needs_improvement: number };
}

interface TechnicalHealth {
  health: {
    totalPages: number;
    indexedPages: number;
    keywordCount: number;
    aiArticles: number;
    indexRate: number;
  };
  onPageIssues: { slug: string; title: string; issues: string[] }[];
}

interface GscStatus {
  configured: boolean;
  siteUrl: string | null;
  keywordCount: number;
  pageCount: number;
}

const TABS: { key: Tab; label: string }[] = [
  { key: 'overview', label: 'Overview' },
  { key: 'keywords', label: 'Keywords' },
  { key: 'content', label: 'Content' },
  { key: 'ai', label: 'AI Content' },
  { key: 'technical', label: 'Technical' },
];

function KpiCard({ label, value, unit }: { label: string; value: string | number; unit?: string }) {
  return (
    <div class="bg-white rounded-lg border border-gray-100 p-4">
      <div class="text-xs text-gray-400 mb-1">{label}</div>
      <div class="text-2xl font-bold text-gray-800">
        {value}
        {unit && <span class="text-sm font-normal text-gray-400 ml-1">{unit}</span>}
      </div>
    </div>
  );
}

function formatUrl(url: string): string {
  try {
    const u = new URL(url);
    return u.pathname || url;
  } catch {
    return url.replace(/\/$/, '') || '/';
  }
}

function scoreBadgeClass(score: number | null): string {
  if (score === null) return 'bg-gray-50 text-gray-500';
  if (score >= 85) return 'bg-green-50 text-green-700';
  if (score >= 65) return 'bg-amber-50 text-amber-700';
  return 'bg-red-50 text-red-600';
}

export default function SEODashboard() {
  const [tab, setTab] = useState<Tab>('overview');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Overview
  const [totals, setTotals] = useState<KpiTotals | null>(null);
  const [topPages, setTopPages] = useState<PageItem[]>([]);
  const [topKeywords, setTopKeywords] = useState<KeywordItem[]>([]);
  const [lastSync, setLastSync] = useState<string | null>(null);

  // Keywords
  const [keywords, setKeywords] = useState<KeywordItem[]>([]);
  const [kwTotal, setKwTotal] = useState(0);
  const [kwSort, setKwSort] = useState('impressions');
  const [kwOrder, setKwOrder] = useState('desc');
  const [kwFilter, setKwFilter] = useState('');
  const [kwPage, setKwPage] = useState(0);
  const [rankingGroups, setRankingGroups] = useState({ top3: 0, top10: 0, top30: 0, other: 0 });

  // Content
  const [articles, setArticles] = useState<ArticleItem[]>([]);

  // AI Stats
  const [aiStats, setAiStats] = useState<AiStats | null>(null);

  // Technical
  const [technical, setTechnical] = useState<TechnicalHealth | null>(null);

  // GSC
  const [gscStatus, setGscStatus] = useState<GscStatus | null>(null);
  const [syncing, setSyncing] = useState(false);

  async function api(path: string): Promise<any> {
    const res = await fetch(`/api/admin/seo${path}`, { credentials: 'include' });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `HTTP ${res.status}`);
    }
    return res.json();
  }

  async function loadOverview() {
    setLoading(true);
    setError(null);
    try {
      const data = await api('/overview');
      setTotals(data.totals);
      setTopPages(data.topPages);
      setTopKeywords(data.topKeywords);
      setLastSync(data.lastSync);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }

  async function loadKeywords() {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        sort: kwSort,
        order: kwOrder,
        q: kwFilter,
        limit: '50',
        offset: String(kwPage * 50),
      });
      const res = await fetch(`/api/admin/seo/keywords?${params}`, { credentials: 'include' });
      const data = await res.json();
      setKeywords(data.entries);
      setKwTotal(data.total);
      setRankingGroups(data.rankingGroups);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }

  async function loadContent() {
    setLoading(true);
    setError(null);
    try {
      const data = await api('/content');
      setArticles(data.articles);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }

  async function loadAiStats() {
    setLoading(true);
    setError(null);
    try {
      const data = await api('/ai-stats');
      setAiStats(data);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }

  async function loadTechnical() {
    setLoading(true);
    setError(null);
    try {
      const data = await api('/technical');
      setTechnical(data);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }

  async function loadGscStatus() {
    try {
      const res = await fetch('/api/admin/gsc/status', { credentials: 'include' });
      const data = await res.json();
      setGscStatus(data);
    } catch { /* optional */ }
  }

  async function syncGsc() {
    setSyncing(true);
    try {
      const res = await fetch('/api/admin/gsc/sync', { method: 'POST', credentials: 'include' });
      const data = await res.json();
      if (data.success) {
        loadOverview();
        loadGscStatus();
      }
    } catch { /* errors shown via overview */ }
    finally {
      setSyncing(false);
    }
  }

  useEffect(() => {
    loadGscStatus();
  }, []);

  useEffect(() => {
    switch (tab) {
      case 'overview': loadOverview(); break;
      case 'keywords': loadKeywords(); break;
      case 'content': loadContent(); break;
      case 'ai': loadAiStats(); break;
      case 'technical': loadTechnical(); break;
    }
  }, [tab, kwSort, kwOrder, kwFilter, kwPage]);

  function handleSort(column: string) {
    if (kwSort === column) {
      setKwOrder(kwOrder === 'desc' ? 'asc' : 'desc');
    } else {
      setKwSort(column);
      setKwOrder('desc');
    }
    setKwPage(0);
  }

  function sortIcon(column: string) {
    if (kwSort !== column) return '↕';
    return kwOrder === 'desc' ? '↓' : '↑';
  }

  return (
    <div class="space-y-5">
      <div class="flex items-center justify-between">
        <div class="flex gap-1 bg-gray-100 rounded-lg p-1">
          {TABS.map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              class={`px-4 py-1.5 text-sm rounded-md transition ${tab === t.key ? 'bg-white shadow-sm text-gray-800 font-medium' : 'text-gray-500 hover:text-gray-700'}`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'overview' && gscStatus?.configured && (
          <button
            onClick={syncGsc}
            disabled={syncing}
            class="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm hover:bg-blue-700 disabled:opacity-50"
          >
            {syncing ? 'Syncing...' : 'Sync GSC Data'}
          </button>
        )}
      </div>

      {error && (
        <div class="bg-red-50 border border-red-100 text-red-600 text-sm rounded-lg p-4">{error}</div>
      )}

      {loading && (
        <div class="text-center text-gray-400 text-sm py-12">Loading...</div>
      )}

      {/* ── Overview ── */}
      {!loading && tab === 'overview' && totals && (
        <div class="space-y-5">
          <div class="grid grid-cols-5 gap-4">
            <KpiCard label="Total Clicks" value={totals.total_clicks.toLocaleString()} />
            <KpiCard label="Impressions" value={totals.total_impressions.toLocaleString()} />
            <KpiCard label="Avg CTR" value={totals.avg_ctr} unit="%" />
            <KpiCard label="Avg Position" value={totals.avg_position} />
            <KpiCard label="Keywords" value={totals.keyword_count.toLocaleString()} />
          </div>

          {lastSync && (
            <p class="text-xs text-gray-400">
              Last synced: {new Date(lastSync).toLocaleString()}
            </p>
          )}

          {gscStatus && !gscStatus.configured && (
            <div class="bg-amber-50 border border-amber-100 text-amber-700 text-sm rounded-lg p-4">
              GSC integration not configured. Set GSC_CLIENT_EMAIL, GSC_PRIVATE_KEY, and GSC_SITE_URL in environment variables.
            </div>
          )}

          <div class="grid grid-cols-2 gap-5">
            <div class="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
              <h3 class="text-sm font-semibold text-gray-700 mb-3">Top 10 Pages</h3>
              <table class="w-full text-xs">
                <thead>
                  <tr class="text-gray-400 border-b border-gray-100">
                    <th class="text-left py-2">URL</th>
                    <th class="text-right py-2">Clicks</th>
                    <th class="text-right py-2">Impr.</th>
                    <th class="text-right py-2">Pos.</th>
                    <th class="text-right py-2">CTR</th>
                  </tr>
                </thead>
                <tbody>
                  {topPages.map((p, i) => (
                    <tr key={i} class="border-b border-gray-50">
                      <td class="py-2 text-gray-600 truncate max-w-[200px]">{formatUrl(p.url)}</td>
                      <td class="text-right py-2 font-medium">{p.clicks}</td>
                      <td class="text-right py-2">{p.impressions}</td>
                      <td class="text-right py-2">{p.position.toFixed(1)}</td>
                      <td class="text-right py-2">{p.ctr.toFixed(1)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div class="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
              <h3 class="text-sm font-semibold text-gray-700 mb-3">Top 10 Keywords</h3>
              <table class="w-full text-xs">
                <thead>
                  <tr class="text-gray-400 border-b border-gray-100">
                    <th class="text-left py-2">Keyword</th>
                    <th class="text-right py-2">Clicks</th>
                    <th class="text-right py-2">Impr.</th>
                    <th class="text-right py-2">Pos.</th>
                    <th class="text-right py-2">CTR</th>
                  </tr>
                </thead>
                <tbody>
                  {topKeywords.map((k, i) => (
                    <tr key={i} class="border-b border-gray-50">
                      <td class="py-2 text-gray-600 truncate max-w-[200px]">{k.keyword}</td>
                      <td class="text-right py-2 font-medium">{k.clicks}</td>
                      <td class="text-right py-2">{k.impressions}</td>
                      <td class="text-right py-2">{k.position.toFixed(1)}</td>
                      <td class="text-right py-2">{k.ctr.toFixed(1)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ── Keywords ── */}
      {!loading && tab === 'keywords' && (
        <div class="space-y-4">
          <div class="grid grid-cols-4 gap-3">
            <KpiCard label="Top 3" value={rankingGroups.top3} />
            <KpiCard label="Top 10" value={rankingGroups.top10} />
            <KpiCard label="Top 30" value={rankingGroups.top30} />
            <KpiCard label="Other" value={rankingGroups.other} />
          </div>

          <div class="flex items-center gap-3">
            <input
              class="border border-gray-200 rounded-md px-3 py-2 text-sm w-64"
              placeholder="Filter keywords..."
              value={kwFilter}
              onInput={(e) => { setKwFilter((e.target as HTMLInputElement).value); setKwPage(0); }}
            />
            <span class="text-xs text-gray-400">{kwTotal} keywords total</span>
          </div>

          <div class="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
            <table class="w-full text-xs">
              <thead>
                <tr class="text-gray-400 bg-gray-50 border-b border-gray-100">
                  <th class="text-left py-2.5 px-3 cursor-pointer hover:text-gray-600" onClick={() => handleSort('keyword')}>Keyword {sortIcon('keyword')}</th>
                  <th class="text-right py-2.5 px-3 cursor-pointer hover:text-gray-600" onClick={() => handleSort('clicks')}>Clicks {sortIcon('clicks')}</th>
                  <th class="text-right py-2.5 px-3 cursor-pointer hover:text-gray-600" onClick={() => handleSort('impressions')}>Impr. {sortIcon('impressions')}</th>
                  <th class="text-right py-2.5 px-3 cursor-pointer hover:text-gray-600" onClick={() => handleSort('ctr')}>CTR {sortIcon('ctr')}</th>
                  <th class="text-right py-2.5 px-3 cursor-pointer hover:text-gray-600" onClick={() => handleSort('position')}>Pos. {sortIcon('position')}</th>
                  <th class="text-right py-2.5 px-3">Δ7d</th>
                </tr>
              </thead>
              <tbody>
                {keywords.map((k, i) => (
                  <tr key={i} class="border-b border-gray-50 hover:bg-gray-50">
                    <td class="py-2.5 px-3 text-gray-700 truncate max-w-[220px]">{k.keyword}</td>
                    <td class="text-right py-2.5 px-3 font-medium">{k.clicks}</td>
                    <td class="text-right py-2.5 px-3">{k.impressions}</td>
                    <td class="text-right py-2.5 px-3">{k.ctr.toFixed(1)}%</td>
                    <td class="text-right py-2.5 px-3">{k.position.toFixed(1)}</td>
                    <td class={`text-right py-2.5 px-3 ${k.positionChange7d > 0 ? 'text-red-500' : k.positionChange7d < 0 ? 'text-green-500' : 'text-gray-400'}`}>
                      {k.positionChange7d > 0 ? `+${k.positionChange7d.toFixed(1)}` : k.positionChange7d.toFixed(1)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div class="flex justify-between items-center text-xs text-gray-400">
            <button
              onClick={() => setKwPage(Math.max(0, kwPage - 1))}
              disabled={kwPage === 0}
              class="px-3 py-1.5 border border-gray-200 rounded-md disabled:opacity-30"
            >
              Previous
            </button>
            <span>Page {kwPage + 1} ({keywords.length} of {kwTotal})</span>
            <button
              onClick={() => setKwPage(kwPage + 1)}
              disabled={(kwPage + 1) * 50 >= kwTotal}
              class="px-3 py-1.5 border border-gray-200 rounded-md disabled:opacity-30"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* ── Content ── */}
      {!loading && tab === 'content' && (
        <div class="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
          <table class="w-full text-xs">
            <thead>
              <tr class="text-gray-400 bg-gray-50 border-b border-gray-100">
                <th class="text-left py-2.5 px-3">Article</th>
                <th class="text-center py-2.5 px-3">Source</th>
                <th class="text-center py-2.5 px-3">Quality</th>
                <th class="text-right py-2.5 px-3">Clicks</th>
                <th class="text-right py-2.5 px-3">Impr.</th>
                <th class="text-right py-2.5 px-3">Pos.</th>
                <th class="text-left py-2.5 px-3">Published</th>
              </tr>
            </thead>
            <tbody>
              {articles.map((a) => (
                <tr key={a.slug} class="border-b border-gray-50 hover:bg-gray-50">
                  <td class="py-2.5 px-3">
                    <a href={`/news/${a.slug}`} target="_blank" class="text-blue-600 hover:underline font-medium truncate block max-w-[300px]">
                      {a.title}
                    </a>
                  </td>
                  <td class="text-center py-2.5 px-3">
                    <span class={`text-xs px-2 py-0.5 rounded ${a.source === 'ai' ? 'bg-purple-50 text-purple-600' : 'bg-gray-50 text-gray-500'}`}>
                      {a.source === 'ai' ? 'AI' : 'Manual'}
                    </span>
                  </td>
                  <td class="text-center py-2.5 px-3">
                    {a.qualityScore !== null && (
                      <span class={`text-xs px-2 py-0.5 rounded ${scoreBadgeClass(a.qualityScore)}`}>
                        {a.qualityScore}
                      </span>
                    )}
                  </td>
                  <td class="text-right py-2.5 px-3 font-medium">{a.clicks}</td>
                  <td class="text-right py-2.5 px-3">{a.impressions}</td>
                  <td class="text-right py-2.5 px-3">{a.position.toFixed(1)}</td>
                  <td class="text-left py-2.5 px-3 text-gray-400">{a.publishedAt?.slice(0, 10)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* ── AI Content ── */}
      {!loading && tab === 'ai' && aiStats && (
        <div class="space-y-5">
          <div class="grid grid-cols-4 gap-3">
            <KpiCard label="AI Articles" value={aiStats.overall.ai_count} />
            <KpiCard label="Manual Articles" value={aiStats.overall.manual_count} />
            <KpiCard label="Avg AI Score" value={aiStats.overall.ai_avg_score ?? '-'} />
            <KpiCard label="Avg Manual Score" value={aiStats.overall.manual_avg_score ?? '-'} />
          </div>

          <div class="grid grid-cols-2 gap-5">
            <div class="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
              <h3 class="text-sm font-semibold text-gray-700 mb-3">Quality Distribution (AI)</h3>
              <div class="space-y-3">
                <div class="flex justify-between text-xs">
                  <span class="text-gray-500">Excellent (≥85)</span>
                  <span class="font-medium text-green-600">{aiStats.qualityDistribution.excellent}</span>
                </div>
                <div class="w-full bg-gray-100 rounded-full h-2">
                  <div class="bg-green-500 h-2 rounded-full" style={`width:${aiStats.qualityDistribution.excellent / Math.max(aiStats.overall.ai_count, 1) * 100}%`} />
                </div>
                <div class="flex justify-between text-xs">
                  <span class="text-gray-500">Good (65-84)</span>
                  <span class="font-medium text-amber-600">{aiStats.qualityDistribution.good}</span>
                </div>
                <div class="w-full bg-gray-100 rounded-full h-2">
                  <div class="bg-amber-500 h-2 rounded-full" style={`width:${aiStats.qualityDistribution.good / Math.max(aiStats.overall.ai_count, 1) * 100}%`} />
                </div>
                <div class="flex justify-between text-xs">
                  <span class="text-gray-500">Needs Improvement (&lt;65)</span>
                  <span class="font-medium text-red-600">{aiStats.qualityDistribution.needs_improvement}</span>
                </div>
                <div class="w-full bg-gray-100 rounded-full h-2">
                  <div class="bg-red-500 h-2 rounded-full" style={`width:${aiStats.qualityDistribution.needs_improvement / Math.max(aiStats.overall.ai_count, 1) * 100}%`} />
                </div>
              </div>
            </div>

            <div class="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
              <h3 class="text-sm font-semibold text-gray-700 mb-3">Top AI Articles</h3>
              <table class="w-full text-xs">
                <thead>
                  <tr class="text-gray-400 border-b border-gray-100">
                    <th class="text-left py-2">Title</th>
                    <th class="text-right py-2">Score</th>
                  </tr>
                </thead>
                <tbody>
                  {aiStats.topAi.map((a, i) => (
                    <tr key={i} class="border-b border-gray-50">
                      <td class="py-2 text-gray-600 truncate max-w-[250px]">{a.title}</td>
                      <td class="text-right py-2">
                        <span class={`text-xs px-2 py-0.5 rounded ${scoreBadgeClass(a.qualityScore)}`}>
                          {a.qualityScore}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div class="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
            <h3 class="text-sm font-semibold text-gray-700 mb-3">Monthly Trend</h3>
            <table class="w-full text-xs">
              <thead>
                <tr class="text-gray-400 border-b border-gray-100">
                  <th class="text-left py-2">Month</th>
                  <th class="text-right py-2">AI</th>
                  <th class="text-right py-2">Manual</th>
                  <th class="text-right py-2">Total</th>
                </tr>
              </thead>
              <tbody>
                {aiStats.monthly.map((m) => (
                  <tr key={m.month} class="border-b border-gray-50">
                    <td class="py-2 text-gray-600">{m.month}</td>
                    <td class="text-right py-2 text-purple-600 font-medium">{m.ai_count}</td>
                    <td class="text-right py-2 text-gray-500">{m.manual_count}</td>
                    <td class="text-right py-2 font-medium">{m.ai_count + m.manual_count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── Technical ── */}
      {!loading && tab === 'technical' && technical && (
        <div class="space-y-5">
          <div class="grid grid-cols-4 gap-3">
            <KpiCard label="Published Pages" value={technical.health.totalPages} />
            <KpiCard label="Indexed in GSC" value={technical.health.indexedPages} />
            <KpiCard label="Index Rate" value={technical.health.indexRate} unit="%" />
            <KpiCard label="AI Articles" value={technical.health.aiArticles} />
          </div>

          {technical.onPageIssues.length > 0 && (
            <div class="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
              <h3 class="text-sm font-semibold text-gray-700 mb-3">On-Page Issues</h3>
              <table class="w-full text-xs">
                <thead>
                  <tr class="text-gray-400 border-b border-gray-100">
                    <th class="text-left py-2">Article</th>
                    <th class="text-left py-2">Issues</th>
                  </tr>
                </thead>
                <tbody>
                  {technical.onPageIssues.map((item, i) => (
                    <tr key={i} class="border-b border-gray-50">
                      <td class="py-2 text-gray-700">{item.title}</td>
                      <td class="py-2">
                        <div class="space-y-1">
                          {item.issues.map((iss, j) => (
                            <span key={j} class="inline-block bg-red-50 text-red-600 text-xs px-2 py-0.5 rounded mr-1">
                              {iss}
                            </span>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
