import { useState, useEffect } from 'preact/hooks';

interface User {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  image: string | null;
  role: string;
  createdAt: string;
  updatedAt: string;
}

interface UserDetail extends User {
  inquiryCount: number;
  commentCount: number;
}

const ROLES = [
  { value: 'customer', label: 'Customer', color: 'bg-gray-50 text-gray-500' },
  { value: 'operator', label: 'Operator', color: 'bg-blue-50 text-blue-600' },
  { value: 'product', label: 'Product', color: 'bg-amber-50 text-amber-600' },
  { value: 'admin', label: 'Admin', color: 'bg-purple-50 text-purple-600' },
] as const;

export default function UserManager() {
  const [users, setUsers] = useState<User[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [offset, setOffset] = useState(0);
  const limit = 20;

  const [detailUser, setDetailUser] = useState<UserDetail | null>(null);
  const [showDetail, setShowDetail] = useState(false);
  const [editRole, setEditRole] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);

  // Create user modal
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'customer' as string,
  });
  const [creating, setCreating] = useState(false);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        limit: String(limit),
        offset: String(offset),
      });
      if (q) params.set('q', q);
      if (roleFilter) params.set('role', roleFilter);

      const res = await fetch(`/api/admin/users?${params}`, { credentials: 'include' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setUsers(data.users);
      setTotal(data.total);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [offset, roleFilter]);

  function search() {
    setOffset(0);
    load();
  }

  async function openDetail(user: User) {
    try {
      const res = await fetch(`/api/admin/users/${user.id}`, { credentials: 'include' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setDetailUser(data.user);
      setEditRole(data.user.role);
      setShowDetail(true);
    } catch (e) {
      alert('Failed to load user detail: ' + String(e));
    }
  }

  async function saveRole() {
    if (!detailUser || editRole === detailUser.role) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/users/${detailUser.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ role: editRole }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || `HTTP ${res.status}`);
      }
      setDetailUser({ ...detailUser, role: editRole });
      setUsers(users.map((u) => (u.id === detailUser.id ? { ...u, role: editRole } : u)));
    } catch (e) {
      alert('Failed to update role: ' + String(e));
    } finally {
      setSaving(false);
    }
  }

  async function deleteUser(id: string) {
    try {
      const res = await fetch(`/api/admin/users/${id}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || `HTTP ${res.status}`);
      }
      setUsers(users.filter((u) => u.id !== id));
      setTotal(total - 1);
      setDeleteConfirm(null);
      if (detailUser?.id === id) setShowDetail(false);
    } catch (e) {
      alert('Failed to delete user: ' + String(e));
    }
  }

  async function createUser() {
    setCreating(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(createForm),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || `HTTP ${res.status}`);
      }
      setShowCreate(false);
      setCreateForm({ name: '', email: '', password: '', role: 'customer' });
      load();
    } catch (e) {
      alert('创建失败: ' + String(e));
    } finally {
      setCreating(false);
    }
  }

  function roleBadgeClass(role: string): string {
    return ROLES.find((r) => r.value === role)?.color ?? 'bg-gray-50 text-gray-500';
  }

  function roleLabel(role: string): string {
    return ROLES.find((r) => r.value === role)?.label ?? role;
  }

  return (
    <div class="space-y-4">
      <div class="flex items-center gap-3 flex-wrap">
        <input
          class="border border-gray-200 rounded-md px-3 py-2 text-sm w-48"
          placeholder="搜索名称或邮箱..."
          value={q}
          onInput={(e) => setQ((e.target as HTMLInputElement).value)}
          onKeyDown={(e) => e.key === 'Enter' && search()}
        />
        <select
          class="border border-gray-200 rounded-md px-3 py-2 text-sm"
          value={roleFilter}
          onChange={(e) => { setRoleFilter((e.target as HTMLSelectElement).value); setOffset(0); }}
        >
          <option value="">全部角色</option>
          {ROLES.map((r) => (
            <option key={r.value} value={r.value}>{r.label}</option>
          ))}
        </select>
        <button
          onClick={search}
          class="bg-blue-600 text-white px-4 py-2 rounded-md text-sm hover:bg-blue-700"
        >搜索</button>
        <button
          onClick={() => setShowCreate(true)}
          class="bg-green-600 text-white px-4 py-2 rounded-md text-sm hover:bg-green-700 ml-auto"
        >+ 新建用户</button>
      </div>

      {error && <div class="bg-red-50 border border-red-100 text-red-600 text-sm rounded p-3">{error}</div>}

      {loading ? (
        <div class="text-center text-gray-400 text-sm py-12">加载中…</div>
      ) : (
        <div class="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
          <table class="w-full text-xs">
            <thead>
              <tr class="text-gray-400 bg-gray-50 border-b border-gray-100">
                <th class="text-left py-2.5 px-3">用户</th>
                <th class="text-left py-2.5 px-3">邮箱</th>
                <th class="text-center py-2.5 px-3">角色</th>
                <th class="text-center py-2.5 px-3">验证</th>
                <th class="text-left py-2.5 px-3">注册时间</th>
                <th class="text-right py-2.5 px-3">操作</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} class="border-b border-gray-50 hover:bg-gray-50">
                  <td class="py-2.5 px-3">
                    <div class="flex items-center gap-2">
                      {u.image ? (
                        <img src={u.image} alt="" class="w-6 h-6 rounded-full" />
                      ) : (
                        <div class="w-6 h-6 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center text-[10px] font-bold">
                          {u.name.charAt(0).toUpperCase()}
                        </div>
                      )}
                      <span class="font-medium text-gray-700">{u.name}</span>
                    </div>
                  </td>
                  <td class="py-2.5 px-3 text-gray-600">{u.email}</td>
                  <td class="text-center py-2.5 px-3">
                    <span class={`text-[10px] px-2 py-0.5 rounded ${roleBadgeClass(u.role)}`}>
                      {roleLabel(u.role)}
                    </span>
                  </td>
                  <td class="text-center py-2.5 px-3">
                    {u.emailVerified ? (
                      <span class="text-green-500">✓</span>
                    ) : (
                      <span class="text-gray-300">—</span>
                    )}
                  </td>
                  <td class="py-2.5 px-3 text-gray-400">{new Date(u.createdAt).toLocaleDateString()}</td>
                  <td class="text-right py-2.5 px-3">
                    <button
                      onClick={() => openDetail(u)}
                      class="text-blue-600 hover:underline text-[11px] mr-2"
                    >编辑</button>
                    <button
                      onClick={() => setDeleteConfirm(u.id)}
                      class="text-red-500 hover:underline text-[11px]"
                    >删除</button>
                  </td>
                </tr>
              ))}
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
        <span>第 {Math.floor(offset / limit) + 1} 页 ({users.length} / {total})</span>
        <button
          onClick={() => setOffset(offset + limit)}
          disabled={offset + limit >= total}
          class="px-3 py-1.5 border border-gray-200 rounded-md disabled:opacity-30"
        >下一页</button>
      </div>

      {/* Detail Modal */}
      {showDetail && detailUser && (
        <div class="fixed inset-0 bg-black/30 flex items-center justify-center z-50" onClick={() => setShowDetail(false)}>
          <div class="bg-white rounded-xl shadow-lg p-6 w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <div class="flex items-center justify-between mb-4">
              <h3 class="text-lg font-semibold text-gray-800">用户详情</h3>
              <button onClick={() => setShowDetail(false)} class="text-gray-400 hover:text-gray-600">✕</button>
            </div>

            <div class="space-y-3 text-sm">
              <div class="flex items-center gap-3">
                {detailUser.image ? (
                  <img src={detailUser.image} alt="" class="w-10 h-10 rounded-full" />
                ) : (
                  <div class="w-10 h-10 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center text-sm font-bold">
                    {detailUser.name.charAt(0).toUpperCase()}
                  </div>
                )}
                <div>
                  <div class="font-medium text-gray-800">{detailUser.name}</div>
                  <div class="text-gray-400 text-xs">{detailUser.email}</div>
                </div>
              </div>

              <div class="grid grid-cols-2 gap-3 bg-gray-50 rounded-lg p-3">
                <div class="text-center">
                  <div class="text-lg font-bold text-gray-700">{detailUser.inquiryCount}</div>
                  <div class="text-[10px] text-gray-400">询盘数</div>
                </div>
                <div class="text-center">
                  <div class="text-lg font-bold text-gray-700">{detailUser.commentCount}</div>
                  <div class="text-[10px] text-gray-400">评论数</div>
                </div>
              </div>

              <div>
                <label class="block text-xs text-gray-500 mb-1">角色</label>
                <div class="flex items-center gap-2">
                  <select
                    class="border border-gray-200 rounded-md px-3 py-2 text-sm flex-1"
                    value={editRole}
                    onChange={(e) => setEditRole((e.target as HTMLSelectElement).value)}
                  >
                    {ROLES.map((r) => (
                      <option key={r.value} value={r.value}>{r.label}</option>
                    ))}
                  </select>
                  <button
                    onClick={saveRole}
                    disabled={saving || editRole === detailUser.role}
                    class="bg-blue-600 text-white px-4 py-2 rounded-md text-sm hover:bg-blue-700 disabled:opacity-50"
                  >
                    {saving ? '保存中…' : '保存'}
                  </button>
                </div>
              </div>

              <div class="text-xs text-gray-400 space-y-1">
                <div>ID: <span class="font-mono">{detailUser.id}</span></div>
                <div>创建: {new Date(detailUser.createdAt).toLocaleString()}</div>
                <div>更新: {new Date(detailUser.updatedAt).toLocaleString()}</div>
                <div>邮箱验证: {detailUser.emailVerified ? '已验证' : '未验证'}</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create Modal */}
      {showCreate && (
        <div class="fixed inset-0 bg-black/30 flex items-center justify-center z-50" onClick={() => setShowCreate(false)}>
          <div class="bg-white rounded-xl shadow-lg p-6 w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
            <div class="flex items-center justify-between mb-4">
              <h3 class="text-lg font-semibold text-gray-800">新建用户</h3>
              <button onClick={() => setShowCreate(false)} class="text-gray-400 hover:text-gray-600">✕</button>
            </div>

            <div class="space-y-3 text-sm">
              <label class="block">
                <span class="text-xs text-gray-500 mb-1 block">名称 *</span>
                <input
                  class="w-full border border-gray-200 rounded-md px-3 py-2"
                  value={createForm.name}
                  onInput={(e) => setCreateForm({ ...createForm, name: (e.target as HTMLInputElement).value })}
                  placeholder="用户名称"
                />
              </label>
              <label class="block">
                <span class="text-xs text-gray-500 mb-1 block">邮箱 *</span>
                <input
                  type="email"
                  class="w-full border border-gray-200 rounded-md px-3 py-2"
                  value={createForm.email}
                  onInput={(e) => setCreateForm({ ...createForm, email: (e.target as HTMLInputElement).value })}
                  placeholder="user@example.com"
                />
              </label>
              <label class="block">
                <span class="text-xs text-gray-500 mb-1 block">密码 *</span>
                <input
                  type="password"
                  class="w-full border border-gray-200 rounded-md px-3 py-2"
                  value={createForm.password}
                  onInput={(e) => setCreateForm({ ...createForm, password: (e.target as HTMLInputElement).value })}
                  placeholder="至少6位"
                />
              </label>
              <label class="block">
                <span class="text-xs text-gray-500 mb-1 block">角色</span>
                <select
                  class="w-full border border-gray-200 rounded-md px-3 py-2"
                  value={createForm.role}
                  onChange={(e) => setCreateForm({ ...createForm, role: (e.target as HTMLSelectElement).value })}
                >
                  {ROLES.map((r) => (
                    <option key={r.value} value={r.value}>{r.label}</option>
                  ))}
                </select>
              </label>
            </div>

            <div class="flex justify-end gap-2 mt-6">
              <button onClick={() => setShowCreate(false)} class="px-4 py-2 text-sm text-gray-600 hover:bg-gray-50 rounded-md">取消</button>
              <button
                onClick={createUser}
                disabled={creating || !createForm.name || !createForm.email || !createForm.password}
                class="px-4 py-2 text-sm bg-green-600 text-white rounded-md hover:bg-green-700 disabled:opacity-50"
              >
                {creating ? '创建中…' : '创建用户'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirm */}
      {deleteConfirm && (
        <div class="fixed inset-0 bg-black/30 flex items-center justify-center z-50">
          <div class="bg-white rounded-xl shadow-lg p-6 w-full max-w-sm">
            <h3 class="text-lg font-semibold text-gray-800 mb-2">确认删除</h3>
            <p class="text-sm text-gray-500 mb-4">此操作将永久删除该用户及其所有会话。不可撤销。</p>
            <div class="flex justify-end gap-2">
              <button
                onClick={() => setDeleteConfirm(null)}
                class="px-4 py-2 text-sm text-gray-600 hover:bg-gray-50 rounded-md"
              >取消</button>
              <button
                onClick={() => deleteUser(deleteConfirm)}
                class="px-4 py-2 text-sm bg-red-600 text-white rounded-md hover:bg-red-700"
              >删除</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
