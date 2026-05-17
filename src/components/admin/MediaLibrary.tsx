import { useRef, useState } from 'preact/hooks';
import { fileSize, isImage, type MediaItem, useMedia } from './useMedia';

/**
 * Full media library UI for /admin/media. Renders the upload zone, search +
 * type filter, file grid, and a selected-file detail panel — mirrors
 * ui-prototype.html L1024-1098.
 */
export default function MediaLibrary() {
  const { items, cursor, loading, error, loadMore, upload, remove } = useMedia();
  const [filter, setFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'image' | 'pdf'>('all');
  const [selected, setSelected] = useState<MediaItem | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  async function onFiles(files: FileList | File[]) {
    setUploadError(null);
    setUploading(true);
    try {
      for (const f of Array.from(files)) {
        await upload(f);
      }
    } catch (err) {
      setUploadError(String(err instanceof Error ? err.message : err));
    } finally {
      setUploading(false);
    }
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    const files = e.dataTransfer?.files;
    if (files?.length) onFiles(files);
  }

  function onCopy(url: string) {
    navigator.clipboard.writeText(url).catch(() => {});
  }

  async function onDelete(item: MediaItem) {
    if (!confirm(`确定删除 ${item.key}？此操作不可撤销。`)) return;
    try {
      await remove(item.key);
      if (selected?.key === item.key) setSelected(null);
    } catch (err) {
      alert(String(err instanceof Error ? err.message : err));
    }
  }

  const filtered = items.filter((i) => {
    if (filter && !i.key.toLowerCase().includes(filter.toLowerCase())) return false;
    if (typeFilter === 'image' && !isImage(i)) return false;
    if (typeFilter === 'pdf' && !i.key.toLowerCase().endsWith('.pdf')) return false;
    return true;
  });

  return (
    <div class="space-y-4">
      <div
        class="border-2 border-dashed border-blue-200 bg-blue-50 rounded-xl p-8 text-center cursor-pointer hover:border-blue-400 hover:bg-blue-100 transition"
        onClick={() => fileInput.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={onDrop}
      >
        <div class="text-3xl mb-2">📁</div>
        <p class="text-sm text-blue-600 font-medium">
          {uploading ? '上传中…' : '将文件拖拽至此处，或点击选择文件'}
        </p>
        <p class="text-xs text-gray-400 mt-1">支持 JPG / PNG / WebP / AVIF / SVG / PDF · 单文件最大 50MB</p>
        <input
          ref={fileInput}
          type="file"
          multiple
          class="hidden"
          accept="image/jpeg,image/png,image/webp,image/avif,image/svg+xml,application/pdf"
          onChange={(e) => {
            const files = (e.target as HTMLInputElement).files;
            if (files) onFiles(files);
            (e.target as HTMLInputElement).value = '';
          }}
        />
      </div>

      {uploadError && (
        <div class="bg-red-50 border border-red-100 text-red-600 text-sm rounded-lg p-3">
          {uploadError}
        </div>
      )}

      <div class="flex items-center gap-3">
        <input
          class="border border-gray-200 rounded-md px-3 py-1.5 text-sm flex-1"
          placeholder="搜索文件名…"
          value={filter}
          onInput={(e) => setFilter((e.target as HTMLInputElement).value)}
        />
        <select
          class="border border-gray-200 rounded-md px-3 py-1.5 text-sm"
          value={typeFilter}
          onChange={(e) => setTypeFilter((e.target as HTMLSelectElement).value as 'all' | 'image' | 'pdf')}
        >
          <option value="all">全部类型</option>
          <option value="image">图片</option>
          <option value="pdf">PDF</option>
        </select>
      </div>

      {error && <div class="text-sm text-red-500">{error}</div>}

      <div class="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
        {filtered.length === 0 && !loading && (
          <div class="col-span-full text-center text-gray-400 text-sm py-10">
            还没有上传任何文件。
          </div>
        )}
        {filtered.map((item) => (
          <div
            key={item.key}
            class={`bg-white rounded-lg border overflow-hidden cursor-pointer transition ${
              selected?.key === item.key
                ? 'border-blue-300 shadow-sm'
                : 'border-gray-100 hover:border-blue-300 hover:shadow-sm'
            }`}
            onClick={() => setSelected(item)}
          >
            {isImage(item) ? (
              <img
                src={item.publicUrl}
                alt={item.key}
                class="h-24 w-full object-cover bg-gray-50"
                loading="lazy"
              />
            ) : (
              <div class="h-24 w-full flex items-center justify-center bg-red-50 text-red-400 text-2xl">📄</div>
            )}
            <div class="p-2 text-xs text-gray-500 truncate">{shortName(item.key)}</div>
          </div>
        ))}
      </div>

      {cursor && (
        <div class="text-center">
          <button
            class="text-sm text-blue-600 hover:underline disabled:opacity-50"
            disabled={loading}
            onClick={loadMore}
          >{loading ? '加载中…' : '加载更多'}</button>
        </div>
      )}

      {selected && (
        <div class="bg-white rounded-xl border border-blue-200 shadow-sm p-4">
          <h3 class="font-semibold text-gray-700 text-sm mb-3">已选中：{shortName(selected.key)}</h3>
          <div class="flex gap-5">
            {isImage(selected) ? (
              <img
                src={selected.publicUrl}
                alt={selected.key}
                class="rounded-lg w-32 h-24 object-cover shrink-0 bg-gray-50"
              />
            ) : (
              <div class="rounded-lg w-32 h-24 flex items-center justify-center bg-red-50 text-red-400 text-2xl shrink-0">
                📄
              </div>
            )}
            <div class="flex-1 text-xs text-gray-500 space-y-1.5 min-w-0">
              <div>大小：{fileSize(selected.size)}</div>
              <div>上传时间：{selected.uploaded.slice(0, 16).replace('T', ' ')}</div>
              <div class="flex items-center gap-2 mt-2 min-w-0">
                <span class="shrink-0">访问链接：</span>
                <code class="bg-gray-100 px-2 py-0.5 rounded text-xs truncate min-w-0 flex-1">{selected.publicUrl}</code>
                <button
                  class="text-blue-600 shrink-0 hover:underline"
                  onClick={() => onCopy(selected.publicUrl)}
                >复制</button>
              </div>
              <div class="flex gap-2 mt-3">
                <button
                  class="text-xs border border-red-200 text-red-500 px-3 py-1.5 rounded hover:bg-red-50"
                  onClick={() => onDelete(selected)}
                >🗑 删除</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function shortName(key: string): string {
  return key.split('/').pop() ?? key;
}
