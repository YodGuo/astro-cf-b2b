import { useMemo, useState } from 'preact/hooks';
import { marked } from 'marked';
import DOMPurify from 'dompurify';

interface Props {
  value: string;
  onInput: (md: string) => void;
  /** Optional minimum textarea height in px. */
  minHeight?: number;
}

type Mode = 'edit' | 'preview' | 'split';

marked.setOptions({ gfm: true, breaks: false });

export default function MarkdownEditor({ value, onInput, minHeight = 360 }: Props) {
  const [mode, setMode] = useState<Mode>('edit');

  const html = useMemo(() => {
    try {
      const raw = marked.parse(value, { async: false }) as string;
      return DOMPurify.sanitize(raw);
    } catch (err) {
      return `<pre class="text-red-500 text-xs">${String(err)}</pre>`;
    }
  }, [value]);

  return (
    <div class="border border-gray-200 rounded-lg overflow-hidden bg-white">
      <div class="flex items-center justify-between px-3 py-1.5 border-b border-gray-100 bg-gray-50">
        <span class="text-xs text-gray-500 font-medium">正文 (Markdown)</span>
        <div class="flex gap-1 text-xs">
          {(['edit', 'split', 'preview'] as Mode[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              class={`px-2 py-0.5 rounded ${
                mode === m ? 'bg-blue-100 text-blue-700' : 'text-gray-500 hover:bg-gray-100'
              }`}
            >
              {m === 'edit' ? '编辑' : m === 'split' ? '分屏' : '预览'}
            </button>
          ))}
        </div>
      </div>
      <div class={mode === 'split' ? 'grid grid-cols-2 gap-0' : 'block'}>
        {(mode === 'edit' || mode === 'split') && (
          <textarea
            class="w-full p-3 text-sm font-mono leading-relaxed text-gray-800 outline-none resize-y"
            style={`min-height:${minHeight}px;${mode === 'split' ? 'border-right:1px solid #e5e7eb;' : ''}`}
            value={value}
            onInput={(e) => onInput((e.target as HTMLTextAreaElement).value)}
            placeholder="# 标题&#10;&#10;在这里写内容..."
          />
        )}
        {(mode === 'preview' || mode === 'split') && (
          <div
            class="p-4 prose prose-sm max-w-none text-gray-800 overflow-auto"
            style={`min-height:${minHeight}px;`}
            dangerouslySetInnerHTML={{ __html: html || '<p class="text-gray-400">空</p>' }}
          />
        )}
      </div>
    </div>
  );
}
