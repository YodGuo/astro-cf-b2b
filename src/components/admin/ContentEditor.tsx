import { useEffect, useState } from 'preact/hooks';
import {
  FIELDS_BY_COLLECTION,
  type Collection,
  type FieldDescriptor,
} from '../../lib/cms-schemas';
import MarkdownEditor from './MarkdownEditor';
import ImagePicker from './ImagePicker';

interface Props {
  collection: Collection;
  mode: 'create' | 'edit';
  /** Required when mode === 'edit'. */
  slug?: string;
}

interface LoadedEntry {
  slug: string;
  status: 'draft' | 'published';
  bodyMd: string;
  bodyHtml: string;
  updatedAt: string;
  frontmatter: Record<string, unknown>;
}

const labels: Record<Collection, string> = {
  products: '产品',
  news: '新闻',
  faq: 'FAQ',
};

export default function ContentEditor({ collection, mode, slug }: Props) {
  const fields = FIELDS_BY_COLLECTION[collection];
  const [fm, setFm] = useState<Record<string, unknown>>(() => initialFrontmatter(fields));
  const [bodyMd, setBodyMd] = useState('');
  const [status, setStatus] = useState<'draft' | 'published'>('draft');
  const [updatedAt, setUpdatedAt] = useState<string>(''); // optimistic concurrency
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(mode === 'edit');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [issues, setIssues] = useState<{ path: (string | number)[]; message: string }[]>([]);

  useEffect(() => {
    if (mode !== 'edit' || !slug) return;
    (async () => {
      const res = await fetch(`/api/admin/cms/${collection}/${slug}`, { credentials: 'include' });
      if (!res.ok) {
        setLoadError(`加载失败 (${res.status})`);
        setLoading(false);
        return;
      }
      const data = (await res.json()) as { entry: LoadedEntry };
      setFm(data.entry.frontmatter);
      setBodyMd(data.entry.bodyMd ?? '');
      setStatus(data.entry.status);
      setUpdatedAt(data.entry.updatedAt);
      setLoading(false);
    })();
  }, [collection, mode, slug]);

  function setField(name: string, value: unknown) {
    setFm((prev) => ({ ...prev, [name]: value }));
  }

  async function onSave(e: Event, publishOverride?: 'draft' | 'published') {
    e.preventDefault();
    setSaveError(null);
    setIssues([]);
    setSaving(true);

    const payload: Record<string, unknown> = {
      frontmatter: fm,
      bodyMd,
      status: publishOverride ?? status,
    };
    let url: string;
    let method: 'POST' | 'PUT';
    if (mode === 'create') {
      url = `/api/admin/cms/${collection}`;
      method = 'POST';
    } else {
      url = `/api/admin/cms/${collection}/${slug}`;
      method = 'PUT';
      payload.expectedUpdatedAt = updatedAt;
    }

    const res = await fetch(url, {
      method,
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    setSaving(false);

    if (res.status === 422) {
      const j = (await res.json()) as { issues: typeof issues };
      setIssues(j.issues ?? []);
      setSaveError('字段校验未通过');
      return;
    }
    if (res.status === 412) {
      setSaveError('内容在你编辑期间被他人改动了。请刷新页面重试。');
      return;
    }
    if (res.status === 409) {
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      setSaveError(j.error || 'slug 已存在');
      return;
    }
    if (!res.ok) {
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      setSaveError(j.error || `保存失败 (${res.status})`);
      return;
    }

    const j = (await res.json()) as { slug: string; updatedAt: string; status: 'draft' | 'published' };
    if (mode === 'create') {
      window.location.href = `/admin/cms/${collection}/${j.slug}/edit`;
    } else {
      setUpdatedAt(j.updatedAt);
      setStatus(j.status);
      flashOK();
    }
  }

  if (loading) return <div class="text-sm text-gray-400">加载中…</div>;
  if (loadError) return <div class="text-sm text-red-500">{loadError}</div>;

  const issueByPath = new Map<string, string>();
  for (const i of issues) issueByPath.set(i.path.join('.'), i.message);

  return (
    <form onSubmit={(e) => onSave(e)} class="space-y-5 max-w-4xl">
      <div class="bg-white rounded-xl border border-gray-100 shadow-sm p-5 space-y-4">
        {fields.map((f) => (
          <FieldRow
            key={f.name}
            field={f}
            value={fm[f.name]}
            onChange={(v) => setField(f.name, v)}
            issue={issueByPath.get(f.name)}
          />
        ))}
      </div>

      <MarkdownEditor value={bodyMd} onInput={setBodyMd} />

      {saveError && (
        <div class="bg-red-50 border border-red-100 text-red-600 text-sm rounded-lg p-3">
          {saveError}
        </div>
      )}
      {issues.length > 0 && (
        <ul class="text-xs text-red-500 list-disc list-inside">
          {issues.map((i, idx) => (
            <li key={idx}><b>{i.path.join('.')}</b>: {i.message}</li>
          ))}
        </ul>
      )}

      <div class="flex items-center justify-between bg-white rounded-xl border border-gray-100 shadow-sm px-5 py-3">
        <div class="text-xs text-gray-500">
          状态：
          <span
            class={`ml-1 px-2 py-0.5 rounded text-[11px] ${
              status === 'published' ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-500'
            }`}
          >
            {status === 'published' ? '已发布' : '草稿'}
          </span>
          {mode === 'edit' && updatedAt && (
            <span class="ml-3 text-gray-400">最近更新 {updatedAt.slice(0, 16).replace('T', ' ')}</span>
          )}
        </div>
        <div class="flex gap-2">
          <a
            href={`/admin/cms/${collection}`}
            class="px-4 py-2 text-sm border border-gray-200 rounded-lg hover:border-gray-300 text-gray-600"
          >取消</a>
          <button
            type="submit"
            disabled={saving}
            class="px-4 py-2 text-sm border border-gray-200 rounded-lg hover:border-gray-300 disabled:opacity-50"
            onClick={(e) => onSave(e, 'draft')}
          >{saving ? '保存中…' : '保存草稿'}</button>
          <button
            type="button"
            disabled={saving}
            class="px-4 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
            onClick={(e) => onSave(e, 'published')}
          >{saving ? '保存中…' : '保存并发布'}</button>
        </div>
      </div>
    </form>
  );
}

// ─── helpers ────────────────────────────────────────────────────────────────

function initialFrontmatter(fields: FieldDescriptor[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of fields) {
    if (f.type === 'boolean') out[f.name] = false;
    else if (f.type === 'tags') out[f.name] = [];
    else if (f.type === 'number') out[f.name] = 0;
    else out[f.name] = '';
  }
  return out;
}

function flashOK() {
  const el = document.createElement('div');
  el.textContent = '已保存 ✓';
  el.className = 'fixed top-14 right-6 bg-green-50 border border-green-200 text-green-700 text-sm px-4 py-2 rounded-lg shadow-sm z-50';
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2000);
}

interface FieldRowProps {
  field: FieldDescriptor;
  value: unknown;
  onChange: (v: unknown) => void;
  issue?: string;
}

function FieldRow({ field, value, onChange, issue }: FieldRowProps) {
  return (
    <div>
      <label class="block">
        <span class="text-xs text-gray-500 font-medium block mb-1.5">
          {field.label}
          {field.required && <span class="text-red-500 ml-0.5">*</span>}
          <span class="ml-2 text-[10px] text-gray-300 font-mono">{field.name}</span>
        </span>
        <FieldInput field={field} value={value} onChange={onChange} />
      </label>
      {issue && <p class="text-xs text-red-500 mt-1">{issue}</p>}
    </div>
  );
}

function FieldInput({ field, value, onChange }: Omit<FieldRowProps, 'issue'>) {
  const baseClass = 'w-full border border-gray-200 rounded-md px-3 py-2 text-sm focus:outline-none focus:border-blue-500';
  switch (field.type) {
    case 'text':
      return (
        <input
          class={baseClass}
          type="text"
          value={(value as string) ?? ''}
          onInput={(e) => onChange((e.target as HTMLInputElement).value)}
        />
      );
    case 'textarea':
      return (
        <textarea
          class={`${baseClass} min-h-[72px]`}
          value={(value as string) ?? ''}
          onInput={(e) => onChange((e.target as HTMLTextAreaElement).value)}
        />
      );
    case 'datetime': {
      // Convert stored ISO/SQLite-datetime to <input type="datetime-local"> form.
      const local = isoToLocal(typeof value === 'string' ? value : '');
      return (
        <input
          class={baseClass}
          type="datetime-local"
          value={local}
          onInput={(e) => onChange(localToIso((e.target as HTMLInputElement).value))}
        />
      );
    }
    case 'number':
      return (
        <input
          class={baseClass}
          type="number"
          value={typeof value === 'number' ? value : 0}
          onInput={(e) => onChange(Number((e.target as HTMLInputElement).value))}
        />
      );
    case 'boolean':
      return (
        <input
          type="checkbox"
          class="w-4 h-4 text-blue-600"
          checked={!!value}
          onChange={(e) => onChange((e.target as HTMLInputElement).checked)}
        />
      );
    case 'tags':
      return <TagInput value={Array.isArray(value) ? (value as string[]) : []} onChange={onChange} />;
    case 'image':
      return <ImageField value={typeof value === 'string' ? value : ''} onChange={onChange} collection={field.name} />;
  }
}

function TagInput({ value, onChange }: { value: string[]; onChange: (v: unknown) => void }) {
  const [draft, setDraft] = useState('');
  function addTag() {
    const t = draft.trim();
    if (!t) return;
    if (value.includes(t)) { setDraft(''); return; }
    onChange([...value, t]);
    setDraft('');
  }
  return (
    <div class="border border-gray-200 rounded-md p-2 flex flex-wrap gap-1.5 items-center min-h-[40px]">
      {value.map((t, i) => (
        <span key={t} class="bg-blue-50 text-blue-700 text-xs px-2 py-0.5 rounded inline-flex items-center gap-1">
          {t}
          <button
            type="button"
            class="text-blue-400 hover:text-blue-600"
            onClick={() => onChange(value.filter((_, j) => j !== i))}
          >×</button>
        </span>
      ))}
      <input
        class="flex-1 min-w-[100px] outline-none text-sm py-1"
        placeholder="按 Enter 添加…"
        value={draft}
        onInput={(e) => setDraft((e.target as HTMLInputElement).value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            addTag();
          } else if (e.key === 'Backspace' && draft === '' && value.length > 0) {
            onChange(value.slice(0, -1));
          }
        }}
        onBlur={addTag}
      />
    </div>
  );
}

