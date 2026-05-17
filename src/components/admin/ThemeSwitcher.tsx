import { useState } from 'preact/hooks';

const THEMES = [
  { key: 'default', label: 'Default', color: '#3b82f6' },
  { key: 'light', label: 'Light', color: '#94a3b8' },
  { key: 'dark', label: 'Dark', color: '#60a5fa' },
  { key: 'ocean', label: 'Ocean', color: '#38bdf8' },
  { key: 'forest', label: 'Forest', color: '#4ade80' },
  { key: 'berry', label: 'Berry', color: '#f472b6' },
];

interface Props {
  currentTheme: string;
}

export default function ThemeSwitcher({ currentTheme }: Props) {
  const [open, setOpen] = useState(false);
  const [theme, setTheme] = useState(currentTheme);

  function switchTheme(key: string) {
    setTheme(key);
    document.cookie = `admin-theme=${key};path=/;max-age=31536000`;
    // Reload to apply new theme class on body
    window.location.reload();
  }

  const active = THEMES.find((t) => t.key === theme) ?? THEMES[0];

  return (
    <div class="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        class="flex items-center gap-1.5 px-2 py-1 rounded-md text-[12px] font-medium transition-colors"
        style={{ color: 'var(--admin-sidebar-text)' }}
        title="Switch theme"
      >
        <span
          class="w-3 h-3 rounded-full border border-white/20"
          style={{ background: active.color }}
        />
        <svg class="w-3 h-3 opacity-60" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="m6 9 6 6 6-6"/>
        </svg>
      </button>

      {open && (
        <>
          <div
            class="fixed inset-0 z-40"
            onClick={() => setOpen(false)}
          />
          <div
            class="absolute right-0 top-full mt-1 w-40 rounded-lg border shadow-lg z-50 py-1"
            style={{
              background: 'var(--admin-surface)',
              borderColor: 'var(--admin-border)',
            }}
          >
            <div class="px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--admin-text-muted)' }}>
              Theme
            </div>
            {THEMES.map((t) => (
              <button
                key={t.key}
                onClick={() => { switchTheme(t.key); setOpen(false); }}
                class="w-full flex items-center gap-2 px-2.5 py-1.5 text-[12px] transition-colors"
                style={{
                  color: theme === t.key ? 'var(--admin-sidebar-active)' : 'var(--admin-text)',
                  background: theme === t.key ? 'var(--admin-sidebar-active-bg)' : 'transparent',
                }}
              >
                <span
                  class="w-3 h-3 rounded-full border border-black/10"
                  style={{ background: t.color }}
                />
                {t.label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
