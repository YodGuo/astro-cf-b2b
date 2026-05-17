import { useEffect, useState } from 'preact/hooks';

/**
 * Audit log browser. Mirrors InquiryList / CommentList layout but with
 * stronger filter ergonomics — admins use this to investigate "who did X
 * and when", so action / target / admin / date range all need to be
 * cheap to apply. Total count comes from a separate COUNT(*) so paging
 * is honest even when filters narrow the set down.
 *
 * Detail JSON: a fair number of rows have non-trivial `detail` payloads
 * (inquiry items, status transitions, etc.). We render them as collapsible
 * rows — table stays scannable, full data is one click away.
 */

interface Entry {
  id: number;
  adminEmail: string | null;
  action: string;
  targetType: string;
  detail: string | null;
  ip: string | null;
  createdAt: string;
}

interface ApiResponse {
  entries: Entry[];
  total: number;
  limit: number;
  offset: number;
}

const ACTION_OPTIONS: { value: string; label: string }[] = [
  { value: '', label: '全部动作' },
  { value: 'cms.create', label: 'CMS 创建' },
  { value: 'cms.update', label: 'CMS 更新' },
  { value: 'cms.delete', label: 'CMS 删除' },
  { value: 'media.upload', label: '媒体上传' },
  { value: 'media.delete', label: '媒体删除' },
  { value: 'inquiry.create', label: '新询盘' },
  { value: 'inquiry.update', label: '询盘状态' },
  { value: 'comment.create', label: '新评论' },
  { value: 'comment.update', label: '评论状态' },
  { value: 'comment.delete', label: '评论删除' },
  { value: 'deploy.trigger', label: '触发部署' },
];

const TARGET_OPTIONS: { value: string; label: string }[] = [
  { value: '', label: '全部对象' },
  { value: 'product', label: '产品' },
  { value: 'news', label: '新闻' },
  { value: 'faq', label: 'FAQ' },
  { value: 'media', label: '媒体' },
  { value: 'inquiry', label: '询盘' },
  { value: 'comment', label: '评论' },
  { value: 'system', label: '系统' },
];

const ACTION_COLOR: Record<string, string> = {
  'cms.create': 'bg-blue-50 text-blue-700',
  'cms.update': 'bg-amber-50 text-amber-700',
  'cms.delete': 'bg-red-50 text-red-700',
  'media.upload': 'bg-blue-50 text-blue-700',
  'media.delete': 'bg-red-50 text-red-700',
  'inquiry.create': 'bg-green-50 text-green-700',
  'inquiry.update': 'bg-amber-50 text-amber-700',
  'comment.create': 'bg-green-50 text-green-700',
  'comment.update': 'bg-amber-50 text-amber-700',
  'comment.delete': 'bg-red-50 text-red-700',
  'deploy.trigger': 'bg-purple-50 text-purple-700',
};

const PAGE_SIZE = 50;