function ImageField({
  value,
  onChange,
  collection,
}: {
  value: string;
  onChange: (v: unknown) => void;
  collection: string;
}) {
  const [picking, setPicking] = useState(false);
  return (
    <>
      <div class="flex gap-2 items-start">
        <input
          class="flex-1 border border-gray-200 rounded-md px-3 py-2 text-sm focus:outline-none focus:border-blue-500"
          type="text"
          placeholder="https://media.example.com/foo.webp 或留空后从媒体库选"
          value={value}
          onInput={(e) => onChange((e.target as HTMLInputElement).value)}
        />
        <button
          type="button"
          class="px-3 py-2 text-sm border border-gray-200 rounded-md hover:border-gray-300 shrink-0"
          onClick={() => setPicking(true)}
        >📁 浏览</button>
        {value && (
          <a href={value} target="_blank" rel="noopener" class="shrink-0">
            <img src={value} alt="" class="w-16 h-16 object-cover rounded border border-gray-200" />
          </a>
        )}
      </div>
      <ImagePicker
        open={picking}
        collection={collection}
        onClose={() => setPicking(false)}
        onPick={(url) => onChange(url)}
      />
    </>
  );
}

function isoToLocal(iso: string): string {
  if (!iso) return '';
  // Accept "2026-05-04T12:00:00Z" or SQLite's "2026-05-04 12:00:00".
  const cleaned = iso.replace(' ', 'T');
  const d = new Date(cleaned);
  if (isNaN(d.getTime())) return '';
  // Trim seconds/ms; <input type="datetime-local"> wants "YYYY-MM-DDTHH:MM".
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function localToIso(local: string): string {
  if (!local) return '';
  return new Date(local).toISOString();
}
