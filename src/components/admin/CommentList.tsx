import { useEffect, useMemo, useState } from 'preact/hooks';

interface Entry {
  id: number;
  postSlug: string;
  authorEmail: string;
  content: string;
  status: string;
  createdAt: string;
}

const STATUS_LABEL: Record<string, { label: string; dot: string }> = {
  pending: { label: '待审核', dot: '#f59e0b' },
  approved: { label: '已通过', dot: '#10b981' },
  spam: { label: '垃圾', dot: '#ef4444' },
  deleted: { label: '已删除', dot: '#9ca3af' },
};

export default function CommentList() {
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('pending');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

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
    fetch(`/api/admin/comments?${params}`, { credentials: 'include' })
      .then(async (res) => {
        if (!res.ok) {
          setError(`加载失败 (${res.status})`);
          return;
        }
        const data = (await res.json()) as { entries: Entry[] };
        setEntries(data.entries);
      })
      .catch((e) => setError(String(e)));
  }, [statusFilter, debouncedSearch, reloadKey]);

  async function setStatus(id: number, status: string) {
    setBusyId(id);
    try {
      const res = await fetch(`/api/admin/comments/${id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ status }),
      });
      if (!res.ok) {
        alert(`操作失败 (${res.status})`);
        return;
      }
      setReloadKey((k) => k + 1);
    } finally {
      setBusyId(null);
    }
  }

  async function remove(id: number) {
    if (!confirm('确认删除该评论?此操作不可恢复(审计日志仍会保留)。')) return;
    setBusyId(id);
    try {
      const res = await fetch(`/api/admin/comments/${id}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      if (!res.ok) {
        alert(`删除失败 (${res.status})`);
        return;
      }
      setReloadKey((k) => k + 1);
    } finally {
      setBusyId(null);
    }
  }

  const counts = useMemo(() => {
    if (!entries) return null;
    return entries.reduce(
      (acc, e) => {
        acc[e.status] = (acc[e.status] ?? 0) + 1;
        return acc;
      },
      {} as Record<string, number>,
    );
  }, [entries]);

  return (
    <div class="space-y-4">
      <div class="tech-card p-4 flex items-center gap-3">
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
        <div class="relative flex-1">
          <svg class="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="11" cy="11" r="8"/>
            <path d="m21 21-4.35-4.35"/>
          </svg>
          <input
            class="w-full border border-gray-200 rounded-lg pl-9 pr-3 py-2 text-[13px] focus:outline-none focus:border-gray-400 transition-colors"
            placeholder="搜索内容、邮箱、文章 slug…"
            value={search}
            onInput={(e) => setSearch((e.target as HTMLInputElement).value)}
          />
        </div>
        {counts && (
          <div class="text-[11px] text-gray-400 whitespace-nowrap">
            共 {entries?.length ?? 0} 条
          </div>
        )}
      </div>

      <div class="tech-card overflow-hidden">
        <table class="w-full text-[13px]">
          <thead class="bg-gray-50/80 border-b border-gray-100 text-[11px] text-gray-400 uppercase tracking-wider">
            <tr>
              <th class="text-left p-3 pl-4 w-14 font-medium">编号</th>
              <th class="text-left p-3 w-40 font-medium">作者</th>
              <th class="text-left p-3 w-28 font-medium">所属文章</th>
              <th class="text-left p-3 font-medium">内容</th>
              <th class="text-left p-3 w-20 font-medium">状态</th>
              <th class="text-left p-3 w-28 font-medium">时间</th>
              <th class="text-right p-3 pr-4 w-36 font-medium">操作</th>
            </tr>
          </thead>
          <tbody>
            {error && (
              <tr><td colSpan={7} class="p-6 text-center text-red-500">{error}</td></tr>
            )}
            {!error && entries === null && (
              <tr><td colSpan={7} class="p-6 text-center text-gray-400">加载中…</td></tr>
            )}
            {!error && entries?.length === 0 && (
              <tr><td colSpan={7} class="p-10 text-center text-gray-400">
                没有匹配的评论。换个状态过滤器看看?
              </td></tr>
            )}
            {entries?.map((e) => {
              const s = STATUS_LABEL[e.status] ?? { label: e.status, dot: '#9ca3af' };
              const isBusy = busyId === e.id;
              return (
                <tr class="border-b border-gray-50 hover:bg-gray-50/50 transition-colors align-top" key={e.id}>
                  <td class="p-3 pl-4 text-gray-400 font-mono text-[12px]">#{e.id}</td>
                  <td class="p-3">
                    <div class="text-gray-700 text-[12px] truncate max-w-[160px]" title={e.authorEmail}>
                      {e.authorEmail}
                    </div>
                  </td>
                  <td class="p-3">
                    <a href={`/news/${e.postSlug}`} target="_blank" rel="noopener" class="text-gray-900 text-[12px] hover:text-gray-600 transition-colors truncate block max-w-[120px]">
                      {e.postSlug}
                    </a>
                  </td>
                  <td class="p-3 text-gray-700 text-[12px] whitespace-pre-wrap leading-relaxed">{e.content}</td>
                  <td class="p-3">
                    <span class="inline-flex items-center gap-1.5 text-[11px] font-medium">
                      <span class="w-1.5 h-1.5 rounded-full" style={{ background: s.dot }} />
                      {s.label}
                    </span>
                  </td>
                  <td class="p-3 text-[11px] text-gray-400">{shortTime(e.createdAt)}</td>
                  <td class="p-3 pr-4 text-right">
                    <div class="flex justify-end gap-2 text-[11px]">
                      {e.status !== 'approved' && (
                        <button
                          disabled={isBusy}
                          onClick={() => setStatus(e.id, 'approved')}
                          class="text-green-600 hover:text-green-700 font-medium disabled:opacity-50 transition-colors"
                        >通过</button>
                      )}
                      {e.status !== 'spam' && (
                        <button
                          disabled={isBusy}
                          onClick={() => setStatus(e.id, 'spam')}
                          class="text-amber-600 hover:text-amber-700 font-medium disabled:opacity-50 transition-colors"
                        >标垃圾</button>
                      )}
                      <button
                        disabled={isBusy}
                        onClick={() => remove(e.id)}
                        class="text-red-500 hover:text-red-600 font-medium disabled:opacity-50 transition-colors"
                      >删除</button>
                    </div>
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
  if (!iso) return '';
  return iso.slice(0, 16).replace('T', ' ');
}
