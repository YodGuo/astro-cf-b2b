import { useEffect, useState } from 'preact/hooks';

interface Item {
  id: number;
  productSlug: string | null;
  productName: string | null;
  quantity: number;
}

interface Inquiry {
  id: number;
  customerEmail: string;
  customerName: string;
  message: string;
  status: string;
  createdAt: string;
  userId: string | null;
}

interface Note {
  id: number;
  adminEmail: string;
  content: string;
  visibility: string;
  createdAt: string;
}

interface Props {
  id: number;
}

const STATUSES = [
  { value: 'new', label: '新询盘' },
  { value: 'processing', label: '处理中' },
  { value: 'quoted', label: '已报价' },
  { value: 'closed', label: '已关闭' },
  { value: 'spam', label: '垃圾' },
] as const;

const STATUS_KLASS: Record<string, string> = {
  new: 'bg-blue-50 text-blue-700',
  processing: 'bg-amber-50 text-amber-700',
  quoted: 'bg-green-50 text-green-700',
  closed: 'bg-gray-100 text-gray-500',
  spam: 'bg-red-50 text-red-700',
};

export default function InquiryDetail({ id }: Props) {
  const [inquiry, setInquiry] = useState<Inquiry | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [draftStatus, setDraftStatus] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
  const [notes, setNotes] = useState<Note[]>([]);
  const [noteContent, setNoteContent] = useState('');
  const [noteVisibility, setNoteVisibility] = useState<'internal' | 'customer'>('internal');
  const [noteSaving, setNoteSaving] = useState(false);

  useEffect(() => {
    fetch(`/api/admin/inquiries/${id}`, { credentials: 'include' })
      .then(async (res) => {
        if (!res.ok) {
          setError(`加载失败 (${res.status})`);
          setLoading(false);
          return;
        }
        const data = (await res.json()) as { inquiry: Inquiry; items: Item[] };
        setInquiry(data.inquiry);
        setItems(data.items);
        setDraftStatus(data.inquiry.status);
        setLoading(false);
      })
      .catch((e) => {
        setError(String(e));
        setLoading(false);
      });
  }, [id]);

  useEffect(() => {
    fetch(`/api/admin/inquiries/${id}/notes`, { credentials: 'include' })
      .then(async (res) => {
        if (!res.ok) return;
        const data = (await res.json()) as { notes: Note[] };
        setNotes(data.notes ?? []);
      })
      .catch(() => {});
  }, [id]);

  async function saveNote() {
    const content = noteContent.trim();
    if (!content) return;
    setNoteSaving(true);
    const res = await fetch(`/api/admin/inquiries/${id}/notes`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content, visibility: noteVisibility }),
    });
    setNoteSaving(false);
    if (!res.ok) {
      setError('备注保存失败');
      return;
    }
    setNoteContent('');
    const notesRes = await fetch(`/api/admin/inquiries/${id}/notes`, { credentials: 'include' });
    if (notesRes.ok) {
      const data = (await notesRes.json()) as { notes: Note[] };
      setNotes(data.notes ?? []);
    }
  }

  async function saveStatus() {
    if (!inquiry || draftStatus === inquiry.status) return;
    setSaving(true);
    setError(null);
    const res = await fetch(`/api/admin/inquiries/${id}/status`, {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: draftStatus }),
    });
    setSaving(false);
    if (!res.ok) {
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      setError(j.error || `保存失败 (${res.status})`);
      return;
    }
    setInquiry({ ...inquiry, status: draftStatus });
    setSavedFlash(true);
    setTimeout(() => setSavedFlash(false), 1500);
  }

  if (loading) return <div class="text-sm text-gray-400">加载中…</div>;
  if (error || !inquiry)
    return <div class="text-sm text-red-500">{error || '未找到该询盘'}</div>;

  return (
    <div class="space-y-5 max-w-4xl">
      <div class="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
        <div class="flex items-start justify-between gap-4 mb-4">
          <div>
            <div class="text-xs text-gray-400 mb-1">客户信息</div>
            <div class="text-lg font-semibold text-gray-800">{inquiry.customerName}</div>
            <div class="text-sm text-blue-600">
              <a href={`mailto:${inquiry.customerEmail}`} class="hover:underline">{inquiry.customerEmail}</a>
            </div>
          </div>
          <div class="text-right">
            <div class="text-xs text-gray-400 mb-1">提交时间</div>
            <div class="text-sm text-gray-600">{inquiry.createdAt.slice(0, 16).replace('T', ' ')}</div>
            {inquiry.userId && (
              <div class="text-[10px] text-gray-400 mt-1">已登录用户 / user: <code>{inquiry.userId.slice(0, 8)}…</code></div>
            )}
          </div>
        </div>

        <div class="bg-gray-50 rounded-lg p-4 text-sm whitespace-pre-wrap text-gray-700 leading-relaxed">
          {inquiry.message}
        </div>
      </div>

      <div class="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        <div class="px-5 py-3 border-b border-gray-100 text-sm font-semibold text-gray-700">
          询价产品 ({items.length})
        </div>
        {items.length === 0 ? (
          <div class="p-5 text-sm text-gray-400 text-center">无产品记录</div>
        ) : (
          <table class="w-full text-sm">
            <thead class="bg-gray-50 text-xs text-gray-400">
              <tr>
                <th class="text-left p-3 pl-5">产品</th>
                <th class="text-left p-3">slug</th>
                <th class="text-right p-3 pr-5 w-24">数量</th>
              </tr>
            </thead>
            <tbody>
              {items.map((it) => (
                <tr class="border-t border-gray-50" key={it.id}>
                  <td class="p-3 pl-5 text-gray-700">
                    {it.productSlug ? (
                      <a href={`/products/${it.productSlug}`} target="_blank" rel="noopener" class="hover:text-blue-600 hover:underline">
                        {it.productName ?? '(未命名)'}
                      </a>
                    ) : (
                      it.productName ?? '(未命名)'
                    )}
                  </td>
                  <td class="p-3 text-xs text-gray-400 font-mono">{it.productSlug ?? '—'}</td>
                  <td class="p-3 pr-5 text-right text-gray-700 font-medium">{it.quantity}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div class="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
        <div class="text-sm font-semibold text-gray-700 mb-3">状态</div>
        <div class="flex items-center gap-3">
          <span class={`text-xs px-2 py-1 rounded ${STATUS_KLASS[inquiry.status] ?? 'bg-gray-100 text-gray-500'}`}>
            当前：{STATUSES.find((s) => s.value === inquiry.status)?.label ?? inquiry.status}
          </span>
          <select
            value={draftStatus}
            onChange={(e) => setDraftStatus((e.target as HTMLSelectElement).value)}
            class="border border-gray-200 rounded-md px-3 py-1.5 text-sm"
          >
            {STATUSES.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>
          <button
            onClick={saveStatus}
            disabled={saving || draftStatus === inquiry.status}
            class="bg-blue-600 text-white text-sm px-4 py-1.5 rounded-md hover:bg-blue-700 disabled:opacity-50"
          >{saving ? '保存中…' : '更新状态'}</button>
          {savedFlash && <span class="text-xs text-green-600">✓ 已保存</span>}
        </div>
      </div>

      <div class="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
        <div class="text-sm font-semibold text-gray-700 mb-4">备注与回复</div>

        {notes.length > 0 && (
          <div class="space-y-3 mb-5">
            {notes.map((note) => (
              <div
                key={note.id}
                class={`rounded-lg p-4 text-sm ${
                  note.visibility === 'customer'
                    ? 'bg-green-50 border border-green-100'
                    : 'bg-amber-50 border border-amber-100'
                }`}
              >
                <div class="flex items-center gap-2 mb-1.5">
                  <span class="text-xs font-medium text-gray-500">{note.adminEmail}</span>
                  <span
                    class={`text-[10px] px-1.5 py-0.5 rounded ${
                      note.visibility === 'customer'
                        ? 'bg-green-100 text-green-700'
                        : 'bg-amber-100 text-amber-700'
                    }`}
                  >
                    {note.visibility === 'customer' ? '客户可见' : '内部备注'}
                  </span>
                  <span class="text-[10px] text-gray-400 ml-auto">
                    {note.createdAt.slice(0, 16).replace('T', ' ')}
                  </span>
                </div>
                <div class="text-gray-700 whitespace-pre-wrap leading-relaxed">{note.content}</div>
              </div>
            ))}
          </div>
        )}

        <div class="space-y-3">
          <textarea
            value={noteContent}
            onInput={(e) => setNoteContent((e.target as HTMLTextAreaElement).value)}
            placeholder="输入备注或回复内容…"
            class="w-full border border-gray-200 rounded-lg p-3 text-sm resize-y min-h-[80px] focus:outline-none focus:border-blue-300 focus:ring-1 focus:ring-blue-100"
            rows={3}
          />
          <div class="flex items-center gap-3">
            <div class="flex items-center gap-2 text-xs">
              <button
                onClick={() => setNoteVisibility('internal')}
                class={`px-2.5 py-1 rounded ${
                  noteVisibility === 'internal'
                    ? 'bg-amber-100 text-amber-700 font-medium'
                    : 'bg-gray-100 text-gray-500'
                }`}
              >
                内部备注
              </button>
              <button
                onClick={() => setNoteVisibility('customer')}
                class={`px-2.5 py-1 rounded ${
                  noteVisibility === 'customer'
                    ? 'bg-green-100 text-green-700 font-medium'
                    : 'bg-gray-100 text-gray-500'
                }`}
              >
                客户可见
              </button>
            </div>
            <button
              onClick={saveNote}
              disabled={noteSaving || !noteContent.trim()}
              class="bg-blue-600 text-white text-sm px-4 py-1.5 rounded-md hover:bg-blue-700 disabled:opacity-50 ml-auto"
            >
              {noteSaving ? '保存中…' : '添加备注'}
            </button>
          </div>
        </div>
      </div>

      <div>
        <a href="/admin/inquiries" class="text-sm text-gray-500 hover:text-gray-700">← 返回列表</a>
      </div>
    </div>
  );
}
