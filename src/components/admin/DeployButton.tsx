import { useEffect, useState } from 'preact/hooks';

/**
 * "Publish & redeploy" button for the admin top bar.
 *
 * POSTs to /api/admin/deploy → backend fires GitHub Repository Dispatch.
 * Three observable states the user cares about:
 *   - 200 ok           → "已触发，约 2 分钟后上线"
 *   - 503 not configured → GITHUB_TOKEN/GITHUB_REPO 没设；提示去配 secret
 *   - 502 dispatch failed → GitHub API 拒了；显示原文便于排查
 *
 * Idle banner auto-clears after 6 s so the bar isn't perma-noisy. We don't
 * track polling for the actual build status — Actions page is one click away
 * and our 10ms-CPU Worker shouldn't be in the polling business.
 */
type Status =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'ok'; ts: number }
  | { kind: 'error'; message: string };

export default function DeployButton() {
  const [status, setStatus] = useState<Status>({ kind: 'idle' });

  useEffect(() => {
    if (status.kind !== 'ok') return;
    const t = window.setTimeout(() => setStatus({ kind: 'idle' }), 6000);
    return () => window.clearTimeout(t);
  }, [status]);

  async function trigger() {
    if (status.kind === 'loading') return;
    if (!confirm('确认触发部署?\n\nGitHub Actions 会重建并发布静态站点,过程约 2 分钟。')) return;
    setStatus({ kind: 'loading' });
    try {
      const res = await fetch('/api/admin/deploy', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
      });
      if (res.ok) {
        setStatus({ kind: 'ok', ts: Date.now() });
        return;
      }
      // Distinguish "not configured" from "github said no"; both useful to surface.
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (res.status === 503) {
        setStatus({ kind: 'error', message: '未配置 GITHUB_TOKEN / GITHUB_REPO,先在 Pages 环境变量补上。' });
        return;
      }
      setStatus({ kind: 'error', message: body.error ?? `失败 (${res.status})` });
    } catch (err) {
      setStatus({ kind: 'error', message: String(err instanceof Error ? err.message : err) });
    }
  }

  const isLoading = status.kind === 'loading';
  const isOk = status.kind === 'ok';
  const isErr = status.kind === 'error';

  return (
    <div class="flex items-center gap-3">
      {isOk && (
        <span class="text-[11px] text-green-300">✓ 已触发,约 2 分钟后上线</span>
      )}
      {isErr && (
        <span class="text-[11px] text-red-300 max-w-[260px] truncate" title={status.message}>
          ⚠ {status.message}
        </span>
      )}
      <button
        type="button"
        onClick={trigger}
        disabled={isLoading}
        class="bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 rounded-md text-xs font-medium disabled:opacity-50"
        title="POST /api/admin/deploy → GitHub Repository Dispatch"
      >
        {isLoading ? '触发中…' : '发布并部署'}
      </button>
    </div>
  );
}
