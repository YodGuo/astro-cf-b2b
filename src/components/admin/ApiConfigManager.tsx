import { useState, useEffect } from 'preact/hooks';

interface Config {
  provider: string;
  key: string;
  hasSecret: boolean;
  extra: string | null;
  enabled: boolean;
  updatedAt: string;
}

const PROVIDERS: {
  key: string;
  label: string;
  icon: string;
  fields: { name: string; label: string; type: string; placeholder: string }[];
}[] = [
  {
    key: 'deepseek',
    label: 'DeepSeek AI',
    icon: '🤖',
    fields: [
      { name: 'key', label: 'API Key', type: 'password', placeholder: 'sk-xxxxxxxxxxxxxxxxxxxx' },
      { name: 'extra', label: 'Base URL', type: 'url', placeholder: 'https://api.deepseek.com/v1' },
    ],
  },
  {
    key: 'tongyi',
    label: '通义万相',
    icon: '🎨',
    fields: [
      { name: 'key', label: 'API Key', type: 'password', placeholder: 'sk-xxxxxxxxxxxxxxxxxxxx' },
    ],
  },
  {
    key: 'unsplash',
    label: 'Unsplash',
    icon: '📷',
    fields: [
      { name: 'key', label: 'Access Key', type: 'password', placeholder: 'xxxxxxxxxxxxxxxxxxxx' },
    ],
  },
  {
    key: 'resend',
    label: 'Resend 邮件',
    icon: '📧',
    fields: [
      { name: 'key', label: 'API Key', type: 'password', placeholder: 're_xxxxxxxxxxxxxxxxxxxx' },
      { name: 'extra', label: '发件域名', type: 'text', placeholder: 'mail.yourdomain.com' },
    ],
  },
  {
    key: 'gsc',
    label: 'Google Search Console',
    icon: '🔍',
    fields: [
      { name: 'key', label: 'Client Email', type: 'email', placeholder: 'service@project.iam.gserviceaccount.com' },
      { name: 'secret', label: 'Private Key', type: 'password', placeholder: '-----BEGIN PRIVATE KEY-----' },
      { name: 'extra', label: 'Site URL', type: 'url', placeholder: 'sc-domain:example.com' },
    ],
  },
  {
    key: 'turnstile',
    label: 'Cloudflare Turnstile',
    icon: '🛡️',
    fields: [
      { name: 'key', label: 'Site Key', type: 'text', placeholder: '0x0000000000000000000000000000000000' },
      { name: 'secret', label: 'Secret Key', type: 'password', placeholder: '0x0000000000000000000000000000000000' },
    ],
  },
  {
    key: 'akismet',
    label: 'Akismet',
    icon: '🛡️',
    fields: [
      { name: 'key', label: 'API Key', type: 'password', placeholder: 'xxxxxxxxxxxx' },
    ],
  },
  {
    key: 'ga4',
    label: 'Google Analytics 4',
    icon: '📊',
    fields: [
      { name: 'key', label: 'Measurement ID', type: 'text', placeholder: 'G-XXXXXXXXXX' },
    ],
  },
  {
    key: 'clarity',
    label: 'Microsoft Clarity',
    icon: '👁️',
    fields: [
      { name: 'key', label: 'Project ID', type: 'text', placeholder: 'xxxxxxxxxx' },
    ],
  },
  {
    key: 'slack',
    label: 'Slack Webhook',
    icon: '💬',
    fields: [
      { name: 'key', label: 'Webhook URL', type: 'url', placeholder: 'https://hooks.slack.com/services/...' },
    ],
  },
  {
    key: 'discord',
    label: 'Discord Webhook',
    icon: '🎮',
    fields: [
      { name: 'key', label: 'Webhook URL', type: 'url', placeholder: 'https://discord.com/api/webhooks/...' },
    ],
  },
  {
    key: 'wecom',
    label: '企业微信 Webhook',
    icon: '📱',
    fields: [
      { name: 'key', label: 'Webhook URL', type: 'url', placeholder: 'https://qyapi.weixin.qq.com/cgi-bin/webhook/...' },
    ],
  },
];

