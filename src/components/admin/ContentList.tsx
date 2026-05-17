import { useEffect, useState } from 'preact/hooks';
import { FIELDS_BY_COLLECTION, SLUG_FIELD, type Collection } from '../../lib/cms-schemas';

interface Entry {
  slug: string;
  status: 'draft' | 'published';
  updatedAt: string;
  updatedBy: string | null;
  frontmatter: Record<string, unknown>;
}

interface Props {
  collection: Collection;
}

const labels: Record<Collection, string> = {
  products: '产品',
  news: '新闻',
  faq: 'FAQ',
};

const COLLECTIONS: { key: Collection; label: string }[] = [
  { key: 'products', label: '产品' },
  { key: 'news', label: '新闻' },
  { key: 'faq', label: 'FAQ' },
];

export default function ContentList({ collection }: Props) {
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'draft' | 'published'>('all');
  const [busy, setBusy] = useState<string | null>(null);
  const [offset, setOffset] = useState(0);
  const limit = 15;

  async function reload() {
    setError(null);
    setEntries(null);
    const params = new URLSearchParams({
      limit: String(limit),
      offset: String(offset),
    });
    if (statusFilter !== 'all') params.set('status', statusFilter);
    const res = await fetch(`/api/admin/cms/${collection}?${params}`, { credentials: 'include' });
    if (!res.ok) {
      setError(`加载失败 (${res.status})`);
      return;
    }
    const data = (await res.json()) as { entries: Entry[]; total?: number };
    setEntries(data.entries);
    setTotal(data.total ?? data.entries.length);
  }

  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [collection, statusFilter, offset]);

  async function onDelete(slug: string, updatedAt: string) {
    if (!confirm(`确定删除 ${slug}？此操作不可撤销（DB 行删除，未发布的修改也会丢失）。`)) return;
    setBusy(slug);
    const res = await fetch(
      `/api/admin/cms/${collection}/${slug}?expectedUpdatedAt=${encodeURIComponent(updatedAt)}`,
      { method: 'DELETE', credentials: 'include' },
    );
    setBusy(null);
    if (!res.ok) {
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      alert(j.error || `删除失败 (${res.status})`);
      return;
    }
    reload();
  }

  const titleField = SLUG_FIELD[collection];
  const fieldDescriptors = FIELDS_BY_COLLECTION[collection];

  // Pick up to 2 secondary columns to show in the table beyond title/slug.
  const extraCols = fieldDescriptors
    .filter((f) => f.name !== titleField && (f.type === 'text' || f.type === 'datetime' || f.type === 'boolean'))
    .slice(0, 2);

  const filtered = entries?.filter((e) => {
    if (!filter) return true;
    const t = String(e.frontmatter[titleField] ?? e.slug).toLowerCase();
    return t.includes(filter.toLowerCase()) || e.slug.toLowerCase().includes(filter.toLowerCase());
  });

  return (
    <div class="space-y-4">
      <div class="flex gap-1 bg-gray-100 rounded-lg p-1">
        {COLLECTIONS.map((c) => (
          <a
            key={c.key}
            href={`/admin/cms/${c.key}`}
            class={`px-4 py-1.5 text-sm rounded-md transition text-center flex-1 ${collection === c.key ? 'bg-white shadow-sm text-gray-800 font-medium' : 'text-gray-500 hover:text-gray-700'}`}
          >
            {c.label}
          </a>
        ))}
      </div>

      <div class="flex items-center justify-between">
        <a
          href={`/admin/cms/${collection}/new`}
          class="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-blue-700"
        >
          + 新建{labels[collection]}
        </a>
      </div>

      <div class="bg-white rounded-xl border border-gray-100 shadow-sm p-4 flex items-center gap-3">
        <input
          class="border border-gray-200 rounded-md px-3 py-1.5 text-sm flex-1"
          placeholder="搜索标题或 slug…"
          value={filter}
          onInput={(e) => setFilter((e.target as HTMLInputElement).value)}
        />
        <select
          class="border border-gray-200 rounded-md px-3 py-1.5 text-sm"
          value={statusFilter}
          onChange={(e) => { setStatusFilter((e.target as HTMLSelectElement).value as 'all' | 'draft' | 'published'); setOffset(0); }}
        >
          <option value="all">全部状态</option>
          <option value="draft">草稿</option>
          <option value="published">已发布</option>
        </select>
      </div>

      <div class="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        <table class="w-full text-sm">
          <thead class="bg-gray-50 border-b border-gray-100 text-xs text-gray-400">
            <tr>
              <th class="text-left p-3 pl-4">{labels[collection]}</th>
              <th class="text-left p-3">slug</th>
              {extraCols.map((c) => (
                <th class="text-left p-3" key={c.name}>{c.label}</th>
              ))}
              <th class="text-left p-3">状态</th>
              <th class="text-left p-3">最近更新</th>
              <th class="text-right p-3 pr-4">操作</th>
            </tr>
          </thead>
          <tbody>
            {error && (
              <tr><td colSpan={6 + extraCols.length} class="p-6 text-center text-red-500 text-sm">{error}</td></tr>
            )}
            {!error && entries === null && (
              <tr><td colSpan={6 + extraCols.length} class="p-6 text-center text-gray-400 text-sm">加载中…</td></tr>
            )}
            {!error && filtered?.length === 0 && (
              <tr><td colSpan={6 + extraCols.length} class="p-10 text-center text-gray-400 text-sm">
                还没有内容。点上面的"新建{labels[collection]}"开始。
              </td></tr>
            )}
            {filtered?.map((entry) => (
              <tr class="border-b border-gray-50 hover:bg-gray-50" key={entry.slug}>
                <td class="p-3 pl-4 text-gray-700 font-medium">
                  {String(entry.frontmatter[titleField] ?? '(untitled)')}
                </td>
                <td class="p-3 text-xs text-gray-400 font-mono">{entry.slug}</td>
                {extraCols.map((c) => (
                  <td class="p-3 text-xs text-gray-500" key={c.name}>{formatCell(entry.frontmatter[c.name], c.type)}</td>
                ))}
                <td class="p-3">{statusBadge(entry.status)}</td>
                <td class="p-3 text-xs text-gray-400">{shortTime(entry.updatedAt)}</td>
                <td class="p-3 pr-4 text-right">
                  <a
                    href={`/admin/cms/${collection}/${entry.slug}/edit`}
                    class="text-blue-600 text-xs hover:underline mr-3"
                  >编辑</a>
                  <button
                    class="text-red-500 text-xs hover:underline disabled:opacity-50"
                    disabled={busy === entry.slug}
                    onClick={() => onDelete(entry.slug, entry.updatedAt)}
                  >{busy === entry.slug ? '删除中…' : '删除'}</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {total > limit && (
        <div class="flex justify-between items-center text-xs text-gray-400">
          <button
            onClick={() => setOffset(Math.max(0, offset - limit))}
            disabled={offset === 0}
            class="px-3 py-1.5 border border-gray-200 rounded-md disabled:opacity-30"
          >上一页</button>
          <span>第 {Math.floor(offset / limit) + 1} 页 ({filtered?.length ?? 0} / {total})</span>
          <button
            onClick={() => setOffset(offset + limit)}
            disabled={offset + limit >= total}
            class="px-3 py-1.5 border border-gray-200 rounded-md disabled:opacity-30"
          >下一页</button>
        </div>
      )}
    </div>
  );
}

function statusBadge(status: string) {
  if (status === 'published') {
    return <span class="bg-green-50 text-green-700 text-[11px] px-2 py-0.5 rounded">已发布</span>;
  }
  return <span class="bg-gray-100 text-gray-500 text-[11px] px-2 py-0.5 rounded">草稿</span>;
}

function formatCell(v: unknown, type: string): string {
  if (v === null || v === undefined || v === '') return '—';
  if (type === 'boolean') return v ? '是' : '否';
  if (type === 'datetime') return shortTime(String(v));
  return String(v);
}

function shortTime(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso.slice(0, 16);
  return d.toISOString().slice(0, 16).replace('T', ' ');
}
