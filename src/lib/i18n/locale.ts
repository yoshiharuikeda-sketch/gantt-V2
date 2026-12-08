export const LOCALE_STORAGE_KEY = 'gantt-v2:locale'
export const LOCALE_OPTIONS = { ja: '日本語', en: 'English' } as const
export type Locale = keyof typeof LOCALE_OPTIONS
export const DEFAULT_LOCALE: Locale = 'ja'

export function readLocale(value: unknown): Locale {
  return value === 'en' ? 'en' : 'ja'
}

export function isLocale(value: unknown): value is Locale {
  return value === 'ja' || value === 'en'
}

export function intlLocale(locale: Locale): string {
  return locale === 'en' ? 'en-US' : 'ja-JP'
}

export function formatLocalizedDate(value: string | number | Date, locale: Locale): string {
  return new Date(value).toLocaleDateString(intlLocale(locale))
}

export function formatLocalizedDateTime(value: string | number | Date, locale: Locale): string {
  return new Date(value).toLocaleString(intlLocale(locale))
}

// Mirror the saved language onto <html lang> before hydration.
export const LOCALE_INIT_SCRIPT = `(() => {
  let locale = 'ja';
  try { locale = localStorage.getItem('${LOCALE_STORAGE_KEY}') === 'en' ? 'en' : 'ja'; } catch {}
  document.documentElement.lang = locale;
})();`