export default function ApiConfigManager() {
  const [configs, setConfigs] = useState<Config[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState<Record<string, string>>({});
  const [enabled, setEnabled] = useState(true);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/api-configs', { credentials: 'include' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setConfigs(data.configs);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  function startEdit(provider: string) {
    const config = configs.find((c) => c.provider === provider);
    const providerDef = PROVIDERS.find((p) => p.key === provider);

    const initialForm: Record<string, string> = {};
    providerDef?.fields.forEach((f) => {
      initialForm[f.name] = '';
    });

    if (config) {
      initialForm.key = '';
      if (config.extra) initialForm.extra = config.extra;
    }

    setForm(initialForm);
    setEnabled(config?.enabled ?? true);
    setEditing(provider);
  }

  async function save() {
    if (!editing) return;
    setSaving(true);
    setError(null);
    try {
      const payload: Record<string, unknown> = { enabled };
      if (form.key) payload.key = form.key;
      if (form.secret) payload.secret = form.secret;
      if (form.extra !== undefined) payload.extra = form.extra;

      const res = await fetch(`/api/admin/api-configs/${editing}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || `HTTP ${res.status}`);
      }
      setEditing(null);
      load();
    } catch (e) {
      alert('保存失败: ' + String(e));
    } finally {
      setSaving(false);
    }
  }

  async function toggleEnabled(provider: string, current: boolean) {
    try {
      const res = await fetch(`/api/admin/api-configs/${provider}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ enabled: !current }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setConfigs(configs.map((c) => (c.provider === provider ? { ...c, enabled: !current } : c)));
    } catch (e) {
      alert('切换失败: ' + String(e));
    }
  }

  function getConfig(provider: string): Config | undefined {
    return configs.find((c) => c.provider === provider);
  }

  return (
    <div class="space-y-4">
      {error && <div class="bg-red-50 border border-red-100 text-red-600 text-sm rounded p-3">{error}</div>}

      {loading ? (
        <div class="text-center text-gray-400 text-sm py-12">加载中…</div>
      ) : (
        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {PROVIDERS.map((p) => {
            const config = getConfig(p.key);
            return (
              <div
                key={p.key}
                class={`bg-white border rounded-xl shadow-sm p-5 ${config?.enabled ? 'border-gray-100' : 'border-gray-200 opacity-60'}`}
              >
                <div class="flex items-center justify-between mb-3">
                  <div class="flex items-center gap-2">
                    <span class="text-xl">{p.icon}</span>
                    <span class="font-medium text-gray-800 text-sm">{p.label}</span>
                  </div>
                  <div class="flex items-center gap-2">
                    {config && (
                      <button
                        onClick={() => toggleEnabled(p.key, config.enabled)}
                        class={`text-[10px] px-2 py-0.5 rounded ${config.enabled ? 'bg-green-50 text-green-600' : 'bg-gray-100 text-gray-400'}`}
                      >
                        {config.enabled ? '已启用' : '已禁用'}
                      </button>
                    )}
                    {!config && (
                      <span class="text-[10px] bg-gray-50 text-gray-400 px-2 py-0.5 rounded">未配置</span>
                    )}
                  </div>
                </div>

                <div class="text-xs text-gray-500 space-y-1 mb-3">
                  {config ? (
                    <>
                      <div>Key: <span class="font-mono">{config.key}</span></div>
                      {config.hasSecret && <div>Secret: <span class="font-mono">****</span></div>}
                      {config.extra && <div>Extra: {config.extra}</div>}
                      <div class="text-gray-400">更新: {new Date(config.updatedAt).toLocaleString()}</div>
                    </>
                  ) : (
                    <div class="text-gray-400 italic">尚未配置</div>
                  )}
                </div>

                <button
                  onClick={() => startEdit(p.key)}
                  class="w-full text-center text-xs text-blue-600 hover:bg-blue-50 py-2 rounded-md border border-blue-100"
                >
                  {config ? '编辑配置' : '添加配置'}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Edit Modal */}
      {editing && (
        <div class="fixed inset-0 bg-black/30 flex items-center justify-center z-50" onClick={() => setEditing(null)}>
          <div class="bg-white rounded-xl shadow-lg p-6 w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <div class="flex items-center justify-between mb-4">
              <h3 class="text-lg font-semibold text-gray-800">
                {PROVIDERS.find((p) => p.key === editing)?.icon} {' '}
                {PROVIDERS.find((p) => p.key === editing)?.label} 配置
              </h3>
              <button onClick={() => setEditing(null)} class="text-gray-400 hover:text-gray-600">✕</button>
            </div>

            <div class="space-y-3 text-sm">
              {PROVIDERS.find((p) => p.key === editing)?.fields.map((f) => (
                <label class="block" key={f.name}>
                  <span class="text-xs text-gray-500 mb-1 block">{f.label}</span>
                  <input
                    type={f.type}
                    class="w-full border border-gray-200 rounded-md px-3 py-2 text-sm font-mono"
                    placeholder={f.placeholder}
                    value={form[f.name] ?? ''}
                    onInput={(e) => setForm({ ...form, [f.name]: (e.target as HTMLInputElement).value })}
                  />
                </label>
              ))}

              <label class="flex items-center gap-2 mt-2">
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) => setEnabled((e.target as HTMLInputElement).checked)}
                />
                <span class="text-xs text-gray-600">启用此 API</span>
              </label>
            </div>

            <div class="flex justify-end gap-2 mt-6">
              <button onClick={() => setEditing(null)} class="px-4 py-2 text-sm text-gray-600 hover:bg-gray-50 rounded-md">取消</button>
              <button
                onClick={save}
                disabled={saving}
                class="px-4 py-2 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50"
              >
                {saving ? '保存中…' : '保存'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
