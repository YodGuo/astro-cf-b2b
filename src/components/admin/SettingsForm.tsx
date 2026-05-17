import { useEffect, useState } from 'preact/hooks';

interface SocialLinks {
  linkedin: string;
  youtube: string;
  twitter: string;
}
interface Settings {
  siteName: string;
  tagline: string;
  contactEmail: string;
  contactPhone: string;
  logoUrl: string;
  copyrightText: string;
  aboutContent: string;
  homeHeroTitle: string;
  homeHeroSubtext: string;
  socialLinks: SocialLinks;
  publicDomain: string;
  adminDomain: string;
}

interface SaveError {
  error?: string;
  issues?: { path: (string | number)[]; message: string }[];
}

const EMPTY: Settings = {
  siteName: '',
  tagline: '',
  contactEmail: '',
  contactPhone: '',
  logoUrl: '',
  copyrightText: '',
  aboutContent: '',
  homeHeroTitle: '',
  homeHeroSubtext: '',
  socialLinks: { linkedin: '', youtube: '', twitter: '' },
  publicDomain: '',
  adminDomain: '',
};

type TabKey = 'basic' | 'hero' | 'contact' | 'about' | 'social' | 'footer' | 'domains';

const TABS: { key: TabKey; label: string }[] = [
  { key: 'basic', label: '基础信息' },
  { key: 'hero', label: '首页 Hero' },
  { key: 'contact', label: '联系方式' },
  { key: 'about', label: '关于我们' },
  { key: 'social', label: '社媒链接' },
  { key: 'footer', label: '页脚版权' },
  { key: 'domains', label: '域名设置' },
];

