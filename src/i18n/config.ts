export interface Language {
  code: string;
  label: string;
  native: string;
}

export const languages: Language[] = [
  { code: 'en', label: 'English', native: 'English' },
  { code: 'zh', label: '中文 (简体)', native: '中文 (简体)' },
  { code: 'ja', label: '日本語', native: '日本語' },
  { code: 'de', label: 'Deutsch', native: 'Deutsch' },
  { code: 'fr', label: 'Français', native: 'Français' },
  { code: 'es', label: 'Español', native: 'Español' },
];

export const defaultLocale = 'en';

export function getLanguageLabel(code: string): string {
  const lang = languages.find((l) => l.code === code);
  return lang?.native ?? code;
}

export function getTargetPath(currentPath: string, currentLang: string, targetLang: string): string {
  if (currentLang === targetLang) return currentPath;
  let path = currentPath;
  if (currentLang !== defaultLocale) {
    path = currentPath.replace(new RegExp(`^/${currentLang}`), '') || '/';
  }
  if (targetLang === defaultLocale) return path;
  return `/${targetLang}${path}`;
}