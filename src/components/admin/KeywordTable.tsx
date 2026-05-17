import { useState, useEffect } from 'preact/hooks';

interface KeywordEntry {
  keyword: string;
  url: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
  positionChange7d: number;
  lastUpdated: string;
}

interface KeywordData {
  entries: KeywordEntry[];
  total: number;
  rankingGroups: { top3: number; top10: number; top30: number; other: number };
  limit: number;
  offset: number;
}

export default function KeywordTable() {
  const [data, setData] = useState<KeywordData | null>(null);
  const [loading, setLoading] = useState(true);
  const [sort, setSort] = useState('impressions');
  const [order, setOrder] = useState<'desc' | 'asc'>('desc');
  const [filter, setFilter] = useState('');
  const [page, setPage] = useState(0);

  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams({
      sort, order, limit: '50', offset: String(page * 50),
    });
    if (filter) params.set('q', filter);
    fetch(`/api/admin/seo/keywords?${params}`, { credentials: 'include' })
      .then(r => r.json())
      .then(setData)
      .finally(() => setLoading(false));
  }, [sort, order, page, filter]);

  function toggleSort(col: string) {
    if (sort === col) {
      setOrder(prev => prev === 'desc' ? 'asc' : 'desc');
    } else {
      setSort(col);
      setOrder('desc');
    }
  }

  const sortIndicator = (col: string) =>
    sort === col ? (order === 'desc' ? ' ↓' : ' ↑') : '';

  return (
    <div class="space-y-4">
      <div class="flex items-center justify-between">
        <h3 class="text-lg font-semibold text-gray-800">Keyword Rankings</h3>
        <input
          class="border border-gray-200 rounded-md px-3 py-1.5 text-sm w-64"
          placeholder="Filter keywords..."
          value={filter}
          onInput={(e) => { setFilter((e.target as HTMLInputElement).value); setPage(0); }}
        />
      </div>

      {data?.rankingGroups && (
        <div class="grid grid-cols-4 gap-3">
          {[
            { label: 'Top 3', value: data.rankingGroups.top3, color: 'bg-green-50 text-green-700' },
            { label: 'Top 10', value: data.rankingGroups.top10, color: 'bg-blue-50 text-blue-700' },
            { label: 'Top 30', value: data.rankingGroups.top30, color: 'bg-amber-50 text-amber-700' },
            { label: '30+', value: data.rankingGroups.other, color: 'bg-gray-50 text-gray-600' },
          ].map(g => (
            <div key={g.label} class={`${g.color} rounded-lg p-3 text-center`}>
              <div class="text-lg font-bold">{g.value}</div>
              <div class="text-[10px] opacity-70">{g.label}</div>
            </div>
          ))}
        </div>
      )}

      <div class="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        {loading ? (
          <div class="text-sm text-gray-400 p-6">Loading...</div>
        ) : (
          <table class="w-full text-xs">
            <thead>
              <tr class="text-gray-400 bg-gray-50">
                <th class="text-left py-2 px-3 font-medium cursor-pointer hover:text-gray-600" onClick={() => toggleSort('keyword')}>Keyword{sortIndicator('keyword')}</th>
                <th class="text-right py-2 px-3 font-medium cursor-pointer hover:text-gray-600" onClick={() => toggleSort('clicks')}>Clicks{sortIndicator('clicks')}</th>
                <th class="text-right py-2 px-3 font-medium cursor-pointer hover:text-gray-600" onClick={() => toggleSort('impressions')}>Impressions{sortIndicator('impressions')}</th>
                <th class="text-right py-2 px-3 font-medium cursor-pointer hover:text-gray-600" onClick={() => toggleSort('ctr')}>CTR{sortIndicator('ctr')}</th>
                <th class="text-right py-2 px-3 font-medium cursor-pointer hover:text-gray-600" onClick={() => toggleSort('position')}>Position{sortIndicator('position')}</th>
                <th class="text-right py-2 px-3 font-medium">7d Change</th>
              </tr>
            </thead>
            <tbody>
              {(data?.entries ?? []).map((k, i) => (
                <tr key={i} class="border-b border-gray-50 hover:bg-gray-50">
                  <td class="py-2 px-3 text-gray-700 max-w-[250px] truncate" title={k.keyword}>{k.keyword}</td>
                  <td class="py-2 px-3 text-right text-gray-600">{k.clicks}</td>
                  <td class="py-2 px-3 text-right text-gray-500">{k.impressions.toLocaleString()}</td>
                  <td class="py-2 px-3 text-right text-gray-600">{k.ctr.toFixed(1)}%</td>
                  <td class={`py-2 px-3 text-right font-medium ${k.position <= 3 ? 'text-green-600' : k.position <= 10 ? 'text-blue-600' : 'text-gray-600'}`}>{k.position.toFixed(1)}</td>
                  <td class={`py-2 px-3 text-right ${k.positionChange7d > 0 ? 'text-red-500' : k.positionChange7d < 0 ? 'text-green-500' : 'text-gray-400'}`}>{k.positionChange7d > 0 ? `+${k.positionChange7d.toFixed(1)}` : k.positionChange7d.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {data && data.total > 50 && (
        <div class="flex items-center justify-between text-xs text-gray-500">
          <span>Showing {page * 50 + 1}-{Math.min((page + 1) * 50, data.total)} of {data.total}</span>
          <div class="flex gap-2">
            <button disabled={page === 0} onClick={() => setPage(p => p - 1)} class="border rounded px-3 py-1 hover:bg-gray-50 disabled:opacity-30">Prev</button>
            <button disabled={(page + 1) * 50 >= data.total} onClick={() => setPage(p => p + 1)} class="border rounded px-3 py-1 hover:bg-gray-50 disabled:opacity-30">Next</button>
          </div>
        </div>
      )}
    </div>
  );
}
