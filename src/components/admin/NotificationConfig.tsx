import { useState, useEffect } from 'preact/hooks';

interface Config {
  id: number;
  platform: string;
  name: string;
  webhookUrl: string;
  enabled: boolean;
  events: string[];
  createdAt: string;
  updatedAt: string;
}

const PLATFORMS = [
  { value: 'slack', label: 'Slack', icon: '💬' },
  { value: 'discord', label: 'Discord', icon: '🎮' },
  { value: 'wecom', label: 'WeCom', icon: '📱' },
  { value: 'email', label: 'Email', icon: '📧' },
] as const;

const EVENTS = [
  { value: 'inquiry', label: '新询盘' },
  { value: 'comment', label: '新评论' },
  { value: 'deploy', label: '部署完成' },
  { value: 'user_signup', label: '用户注册' },
] as const;

export default function NotificationConfig() {
  const [configs, setConfigs] = useState<Config[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Config | null>(null);
  const [testingId, setTestingId] = useState<number | null>(null);

  const [form, setForm] = useState({
    platform: 'slack' as string,
    name: '',
    webhookUrl: '',
    enabled: true,
    events: [] as string[],
  });

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/notifications', { credentials: 'include' });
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

  function resetForm() {
    setForm({ platform: 'slack', name: '', webhookUrl: '', enabled: true, events: [] });
    setEditing(null);
  }

  function startEdit(c: Config) {
    setEditing(c);
    setForm({
      platform: c.platform,
      name: c.name,
      webhookUrl: c.webhookUrl,
      enabled: c.enabled,
      events: [...c.events],
    });
    setShowForm(true);
  }

  async function save() {
    setError(null);
    try {
      const url = editing
        ? `/api/admin/notifications/${editing.id}`
        : '/api/admin/notifications';
      const method = editing ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(form),
      });

      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || `HTTP ${res.status}`);
      }

      resetForm();
      setShowForm(false);
      load();
    } catch (e) {
      setError(String(e));
    }
  }

  async function remove(id: number) {
    if (!confirm('确认删除此通知配置?')) return;
    try {
      const res = await fetch(`/api/admin/notifications/${id}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      load();
    } catch (e) {
      alert('删除失败: ' + String(e));
    }
  }

  async function test(id: number) {
    setTestingId(id);
    try {
      const res = await fetch(`/api/admin/notifications/${id}/test`, {
        method: 'POST',
        credentials: 'include',
      });
      const data = await res.json();
      if (data.ok) {
        alert('测试消息发送成功!');
      } else {
        alert('测试失败: ' + (data.error || 'Unknown error'));
      }
    } catch (e) {
      alert('测试请求失败: ' + String(e));
    } finally {
      setTestingId(null);
    }
  }

  function toggleEvent(event: string) {
    setForm((f) => ({
      ...f,
      events: f.events.includes(event)
        ? f.events.filter((e) => e !== event)
        : [...f.events, event],
    }));
  }

  return (
    <div class="space-y-4">
      <div class="flex items-center justify-between">
        <div class="text-sm text-gray-500">{configs.length} 个配置</div>
        <button
          onClick={() => { resetForm(); setShowForm(true); }}
          class="bg-blue-600 text-white px-4 py-2 rounded-md text-sm hover:bg-blue-700"
        >+ 添加配置</button>
      </div>

      {error && <div class="bg-red-50 border border-red-100 text-red-600 text-sm rounded p-3">{error}</div>}

      {loading ? (
        <div class="text-center text-gray-400 text-sm py-12">加载中…</div>
      ) : configs.length === 0 ? (
        <div class="text-center py-16 text-gray-400 text-sm">
          暂无通知配置。点击上方按钮添加 Slack / Discord / 企业微信 Webhook。
        </div>
      ) : (
        <div class="space-y-3">
          {configs.map((c) => (
            <div key={c.id} class="bg-white border border-gray-100 rounded-xl shadow-sm p-5">
              <div class="flex items-start justify-between">
                <div class="flex items-center gap-3">
                  <span class="text-xl">
                    {PLATFORMS.find((p) => p.value === c.platform)?.icon ?? '📡'}
                  </span>
                  <div>
                    <div class="font-medium text-gray-800">{c.name}</div>
                    <div class="text-xs text-gray-400 font-mono truncate max-w-[300px]">{c.webhookUrl}</div>
                    <div class="flex items-center gap-2 mt-1">
                      <span class={`text-[10px] px-2 py-0.5 rounded ${c.enabled ? 'bg-green-50 text-green-600' : 'bg-gray-100 text-gray-400'}`}>
                        {c.enabled ? '已启用' : '已禁用'}
                      </span>
                      {c.events.map((e) => (
                        <span key={e} class="text-[10px] bg-blue-50 text-blue-600 px-2 py-0.5 rounded">
                          {EVENTS.find((ev) => ev.value === e)?.label ?? e}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
                <div class="flex items-center gap-2 text-xs">
                  <button
                    onClick={() => test(c.id)}
                    disabled={testingId === c.id}
                    class="text-gray-500 hover:text-blue-600 disabled:opacity-50"
                  >
                    {testingId === c.id ? '测试中…' : '测试'}
                  </button>
                  <button onClick={() => startEdit(c)} class="text-blue-600 hover:underline">编辑</button>
                  <button onClick={() => remove(c.id)} class="text-red-500 hover:underline">删除</button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Form Modal */}
      {showForm && (
        <div class="fixed inset-0 bg-black/30 flex items-center justify-center z-50" onClick={() => setShowForm(false)}>
          <div class="bg-white rounded-xl shadow-lg p-6 w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <div class="flex items-center justify-between mb-4">
              <h3 class="text-lg font-semibold text-gray-800">
                {editing ? '编辑配置' : '添加通知配置'}
              </h3>
              <button onClick={() => setShowForm(false)} class="text-gray-400 hover:text-gray-600">✕</button>
            </div>

            <div class="space-y-3 text-sm">
              <label class="block">
                <span class="text-xs text-gray-500 mb-1 block">平台</span>
                <select
                  class="w-full border border-gray-200 rounded-md px-3 py-2"
                  value={form.platform}
                  onChange={(e) => setForm({ ...form, platform: (e.target as HTMLSelectElement).value })}
                >
                  {PLATFORMS.map((p) => (
                    <option key={p.value} value={p.value}>{p.icon} {p.label}</option>
                  ))}
                </select>
              </label>

              <label class="block">
                <span class="text-xs text-gray-500 mb-1 block">名称</span>
                <input
                  class="w-full border border-gray-200 rounded-md px-3 py-2"
                  value={form.name}
                  onInput={(e) => setForm({ ...form, name: (e.target as HTMLInputElement).value })}
                  placeholder="例如: 销售团队 Slack"
                />
              </label>

              <label class="block">
                <span class="text-xs text-gray-500 mb-1 block">Webhook URL</span>
                <input
                  class="w-full border border-gray-200 rounded-md px-3 py-2 font-mono text-xs"
                  value={form.webhookUrl}
                  onInput={(e) => setForm({ ...form, webhookUrl: (e.target as HTMLInputElement).value })}
                  placeholder="https://hooks.slack.com/services/..."
                />
              </label>

              <div>
                <span class="text-xs text-gray-500 mb-1 block">触发事件</span>
                <div class="flex flex-wrap gap-2">
                  {EVENTS.map((e) => (
                    <label key={e.value} class="flex items-center gap-1 text-xs bg-gray-50 px-3 py-1.5 rounded cursor-pointer hover:bg-gray-100">
                      <input
                        type="checkbox"
                        checked={form.events.includes(e.value)}
                        onChange={() => toggleEvent(e.value)}
                      />
                      {e.label}
                    </label>
                  ))}
                </div>
              </div>

              <label class="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={form.enabled}
                  onChange={(e) => setForm({ ...form, enabled: (e.target as HTMLInputElement).checked })}
                />
                <span class="text-xs text-gray-600">启用此配置</span>
              </label>
            </div>

            <div class="flex justify-end gap-2 mt-6">
              <button onClick={() => setShowForm(false)} class="px-4 py-2 text-sm text-gray-600 hover:bg-gray-50 rounded-md">取消</button>
              <button onClick={save} class="px-4 py-2 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700">保存</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
