import { useRef, useState } from 'preact/hooks';
import { fileSize, isImage, type MediaItem, useMedia } from './useMedia';

interface Props {
  open: boolean;
  collection?: string;
  onClose: () => void;
  onPick: (publicUrl: string) => void;
}

/**
 * Modal version of MediaLibrary used inside ContentEditor's image field.
 * Same data hook (useMedia), simpler UI: pick → close, or upload → auto-pick.
 */
export default function ImagePicker({ open, onClose, onPick, collection = 'misc' }: Props) {
  const { items, loading, upload } = useMedia();
  const [filter, setFilter] = useState('');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  if (!open) return null;

  async function onFile(file: File) {
    setError(null);
    setUploading(true);
    try {
      const res = await upload(file, { collection });
      setUploading(false);
      onPick(res.publicUrl);
      onClose();
    } catch (err) {
      setUploading(false);
      setError(String(err instanceof Error ? err.message : err));
    }
  }

  const filtered = items.filter((i) => isImage(i) && (!filter || i.key.toLowerCase().includes(filter.toLowerCase())));

  return (
    <div
      class="fixed inset-0 bg-black/40 flex items-center justify-center z-50"
      onClick={onClose}
    >
      <div
        class="bg-white rounded-xl shadow-lg w-[min(900px,90vw)] max-h-[85vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div class="flex items-center justify-between px-5 py-3 border-b border-gray-100">
          <h2 class="font-semibold text-gray-700 text-sm">选择图片</h2>
          <button
            class="text-gray-400 hover:text-gray-600 text-lg leading-none"
            onClick={onClose}
          >×</button>
        </div>

        <div class="flex items-center gap-3 px-5 py-3 border-b border-gray-100">
          <input
            class="border border-gray-200 rounded-md px-3 py-1.5 text-sm flex-1"
            placeholder="搜索文件名…"
            value={filter}
            onInput={(e) => setFilter((e.target as HTMLInputElement).value)}
          />
          <button
            type="button"
            class="bg-blue-600 text-white text-sm px-3 py-1.5 rounded-md hover:bg-blue-700 disabled:opacity-50"
            disabled={uploading}
            onClick={() => fileInput.current?.click()}
          >{uploading ? '上传中…' : '+ 上传新图'}</button>
          <input
            ref={fileInput}
            type="file"
            class="hidden"
            accept="image/jpeg,image/png,image/webp,image/avif,image/svg+xml"
            onChange={(e) => {
              const f = (e.target as HTMLInputElement).files?.[0];
              if (f) onFile(f);
              (e.target as HTMLInputElement).value = '';
            }}
          />
        </div>

        {error && (
          <div class="mx-5 mt-3 bg-red-50 border border-red-100 text-red-600 text-sm rounded-lg p-2">
            {error}
          </div>
        )}

        <div class="overflow-auto p-5 flex-1">
          {loading && items.length === 0 ? (
            <div class="text-center text-gray-400 text-sm py-10">加载中…</div>
          ) : filtered.length === 0 ? (
            <div class="text-center text-gray-400 text-sm py-10">
              {items.length === 0 ? '还没有图片，点上面的"上传新图"' : '没有匹配的文件'}
            </div>
          ) : (
            <div class="grid grid-cols-3 sm:grid-cols-5 gap-3">
              {filtered.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  class="group bg-white rounded-lg border border-gray-100 overflow-hidden hover:border-blue-400 hover:shadow-sm transition text-left"
                  onClick={() => {
                    onPick(item.publicUrl);
                    onClose();
                  }}
                  title={item.key}
                >
                  <img
                    src={item.publicUrl}
                    alt={item.key}
                    class="h-24 w-full object-cover bg-gray-50"
                    loading="lazy"
                  />
                  <div class="px-2 py-1.5 flex items-center justify-between">
                    <span class="text-xs text-gray-500 truncate">{shortName(item.key)}</span>
                    <span class="text-[10px] text-gray-400 shrink-0 ml-1">{fileSize(item.size)}</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function shortName(key: string): string {
  return key.split('/').pop() ?? key;
}
