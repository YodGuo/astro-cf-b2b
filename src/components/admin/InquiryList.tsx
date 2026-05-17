import { useEffect, useState } from 'preact/hooks';

interface Entry {
  id: number;
  customerEmail: string;
  customerName: string;
  status: string;
  createdAt: string;
  itemCount: number;
  productNames: string;
}

const STATUS_LABEL: Record<string, { label: string; dot: string }> = {
  new: { label: '新询盘', dot: '#3b82f6' },
  processing: { label: '处理中', dot: '#f59e0b' },
  quoted: { label: '已报价', dot: '#10b981' },
  closed: { label: '已关闭', dot: '#9ca3af' },
  spam: { label: '垃圾', dot: '#ef4444' },
};

export default function InquiryList() {
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(search), 300);
    return () => window.clearTimeout(t);
  }, [search]);

  useEffect(() => {
    setError(null);
    setEntries(null);
    const params = new URLSearchParams();
    if (statusFilter) params.set('status', statusFilter);
    if (debouncedSearch) params.set('q', debouncedSearch);
    fetch(`/api/admin/inquiries?${params}`, { credentials: 'include' })
      .then(async (res) => {
        if (!res.ok) {
          setError(`加载失败 (${res.status})`);
          return;
        }
        const data = (await res.json()) as { entries: Entry[] };
        setEntries(data.entries);
      })
      .catch((e) => setError(String(e)));
  }, [statusFilter, debouncedSearch]);

  return (
    <div class="space-y-4">
      <div class="flex justify-end">
        <a
          href="/api/admin/inquiries/export.csv"
          class="tech-btn-secondary text-[13px]"
        >
          <svg class="w-4 h-4 mr-1.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
            <polyline points="7 10 12 15 17 10"/>
            <line x1="12" x2="12" y1="15" y2="3"/>
          </svg>
          导出 CSV
        </a>
      </div>

      <div class="tech-card p-4 flex items-center gap-3">
        <div class="relative flex-1">
          <svg class="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="11" cy="11" r="8"/>
            <path d="m21 21-4.35-4.35"/>
          </svg>
          <input
            class="w-full border border-gray-200 rounded-lg pl-9 pr-3 py-2 text-[13px] focus:outline-none focus:border-gray-400 transition-colors"
            placeholder="搜索邮箱、姓名…"
            value={search}
            onInput={(e) => setSearch((e.target as HTMLInputElement).value)}
          />
        </div>
        <select
          class="border border-gray-200 rounded-lg px-3 py-2 text-[13px] focus:outline-none focus:border-gray-400 transition-colors bg-white"
          value={statusFilter}
          onChange={(e) => setStatusFilter((e.target as HTMLSelectElement).value)}
        >
          <option value="">全部状态</option>
          {Object.entries(STATUS_LABEL).map(([v, l]) => (
            <option value={v} key={v}>{l.label}</option>
          ))}
        </select>
      </div>

      <div class="tech-card overflow-hidden">
        <table class="w-full text-[13px]">
          <thead class="bg-gray-50/80 border-b border-gray-100 text-[11px] text-gray-400 uppercase tracking-wider">
            <tr>
              <th class="text-left p-3 pl-4 w-14 font-medium">编号</th>
              <th class="text-left p-3 font-medium">客户</th>
              <th class="text-left p-3 font-medium">询价产品</th>
              <th class="text-left p-3 w-20 font-medium">状态</th>
              <th class="text-left p-3 w-32 font-medium">创建时间</th>
              <th class="text-right p-3 pr-4 w-16 font-medium">操作</th>
            </tr>
          </thead>
          <tbody>
            {error && (
              <tr><td colSpan={6} class="p-6 text-center text-red-500">{error}</td></tr>
            )}
            {!error && entries === null && (
              <tr><td colSpan={6} class="p-6 text-center text-gray-400">加载中…</td></tr>
            )}
            {!error && entries?.length === 0 && (
              <tr><td colSpan={6} class="p-10 text-center text-gray-400">
                还没有询盘。等客户从前台 /inquiry 提交后会出现在这里。
              </td></tr>
            )}
            {entries?.map((e) => {
              const s = STATUS_LABEL[e.status] ?? { label: e.status, dot: '#9ca3af' };
              return (
                <tr class="border-b border-gray-50 hover:bg-gray-50/50 transition-colors" key={e.id}>
                  <td class="p-3 pl-4 text-gray-400 font-mono text-[12px]">#{e.id}</td>
                  <td class="p-3">
                    <div class="text-gray-900 font-medium truncate max-w-[200px] text-[13px]" title={e.customerEmail}>
                      {e.customerEmail}
                    </div>
                    <div class="text-[11px] text-gray-400 mt-0.5">{e.customerName}</div>
                  </td>
                  <td class="p-3 text-gray-600 text-[12px] max-w-[260px] truncate" title={e.productNames}>
                    {e.itemCount > 0 ? e.productNames : <span class="text-gray-300">—</span>}
                  </td>
                  <td class="p-3">
                    <span class="inline-flex items-center gap-1.5 text-[11px] font-medium">
                      <span class="w-1.5 h-1.5 rounded-full" style={{ background: s.dot }} />
                      {s.label}
                    </span>
                  </td>
                  <td class="p-3 text-[11px] text-gray-400">{shortTime(e.createdAt)}</td>
                  <td class="p-3 pr-4 text-right">
                    <a href={`/admin/inquiries/${e.id}`} class="text-gray-900 text-[12px] font-medium hover:text-gray-600 transition-colors">
                      查看
                    </a>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function shortTime(iso: string): string {
  if (!iso) return '—';
  return iso.slice(0, 16).replace('T', ' ');
}