export default function AuditLogList() {
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [total, setTotal] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);
  const [action, setAction] = useState('');
  const [target, setTarget] = useState('');
  const [admin, setAdmin] = useState('');
  const [adminDebounced, setAdminDebounced] = useState('');
  const [page, setPage] = useState(0);
  const [openId, setOpenId] = useState<number | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const t = window.setTimeout(() => setAdminDebounced(admin), 300);
    return () => window.clearTimeout(t);
  }, [admin]);

  // Reset to page 0 whenever filters change.
  useEffect(() => {
    setPage(0);
  }, [action, target, adminDebounced]);

  useEffect(() => {
    setError(null);
    setEntries(null);
    const params = new URLSearchParams();
    if (action) params.set('action', action);
    if (target) params.set('target', target);
    if (adminDebounced) params.set('admin', adminDebounced);
    params.set('limit', String(PAGE_SIZE));
    params.set('offset', String(page * PAGE_SIZE));
    fetch(`/api/admin/audit-log?${params}`, { credentials: 'include' })
      .then(async (res) => {
        if (!res.ok) {
          setError(`加载失败 (${res.status})`);
          return;
        }
        const data = (await res.json()) as ApiResponse;
        setEntries(data.entries);
        setTotal(data.total);
      })
      .catch((e) => setError(String(e)));
  }, [action, target, adminDebounced, page, reloadKey]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div class="space-y-4">
      <div class="bg-white rounded-xl border border-gray-100 shadow-sm p-4 grid grid-cols-1 md:grid-cols-4 gap-3">
        <select
          class="border border-gray-200 rounded-md px-3 py-1.5 text-sm"
          value={action}
          onChange={(e) => setAction((e.target as HTMLSelectElement).value)}
        >
          {ACTION_OPTIONS.map((o) => <option value={o.value} key={o.value}>{o.label}</option>)}
        </select>
        <select
          class="border border-gray-200 rounded-md px-3 py-1.5 text-sm"
          value={target}
          onChange={(e) => setTarget((e.target as HTMLSelectElement).value)}
        >
          {TARGET_OPTIONS.map((o) => <option value={o.value} key={o.value}>{o.label}</option>)}
        </select>
        <input
          class="border border-gray-200 rounded-md px-3 py-1.5 text-sm md:col-span-2"
          placeholder="按管理员邮箱过滤…"
          value={admin}
          onInput={(e) => setAdmin((e.target as HTMLInputElement).value)}
        />
      </div>

      <div class="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        <table class="w-full text-sm">
          <thead class="bg-gray-50 border-b border-gray-100 text-xs text-gray-400">
            <tr>
              <th class="text-left p-3 pl-4 w-16">编号</th>
              <th class="text-left p-3 w-36">动作</th>
              <th class="text-left p-3 w-20">对象</th>
              <th class="text-left p-3 w-44">操作者</th>
              <th class="text-left p-3 w-32">IP</th>
              <th class="text-left p-3 w-36">时间</th>
              <th class="text-left p-3">详情</th>
            </tr>
          </thead>
          <tbody>
            {error && (
              <tr><td colSpan={7} class="p-6 text-center text-red-500 text-sm">{error}
                <button onClick={() => setReloadKey((k) => k + 1)} class="ml-3 text-blue-600 hover:underline">重试</button>
              </td></tr>
            )}
            {!error && entries === null && (
              <tr><td colSpan={7} class="p-6 text-center text-gray-400 text-sm">加载中…</td></tr>
            )}
            {!error && entries?.length === 0 && (
              <tr><td colSpan={7} class="p-10 text-center text-gray-400 text-sm">
                没有匹配的记录。试试调整过滤器。
              </td></tr>
            )}
            {entries?.map((e) => {
              const klass = ACTION_COLOR[e.action] ?? 'bg-gray-100 text-gray-500';
              const open = openId === e.id;
              const detail = parseDetail(e.detail);
              const hasDetail = detail !== null && Object.keys(detail).length > 0;
              return (
                <>
                  <tr class="border-b border-gray-50 hover:bg-gray-50 align-top" key={e.id}>
                    <td class="p-3 pl-4 text-gray-400 font-mono">#{e.id}</td>
                    <td class="p-3">
                      <span class={`text-[11px] px-2 py-0.5 rounded ${klass}`}>{e.action}</span>
                    </td>
                    <td class="p-3 text-xs text-gray-500">{e.targetType}</td>
                    <td class="p-3 text-xs text-gray-700 truncate max-w-[180px]" title={e.adminEmail ?? ''}>
                      {e.adminEmail ?? <span class="text-gray-300">—</span>}
                    </td>
                    <td class="p-3 text-xs text-gray-400 font-mono">{e.ip ?? '—'}</td>
                    <td class="p-3 text-xs text-gray-400">{shortTime(e.createdAt)}</td>
                    <td class="p-3 text-xs">
                      {hasDetail ? (
                        <button
                          onClick={() => setOpenId(open ? null : e.id)}
                          class="text-blue-600 hover:underline"
                        >{open ? '收起' : '查看'} {detailSummary(detail)}</button>
                      ) : (
                        <span class="text-gray-300">—</span>
                      )}
                    </td>
                  </tr>
                  {open && hasDetail && (
                    <tr class="bg-gray-50 border-b border-gray-100" key={`${e.id}-detail`}>
                      <td colSpan={7} class="p-4 pl-12">
                        <pre class="text-[11px] text-gray-700 bg-white border border-gray-100 rounded p-3 overflow-x-auto whitespace-pre-wrap">{JSON.stringify(detail, null, 2)}</pre>
                      </td>
                    </tr>
                  )}
                </>
              );
            })}
          </tbody>
        </table>
      </div>

      {entries && entries.length > 0 && (
        <div class="flex items-center justify-between text-xs text-gray-500">
          <div>
            共 <span class="text-gray-700 font-medium">{total}</span> 条 · 第 {page + 1} / {totalPages} 页
          </div>
          <div class="flex gap-2">
            <button
              disabled={page === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              class="px-3 py-1 border border-gray-200 rounded hover:bg-white disabled:opacity-40"
            >上一页</button>
            <button
              disabled={page + 1 >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              class="px-3 py-1 border border-gray-200 rounded hover:bg-white disabled:opacity-40"
            >下一页</button>
          </div>
        </div>
      )}
    </div>
  );
}

function parseDetail(raw: string | null): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw);
    return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Show a one-glance hint of what's inside detail without taking up space. */
function detailSummary(detail: Record<string, unknown> | null): string {
  if (!detail) return '';
  const keys = Object.keys(detail);
  if (keys.length === 0) return '';
  // Highlight the most informative single field where present.
  const priorityKeys = ['inquiryId', 'commentId', 'newStatus', 'event', 'slug'];
  for (const k of priorityKeys) {
    if (k in detail) return `(${k}=${truncate(detail[k])})`;
  }
  return `(${keys.length} 字段)`;
}

function truncate(v: unknown): string {
  const s = typeof v === 'string' ? v : JSON.stringify(v);
  return s.length > 24 ? s.slice(0, 24) + '…' : s;
}

function shortTime(iso: string): string {
  if (!iso) return '—';
  return iso.slice(0, 16).replace('T', ' ');
}
