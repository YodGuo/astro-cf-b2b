import { useEffect, useMemo, useState } from 'preact/hooks';

interface Translation {
  id: number;
  key: string;
  locale: string;
  value: string;
  group: string;
  description: string | null;
  updatedAt: string;
  updatedBy: string | null;
}

interface Filters {
  locale: string;
  group: string;
  q: string;
}

const LOCALES = [
  { value: '', label: '全部语言' },
  { value: 'en', label: 'English' },
  { value: 'zh', label: '中文' },
];

const PAGE_SIZE = 50;

export default function TranslationManager() {
  const [entries, setEntries] = useState<Translation[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [filters, setFilters] = useState<Filters>({ locale: '', group: '', q: '' });
  const [groups, setGroups] = useState<string[]>([]);
  const [offset, setOffset] = useState(0);

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editValue, setEditValue] = useState('');

  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState({
    key: '',
    locale: 'en',
    value: '',
    group: 'general',
    description: '',
  });
  const [createError, setCreateError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    fetchGroups();
  }, []);

  useEffect(() => {
    setOffset(0);
    fetchEntries(0);
  }, [filters.locale, filters.group, filters.q]);

  useEffect(() => {
    fetchEntries(offset);
  }, [offset]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2500);
    return () => clearTimeout(t);
  }, [toast]);

  async function fetchGroups() {
    try {
      const res = await fetch('/api/admin/translations/groups', { credentials: 'include' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const j = (await res.json()) as { groups: string[] };
      setGroups(j.groups);
    } catch {
      // silent
    }
  }

  async function fetchEntries(off: number) {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set('limit', String(PAGE_SIZE));
      params.set('offset', String(off));
      if (filters.locale) params.set('locale', filters.locale);
      if (filters.group) params.set('group', filters.group);
      if (filters.q) params.set('q', filters.q);

      const res = await fetch(`/api/admin/translations?${params.toString()}`, {
        credentials: 'include',
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const j = (await res.json()) as {
        entries: Translation[];
        total: number;
      };
      setEntries(j.entries);
      setTotal(j.total);
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e));
    } finally {
      setLoading(false);
    }
  }

  async function saveEdit(id: number) {
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/translations/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ value: editValue }),
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(j.error ?? `HTTP ${res.status}`);
      }
      setToast('✓ 已保存');
      setEditingId(null);
      fetchEntries(offset);
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e));
    } finally {
      setSaving(false);
    }
  }

  async function deleteEntry(id: number) {
    if (!confirm('确定删除这条翻译？')) return;
    try {
      const res = await fetch(`/api/admin/translations/${id}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(j.error ?? `HTTP ${res.status}`);
      }
      setToast('✓ 已删除');
      fetchEntries(offset);
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e));
    }
  }

  async function createEntry(e: Event) {
    e.preventDefault();
    setCreateError(null);
    if (!createForm.key.trim()) {
      setCreateError('Key 不能为空');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch('/api/admin/translations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          key: createForm.key.trim(),
          locale: createForm.locale,
          value: createForm.value,
          group: createForm.group.trim() || 'general',
          description: createForm.description.trim() || undefined,
        }),
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(j.error ?? `HTTP ${res.status}`);
      }
      setToast('✓ 已创建');
      setShowCreate(false);
      setCreateForm({ key: '', locale: 'en', value: '', group: 'general', description: '' });
      fetchEntries(offset);
      fetchGroups();
    } catch (e) {
      setCreateError(String(e instanceof Error ? e.message : e));
    } finally {
      setSaving(false);
    }
  }

  const totalPages = Math.ceil(total / PAGE_SIZE);
  const currentPage = Math.floor(offset / PAGE_SIZE) + 1;

  return (
    <div>
      {toast && (
        <div class="fixed top-4 right-4 bg-green-50 border border-green-200 text-green-700 px-4 py-2 rounded shadow text-sm z-50">
          {toast}
        </div>
      )}

      <div class="flex flex-wrap items-center gap-3 mb-4">
        <select
          class="border border-gray-200 rounded px-3 py-1.5 text-sm"
          value={filters.locale}
          onChange={(e) => setFilters((f) => ({ ...f, locale: (e.target as HTMLSelectElement).value }))}
        >
          {LOCALES.map((l) => (
            <option value={l.value}>{l.label}</option>
          ))}
        </select>

        <select
          class="border border-gray-200 rounded px-3 py-1.5 text-sm"
          value={filters.group}
          onChange={(e) => setFilters((f) => ({ ...f, group: (e.target as HTMLSelectElement).value }))}
        >
          <option value="">全部分组</option>
          {groups.map((g) => (
            <option value={g}>{g}</option>
          ))}
        </select>

        <input
          type="text"
          placeholder="搜索 key / value / 描述"
          class="border border-gray-200 rounded px-3 py-1.5 text-sm w-56"
          value={filters.q}
          onInput={(e) => setFilters((f) => ({ ...f, q: (e.target as HTMLInputElement).value }))}
        />

        <button
          class="ml-auto bg-blue-600 hover:bg-blue-700 text-white px-4 py-1.5 rounded text-sm font-medium"
          onClick={() => setShowCreate(true)}
        >
          + 新增翻译
        </button>
      </div>

      {error && <div class="bg-red-50 text-red-600 text-sm rounded p-3 mb-3">{error}</div>}

      {showCreate && (
        <form
          onSubmit={createEntry}
          class="bg-white border border-gray-200 rounded-xl p-5 mb-4 shadow-sm"
        >
          <h3 class="text-sm font-semibold text-gray-700 mb-3">新增翻译</h3>
          {createError && <div class="text-red-600 text-xs mb-3">{createError}</div>}
          <div class="grid grid-cols-1 md:grid-cols-2 gap-3 mb-3">
            <label class="block">
              <span class="text-xs text-gray-500">Key *</span>
              <input
                required
                class="input"
                value={createForm.key}
                onInput={(e) => setCreateForm((s) => ({ ...s, key: (e.target as HTMLInputElement).value }))}
                placeholder="nav.example"
              />
            </label>
            <label class="block">
              <span class="text-xs text-gray-500">语言</span>
              <select
                class="input"
                value={createForm.locale}
                onChange={(e) => setCreateForm((s) => ({ ...s, locale: (e.target as HTMLSelectElement).value }))}
              >
                <option value="en">English</option>
                <option value="zh">中文</option>
              </select>
            </label>
            <label class="block">
              <span class="text-xs text-gray-500">分组</span>
              <input
                class="input"
                value={createForm.group}
                onInput={(e) => setCreateForm((s) => ({ ...s, group: (e.target as HTMLInputElement).value }))}
                placeholder="general"
              />
            </label>
            <label class="block">
              <span class="text-xs text-gray-500">描述</span>
              <input
                class="input"
                value={createForm.description}
                onInput={(e) => setCreateForm((s) => ({ ...s, description: (e.target as HTMLInputElement).value }))}
                placeholder="用途说明"
              />
            </label>
          </div>
          <label class="block mb-3">
            <span class="text-xs text-gray-500">翻译内容</span>
            <textarea
              rows={2}
              class="input"
              value={createForm.value}
              onInput={(e) => setCreateForm((s) => ({ ...s, value: (e.target as HTMLTextAreaElement).value }))}
            />
          </label>
          <div class="flex gap-2">
            <button
              type="submit"
              disabled={saving}
              class="bg-blue-600 hover:bg-blue-700 text-white px-4 py-1.5 rounded text-sm font-medium disabled:opacity-50"
            >
              {saving ? '保存中…' : '保存'}
            </button>
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              class="bg-gray-100 hover:bg-gray-200 text-gray-700 px-4 py-1.5 rounded text-sm"
            >
              取消
            </button>
          </div>
        </form>
      )}

      <div class="bg-white border border-gray-200 rounded-xl overflow-hidden">
        <table class="w-full text-sm">
          <thead class="bg-gray-50 text-gray-500 text-xs">
            <tr>
              <th class="text-left px-4 py-2 font-medium w-48">Key</th>
              <th class="text-left px-4 py-2 font-medium w-16">语言</th>
              <th class="text-left px-4 py-2 font-medium">翻译内容</th>
              <th class="text-left px-4 py-2 font-medium w-24">分组</th>
              <th class="text-right px-4 py-2 font-medium w-24">操作</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={5} class="px-4 py-8 text-center text-gray-400">
                  加载中…
                </td>
              </tr>
            ) : entries.length === 0 ? (
              <tr>
                <td colSpan={5} class="px-4 py-8 text-center text-gray-400">
                  暂无数据
                </td>
              </tr>
            ) : (
              entries.map((t) => (
                <tr key={t.id} class="border-t border-gray-100 hover:bg-gray-50">
                  <td class="px-4 py-2 font-mono text-xs text-gray-600">{t.key}</td>
                  <td class="px-4 py-2">
                    <span class="text-[10px] bg-gray-100 text-gray-500 px-1.5 py-0.5 rounded">
                      {t.locale}
                    </span>
                  </td>
                  <td class="px-4 py-2">
                    {editingId === t.id ? (
                      <textarea
                        rows={2}
                        class="input w-full"
                        value={editValue}
                        onInput={(e) => setEditValue((e.target as HTMLTextAreaElement).value)}
                        autoFocus
                      />
                    ) : (
                      <span class="text-gray-700">{t.value}</span>
                    )}
                  </td>
                  <td class="px-4 py-2">
                    <span class="text-[10px] bg-blue-50 text-blue-600 px-1.5 py-0.5 rounded">
                      {t.group}
                    </span>
                  </td>
                  <td class="px-4 py-2 text-right">
                    {editingId === t.id ? (
                      <div class="flex gap-1 justify-end">
                        <button
                          class="text-green-600 hover:text-green-700 text-xs px-2 py-1"
                          onClick={() => saveEdit(t.id)}
                          disabled={saving}
                        >
                          保存
                        </button>
                        <button
                          class="text-gray-400 hover:text-gray-600 text-xs px-2 py-1"
                          onClick={() => setEditingId(null)}
                        >
                          取消
                        </button>
                      </div>
                    ) : (
                      <div class="flex gap-1 justify-end">
                        <button
                          class="text-blue-600 hover:text-blue-700 text-xs px-2 py-1"
                          onClick={() => {
                            setEditingId(t.id);
                            setEditValue(t.value);
                          }}
                        >
                          编辑
                        </button>
                        <button
                          class="text-red-500 hover:text-red-600 text-xs px-2 py-1"
                          onClick={() => deleteEntry(t.id)}
                        >
                          删除
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div class="flex items-center justify-between mt-4 text-sm">
          <span class="text-gray-500">
            共 {total} 条，第 {currentPage} / {totalPages} 页
          </span>
          <div class="flex gap-1">
            <button
              class="px-3 py-1 rounded border border-gray-200 text-gray-600 disabled:opacity-40"
              disabled={offset === 0}
              onClick={() => setOffset((o) => Math.max(0, o - PAGE_SIZE))}
            >
              上一页
            </button>
            <button
              class="px-3 py-1 rounded border border-gray-200 text-gray-600 disabled:opacity-40"
              disabled={offset + PAGE_SIZE >= total}
              onClick={() => setOffset((o) => o + PAGE_SIZE)}
            >
              下一页
            </button>
          </div>
        </div>
      )}

      <style>{`
        .input {
          width: 100%;
          border: 1px solid #e5e7eb;
          border-radius: 0.375rem;
          padding: 0.5rem 0.75rem;
          font-size: 0.875rem;
        }
        .input:focus {
          outline: none;
          border-color: #2563eb;
        }
      `}</style>
    </div>
  );
}
