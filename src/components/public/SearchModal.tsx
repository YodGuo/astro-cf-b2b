import { useEffect, useRef, useState } from 'preact/hooks';
import DOMPurify from 'dompurify';

interface PagefindResult {
  url: string;
  meta: { title: string };
  excerpt: string;
}

interface PagefindSearch {
  results: Array<{
    id: string;
    data: () => Promise<PagefindResult>;
  }>;
}

interface PagefindAPI {
  search: (query: string) => Promise<PagefindSearch>;
  debouncedSearch: (query: string) => Promise<PagefindSearch>;
}

interface Props {
  open: boolean;
  onClose: () => void;
}

export default function SearchModal({ open, onClose }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PagefindResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [pagefind, setPagefind] = useState<PagefindAPI | null>(null);
  const [initError, setInitError] = useState(false);

  // Load Pagefind when modal opens
  useEffect(() => {
    if (!open) return;
    setQuery('');
    setResults([]);
    setInitError(false);
    inputRef.current?.focus();

    if (typeof window === 'undefined') return;

    // Pagefind is loaded from /pagefind/pagefind.js after build
    if ((window as unknown as Record<string, unknown>).pagefind) {
      setPagefind((window as unknown as Record<string, unknown>).pagefind as PagefindAPI);
      return;
    }

    const script = document.createElement('script');
    script.src = '/pagefind/pagefind.js';
    script.type = 'text/javascript';
    script.onload = () => {
      const pf = (window as unknown as Record<string, unknown>).pagefind as PagefindAPI | undefined;
      if (pf) setPagefind(pf);
      else setInitError(true);
    };
    script.onerror = () => setInitError(true);
    document.head.appendChild(script);
  }, [open]);

  // Debounced search
  useEffect(() => {
    if (!pagefind || !query.trim()) {
      setResults([]);
      return;
    }
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const res = await pagefind.debouncedSearch(query.trim());
        const items: PagefindResult[] = [];
        for (const r of res.results.slice(0, 10)) {
          const data = await r.data();
          items.push(data);
        }
        setResults(items);
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [query, pagefind]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      class="fixed inset-0 z-50 flex items-start justify-center pt-[15vh] px-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* Backdrop */}
      <div class="absolute inset-0 bg-black/30 backdrop-blur-sm" />

      {/* Modal */}
      <div class="relative w-full max-w-xl bg-white rounded-xl shadow-2xl border border-gray-200/80 overflow-hidden">
        {/* Search input */}
        <div class="flex items-center gap-3 px-4 py-3 border-b border-gray-100">
          <svg class="w-5 h-5 text-gray-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>
          </svg>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
            placeholder="Search products, news, FAQ..."
            class="flex-1 text-[15px] outline-none bg-transparent placeholder:text-gray-400"
          />
          {loading && (
            <svg class="w-4 h-4 text-gray-400 animate-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M21 12a9 9 0 1 1-6.219-8.56" stroke-linecap="round"/>
            </svg>
          )}
          <button
            onClick={onClose}
            class="text-[11px] font-medium text-gray-400 hover:text-gray-700 px-2 py-1 rounded border border-gray-200 transition-colors"
          >
            ESC
          </button>
        </div>

        {/* Results */}
        <div class="max-h-[50vh] overflow-y-auto">
          {initError && (
            <div class="px-4 py-6 text-center text-[13px] text-gray-500">
              Search index not available. Please run <code class="bg-gray-100 px-1.5 py-0.5 rounded text-[12px]">npm run pagefind</code> after build.
            </div>
          )}

          {!initError && query.trim() === '' && (
            <div class="px-4 py-6 text-center text-[13px] text-gray-400">
              Type to search across the site...
            </div>
          )}

          {!initError && query.trim() !== '' && results.length === 0 && !loading && (
            <div class="px-4 py-6 text-center text-[13px] text-gray-400">
              No results for "{query.trim()}"
            </div>
          )}

          {results.length > 0 && (
            <div class="py-2">
              {results.map((r, i) => (
                <a
                  key={i}
                  href={r.url}
                  onClick={onClose}
                  class="block px-4 py-3 hover:bg-gray-50 transition-colors border-b border-gray-50 last:border-0"
                >
                  <div class="text-[13px] font-medium text-gray-900 mb-0.5">{r.meta.title}</div>
                  {r.excerpt && (
                    <div
                      class="text-[12px] text-gray-500 line-clamp-2"
                      dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(r.excerpt) }}
                    />
                  )}
                </a>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div class="px-4 py-2 bg-gray-50 border-t border-gray-100 text-[11px] text-gray-400 flex items-center justify-between">
          <span>Powered by Pagefind</span>
          <span>{results.length} result{results.length !== 1 ? 's' : ''}</span>
        </div>
      </div>
    </div>
  );
}