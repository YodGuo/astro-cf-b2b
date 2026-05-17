import { useEffect, useState } from 'preact/hooks';

/**
 * Shared types for /api/admin/media list responses.
 */
export interface MediaItem {
  key: string;
  size: number;
  uploaded: string;
  httpEtag: string;
  publicUrl: string;
}

interface ListResponse {
  items: MediaItem[];
  cursor: string | null;
}

interface UploadResponse {
  key: string;
  publicUrl: string;
}

const ALLOWED_MIME = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
  'image/svg+xml',
  'application/pdf',
]);
const MAX_BYTES = 50 * 1024 * 1024;

interface UseMediaResult {
  items: MediaItem[];
  cursor: string | null;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
  loadMore: () => Promise<void>;
  upload: (file: File, opts?: { collection?: string }) => Promise<UploadResponse>;
  remove: (key: string) => Promise<void>;
}

/**
 * Backing store for the media library and image picker. Both components
 * share this hook so the grid stays in sync without a global store.
 */
export function useMedia(): UseMediaResult {
  const [items, setItems] = useState<MediaItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchPage = async (cur?: string): Promise<ListResponse | null> => {
    const qs = cur ? `?cursor=${encodeURIComponent(cur)}` : '';
    const res = await fetch(`/api/admin/media${qs}`, { credentials: 'include' });
    if (!res.ok) {
      setError(`列表加载失败 (${res.status})`);
      return null;
    }
    return (await res.json()) as ListResponse;
  };

  const reload = async () => {
    setLoading(true);
    setError(null);
    const page = await fetchPage();
    setLoading(false);
    if (!page) return;
    setItems(page.items);
    setCursor(page.cursor);
  };

  const loadMore = async () => {
    if (!cursor) return;
    setLoading(true);
    const page = await fetchPage(cursor);
    setLoading(false);
    if (!page) return;
    setItems((prev) => [...prev, ...page.items]);
    setCursor(page.cursor);
  };

  const upload = async (file: File, opts?: { collection?: string }): Promise<UploadResponse> => {
    if (!ALLOWED_MIME.has(file.type)) {
      throw new Error(`不支持的格式：${file.type || '(unknown)'}`);
    }
    if (file.size > MAX_BYTES) {
      throw new Error(`文件超过 ${(MAX_BYTES / 1024 / 1024).toFixed(0)}MB`);
    }
    const params = new URLSearchParams({
      filename: file.name,
      collection: opts?.collection ?? 'misc',
    });
    const res = await fetch(`/api/admin/media/upload?${params}`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': file.type },
      body: file,
    });
    if (!res.ok) {
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(j.error || `上传失败 (${res.status})`);
    }
    const data = (await res.json()) as UploadResponse;
    // Prepend the new file so it shows up in the grid immediately.
    setItems((prev) => [
      {
        key: data.key,
        publicUrl: data.publicUrl,
        size: file.size,
        uploaded: new Date().toISOString(),
        httpEtag: '',
      },
      ...prev,
    ]);
    return data;
  };

  const remove = async (key: string) => {
    const res = await fetch(`/api/admin/media/${encodeURI(key)}`, {
      method: 'DELETE',
      credentials: 'include',
    });
    if (!res.ok) {
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(j.error || `删除失败 (${res.status})`);
    }
    setItems((prev) => prev.filter((i) => i.key !== key));
  };

  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { items, cursor, loading, error, reload, loadMore, upload, remove };
}

export function isImage(item: MediaItem): boolean {
  const ext = item.key.split('.').pop()?.toLowerCase() ?? '';
  return ['jpg', 'jpeg', 'png', 'webp', 'avif', 'svg'].includes(ext);
}

export function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}