export default function SettingsForm() {
  const [data, setData] = useState<Settings | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [saved, setSaved] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [issues, setIssues] = useState<Map<string, string>>(new Map());
  const [tab, setTab] = useState<TabKey>('basic');

  useEffect(() => {
    setLoadError(null);
    fetch('/api/admin/settings', { credentials: 'include' })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const j = (await res.json()) as { settings: Settings };
        setData({ ...EMPTY, ...j.settings, socialLinks: { ...EMPTY.socialLinks, ...(j.settings.socialLinks ?? {}) } });
      })
      .catch((e) => setLoadError(String(e instanceof Error ? e.message : e)));
  }, []);

  function patch(partial: Partial<Settings>) {
    setData((d) => (d ? { ...d, ...partial } : d));
    setSaved(false);
  }
  function patchSocial(partial: Partial<SocialLinks>) {
    setData((d) => (d ? { ...d, socialLinks: { ...d.socialLinks, ...partial } } : d));
    setSaved(false);
  }

  async function onSubmit(e: Event) {
    e.preventDefault();
    if (!data) return;
    setSubmitting(true);
    setSubmitError(null);
    setIssues(new Map());
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(data),
      });
      if (res.status === 422) {
        const j = (await res.json()) as SaveError;
        const m = new Map<string, string>();
        for (const i of j.issues ?? []) m.set(i.path.join('.'), i.message);
        setIssues(m);
        setSubmitError('部分字段需要修正。');
        return;
      }
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as SaveError;
        setSubmitError(j.error ?? `保存失败 (${res.status})`);
        return;
      }
      setSaved(true);
    } catch (err) {
      setSubmitError(String(err instanceof Error ? err.message : err));
    } finally {
      setSubmitting(false);
    }
  }

  if (loadError) {
    return <p class="text-sm text-red-600">加载设置失败: {loadError}</p>;
  }
  if (!data) {
    return <p class="text-sm text-gray-400">加载中…</p>;
  }

  return (
    <form onSubmit={onSubmit} class="max-w-3xl">
      {saved && (
        <div class="bg-green-50 border border-green-100 text-green-800 text-sm rounded p-3 mb-4">
          ✓ 已保存到数据库与 KV 缓存。点击右上角 <strong>发布并部署</strong> 才能让前台静态页面看到最新值。
        </div>
      )}
      {submitError && (
        <div class="bg-red-50 border border-red-100 text-red-600 text-sm rounded p-3 mb-4">{submitError}</div>
      )}

      <div class="flex gap-1 bg-gray-100 rounded-lg p-1 mb-5">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            class={`px-4 py-1.5 text-sm rounded-md transition ${tab === t.key ? 'bg-white shadow-sm text-gray-800 font-medium' : 'text-gray-500 hover:text-gray-700'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div class="bg-white border border-gray-100 rounded-xl shadow-sm p-5 space-y-4">
        {tab === 'basic' && (
          <>
            <Field label="站点名称 *" issue={issues.get('siteName')}>
              <input
                required maxLength={80}
                class="input"
                value={data.siteName}
                onInput={(e) => patch({ siteName: (e.target as HTMLInputElement).value })}
              />
            </Field>
            <Field label="副标题 / Tagline" issue={issues.get('tagline')} hint="出现在首页 hero 与 OG 描述">
              <input
                maxLength={200}
                class="input"
                value={data.tagline}
                onInput={(e) => patch({ tagline: (e.target as HTMLInputElement).value })}
              />
            </Field>
            <Field label="Logo URL" issue={issues.get('logoUrl')} hint="留空使用文字 logo">
              <input
                type="url" placeholder="https://media.example.com/logo.svg"
                class="input"
                value={data.logoUrl}
                onInput={(e) => patch({ logoUrl: (e.target as HTMLInputElement).value })}
              />
            </Field>
          </>
        )}

        {tab === 'hero' && (
          <>
            <Field label="Hero 标题" issue={issues.get('homeHeroTitle')} hint="留空使用副标题作为默认标题">
              <input
                maxLength={120}
                class="input"
                value={data.homeHeroTitle}
                onInput={(e) => patch({ homeHeroTitle: (e.target as HTMLInputElement).value })}
                placeholder={data.tagline || 'Enter custom hero title'}
              />
            </Field>
            <Field label="Hero 副标题" issue={issues.get('homeHeroSubtext')}>
              <textarea
                rows={4}
                maxLength={500}
                class="input"
                value={data.homeHeroSubtext}
                onInput={(e) => patch({ homeHeroSubtext: (e.target as HTMLTextAreaElement).value })}
                placeholder="Brief description under the hero title…"
              />
            </Field>
          </>
        )}

        {tab === 'contact' && (
          <>
            <Field label="联系邮箱" issue={issues.get('contactEmail')}>
              <input
                type="email" maxLength={200}
                class="input"
                value={data.contactEmail}
                onInput={(e) => patch({ contactEmail: (e.target as HTMLInputElement).value })}
              />
            </Field>
            <Field label="联系电话" issue={issues.get('contactPhone')}>
              <input
                maxLength={40}
                class="input"
                value={data.contactPhone}
                onInput={(e) => patch({ contactPhone: (e.target as HTMLInputElement).value })}
              />
            </Field>
          </>
        )}

        {tab === 'about' && (
          <>
            <Field label="正文内容" hint="About 页面正文，支持 Markdown / HTML">
              <textarea
                rows={20}
                maxLength={50000}
                class="input font-mono text-xs"
                value={data.aboutContent}
                onInput={(e) => patch({ aboutContent: (e.target as HTMLTextAreaElement).value })}
                placeholder={`<h2>Who We Are</h2>\n<p>Write your company introduction here…</p>`}
              />
            </Field>
          </>
        )}

        {tab === 'social' && (
          <>
            <Field label="LinkedIn URL" issue={issues.get('socialLinks.linkedin')}>
              <input
                type="url" placeholder="https://linkedin.com/company/..."
                class="input"
                value={data.socialLinks.linkedin}
                onInput={(e) => patchSocial({ linkedin: (e.target as HTMLInputElement).value })}
              />
            </Field>
            <Field label="YouTube URL" issue={issues.get('socialLinks.youtube')}>
              <input
                type="url" placeholder="https://youtube.com/@..."
                class="input"
                value={data.socialLinks.youtube}
                onInput={(e) => patchSocial({ youtube: (e.target as HTMLInputElement).value })}
              />
            </Field>
            <Field label="Twitter / X URL" issue={issues.get('socialLinks.twitter')}>
              <input
                type="url" placeholder="https://twitter.com/..."
                class="input"
                value={data.socialLinks.twitter}
                onInput={(e) => patchSocial({ twitter: (e.target as HTMLInputElement).value })}
              />
            </Field>
          </>
        )}

        {tab === 'footer' && (
          <>
            <Field label="自定义版权文案" issue={issues.get('copyrightText')} hint="留空自动生成「© 2026 站点名称. All rights reserved.」">
              <input
                maxLength={200}
                class="input"
                value={data.copyrightText}
                onInput={(e) => patch({ copyrightText: (e.target as HTMLInputElement).value })}
              />
            </Field>
          </>
        )}

        {tab === 'domains' && (
          <>
            <Field label="前台域名" issue={issues.get('publicDomain')} hint="例如：xxxx.com（不含 https://）。留空则不限制域名访问">
              <input
                maxLength={120}
                class="input"
                value={data.publicDomain}
                onInput={(e) => patch({ publicDomain: (e.target as HTMLInputElement).value })}
                placeholder="xxxx.com"
              />
            </Field>
            <Field label="后台域名" issue={issues.get('adminDomain')} hint="例如：cms.xxxx.com（不含 https://）。留空则不限制域名访问">
              <input
                maxLength={120}
                class="input"
                value={data.adminDomain}
                onInput={(e) => patch({ adminDomain: (e.target as HTMLInputElement).value })}
                placeholder="cms.xxxx.com"
              />
            </Field>
            <div class="bg-amber-50 border border-amber-100 rounded-lg p-3 text-[12px] text-amber-800">
              <strong>域名分离规则说明：</strong>
              <ul class="list-disc list-inside mt-1 space-y-0.5">
                <li>设置前台域名后，访问后台路径 (/admin/*) 将返回 404</li>
                <li>设置后台域名后，仅该域名可访问后台，前台页面返回 404</li>
                <li>本地调试环境（127.0.0.1 / localhost）不受限制</li>
                <li>留空则关闭域名分离功能</li>
              </ul>
            </div>
          </>
        )}
      </div>

      <div class="flex items-center justify-end gap-3 pt-5">
        <button
          type="submit"
          disabled={submitting}
          class="bg-blue-600 hover:bg-blue-700 text-white px-5 py-2 rounded-md text-sm font-medium disabled:opacity-50"
        >{submitting ? '保存中…' : '保存设置'}</button>
      </div>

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
    </form>
  );
}

function Field({
  label,
  hint,
  issue,
  children,
}: {
  label: string;
  hint?: string;
  issue?: string;
  children: preact.ComponentChildren;
}) {
  return (
    <label class="block">
      <span class="text-xs text-gray-600 mb-1.5 block">{label}</span>
      {children}
      {hint && !issue && <p class="text-[11px] text-gray-400 mt-1">{hint}</p>}
      {issue && <p class="text-xs text-red-500 mt-1">{issue}</p>}
    </label>
  );
}
