import { useState, useEffect } from 'preact/hooks';
import type { Language } from '../../i18n/config';
import { getTargetPath } from '../../i18n/config';

interface Props {
  currentLang: string;
  currentPath: string;
  languages: Language[];
}

export default function LanguageModal({ currentLang, currentPath, languages }: Props) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    (window as any).__openLanguageModal = () => setOpen(true);
    return () => { delete (window as any).__openLanguageModal; };
  }, []);

  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [open]);

  if (!open) return null;

  return (
    <div
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
      onClick={() => setOpen(false)}
    >
      <div
        class="bg-white rounded-xl shadow-2xl w-full max-w-sm mx-4 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div class="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <h2 class="text-[15px] font-semibold text-gray-900">Language Settings</h2>
          <button
            onClick={() => setOpen(false)}
            class="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-gray-100 text-gray-400 hover:text-gray-600 transition-colors"
            aria-label="Close"
          >
            <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M18 6 6 18M6 6l12 12"/>
            </svg>
          </button>
        </div>
        <div class="px-2 py-2">
          {languages.map((lang) => {
            const isActive = lang.code === currentLang;
            const target = getTargetPath(currentPath, currentLang, lang.code);
            return (
              <a
                key={lang.code}
                href={target}
                class={`flex items-center justify-between px-4 py-3 rounded-lg text-[14px] transition-colors ${
                  isActive
                    ? 'bg-blue-50 text-blue-700 font-semibold'
                    : 'text-gray-700 hover:bg-gray-50'
                }`}
                onClick={isActive ? (e) => { e.preventDefault(); setOpen(false); } : undefined}
              >
                <span>{lang.native}</span>
                {isActive && (
                  <svg class="w-4 h-4 text-blue-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M20 6 9 17l-5-5"/>
                  </svg>
                )}
              </a>
            );
          })}
        </div>
      </div>
    </div>
  );
}