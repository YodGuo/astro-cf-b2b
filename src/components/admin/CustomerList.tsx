import { useState, useEffect } from 'preact/hooks';

interface Customer {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  createdAt: string;
  inquiryCount: number;
}

export default function CustomerList() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [offset, setOffset] = useState(0);
  const limit = 20;

  // Create customer modal
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState({
    name: '',
    email: '',
    password: '',
  });
  const [creating, setCreating] = useState(false);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        limit: String(limit),
        offset: String(offset),
        role: 'customer',
      });
      if (q) params.set('q', q);

      const res = await fetch(`/api/admin/users?${params}`, { credentials: 'include' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setCustomers(data.users);
      setTotal(data.total);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [offset]);

  function search() {
    setOffset(0);
    load();
  }

  async function createCustomer() {
    setCreating(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ ...createForm, role: 'customer' }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || `HTTP ${res.status}`);
      }
      setShowCreate(false);
      setCreateForm({ name: '', email: '', password: '' });
      load();
    } catch (e) {
      alert('创建失败: ' + String(e));
    } finally {
      setCreating(false);
    }
  }

  function generateRandomPassword(): string {
    const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let pwd = '';
    for (let i = 0; i < 10; i++) {
      pwd += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return pwd;
  }

  function generateTestAccount() {
    const timestamp = Date.now().toString(36);
    setCreateForm({
      name: `Test Customer ${timestamp}`,
      email: `customer_${timestamp}@test.com`,
      password: generateRandomPassword(),
    });
    setShowCreate(true);
  }

  return (
    <div class="space-y-4">
      <div class="flex items-center gap-3 flex-wrap">
        <input
          class="border border-gray-200 rounded-md px-3 py-2 text-sm w-48"
          placeholder="搜索客户名称或邮箱..."
          value={q}
          onInput={(e) => setQ((e.target as HTMLInputElement).value)}
          onKeyDown={(e) => e.key === 'Enter' && search()}
        />
        <button
          onClick={search}
          class="bg-blue-600 text-white px-4 py-2 rounded-md text-sm hover:bg-blue-700"
        >搜索</button>
        <button
          onClick={generateTestAccount}
          class="bg-amber-600 text-white px-4 py-2 rounded-md text-sm hover:bg-amber-700"
          title="自动生成测试客户账号"
        >⚡ 生成测试账号</button>
        <button
          onClick={() => { setCreateForm({ name: '', email: '', password: '' }); setShowCreate(true); }}
          class="bg-green-600 text-white px-4 py-2 rounded-md text-sm hover:bg-green-700 ml-auto"
        >+ 新建客户</button>
      </div>

      {error && <div class="bg-red-50 border border-red-100 text-red-600 text-sm rounded p-3">{error}</div>}

      {loading ? (
        <div class="text-center text-gray-400 text-sm py-12">加载中…</div>
      ) : (
        <div class="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
          <table class="w-full text-xs">
            <thead>
              <tr class="text-gray-400 bg-gray-50 border-b border-gray-100">
                <th class="text-left py-2.5 px-3">客户</th>
                <th class="text-left py-2.5 px-3">邮箱</th>
                <th class="text-center py-2.5 px-3">验证</th>
                <th class="text-center py-2.5 px-3">询盘数</th>
                <th class="text-left py-2.5 px-3">注册时间</th>
              </tr>
            </thead>
            <tbody>
              {customers.map((c) => (
                <tr key={c.id} class="border-b border-gray-50 hover:bg-gray-50">
                  <td class="py-2.5 px-3">
                    <div class="flex items-center gap-2">
                      <div class="w-6 h-6 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center text-[10px] font-bold">
                        {c.name.charAt(0).toUpperCase()}
                      </div>
                      <span class="font-medium text-gray-700">{c.name}</span>
                    </div>
                  </td>
                  <td class="py-2.5 px-3 text-gray-600">{c.email}</td>
                  <td class="text-center py-2.5 px-3">
                    {c.emailVerified ? (
                      <span class="text-green-500">✓</span>
                    ) : (
                      <span class="text-gray-300">—</span>
                    )}
                  </td>
                  <td class="text-center py-2.5 px-3 font-medium">{c.inquiryCount ?? 0}</td>
                  <td class="py-2.5 px-3 text-gray-400">{new Date(c.createdAt).toLocaleDateString()}</td>
                </tr>
              ))}
              {customers.length === 0 && (
                <tr>
                  <td colSpan={5} class="text-center py-12 text-gray-400 text-sm">
                    暂无客户数据
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      <div class="flex justify-between items-center text-xs text-gray-400">
        <button
          onClick={() => setOffset(Math.max(0, offset - limit))}
          disabled={offset === 0}
          class="px-3 py-1.5 border border-gray-200 rounded-md disabled:opacity-30"
        >上一页</button>
        <span>第 {Math.floor(offset / limit) + 1} 页 ({customers.length} / {total})</span>
        <button
          onClick={() => setOffset(offset + limit)}
          disabled={offset + limit >= total}
          class="px-3 py-1.5 border border-gray-200 rounded-md disabled:opacity-30"
        >下一页</button>
      </div>

      {/* Create Modal */}
      {showCreate && (
        <div class="fixed inset-0 bg-black/30 flex items-center justify-center z-50" onClick={() => setShowCreate(false)}>
          <div class="bg-white rounded-xl shadow-lg p-6 w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
            <div class="flex items-center justify-between mb-4">
              <h3 class="text-lg font-semibold text-gray-800">新建客户账号</h3>
              <button onClick={() => setShowCreate(false)} class="text-gray-400 hover:text-gray-600">✕</button>
            </div>

            <div class="space-y-3 text-sm">
              <label class="block">
                <span class="text-xs text-gray-500 mb-1 block">名称 *</span>
                <input
                  class="w-full border border-gray-200 rounded-md px-3 py-2"
                  value={createForm.name}
                  onInput={(e) => setCreateForm({ ...createForm, name: (e.target as HTMLInputElement).value })}
                  placeholder="客户名称"
                />
              </label>
              <label class="block">
                <span class="text-xs text-gray-500 mb-1 block">邮箱 *</span>
                <input
                  type="email"
                  class="w-full border border-gray-200 rounded-md px-3 py-2"
                  value={createForm.email}
                  onInput={(e) => setCreateForm({ ...createForm, email: (e.target as HTMLInputElement).value })}
                  placeholder="customer@example.com"
                />
              </label>
              <label class="block">
                <span class="text-xs text-gray-500 mb-1 block">密码 *</span>
                <div class="flex gap-2">
                  <input
                    type="text"
                    class="flex-1 border border-gray-200 rounded-md px-3 py-2 font-mono text-xs"
                    value={createForm.password}
                    onInput={(e) => setCreateForm({ ...createForm, password: (e.target as HTMLInputElement).value })}
                    placeholder="至少6位"
                  />
                  <button
                    type="button"
                    onClick={() => setCreateForm({ ...createForm, password: generateRandomPassword() })}
                    class="px-3 py-2 text-xs bg-gray-100 rounded-md hover:bg-gray-200"
                  >随机</button>
                </div>
              </label>
            </div>

            <div class="flex justify-end gap-2 mt-6">
              <button onClick={() => setShowCreate(false)} class="px-4 py-2 text-sm text-gray-600 hover:bg-gray-50 rounded-md">取消</button>
              <button
                onClick={createCustomer}
                disabled={creating || !createForm.name || !createForm.email || !createForm.password}
                class="px-4 py-2 text-sm bg-green-600 text-white rounded-md hover:bg-green-700 disabled:opacity-50"
              >
                {creating ? '创建中…' : '创建客户'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
