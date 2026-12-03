export const THEME_STORAGE_KEY = 'gantt-v2:theme'
export const THEME_OPTIONS = { system: '端末設定に合わせる', light: 'ライト', dark: 'ダーク' } as const
export type ThemePreference = keyof typeof THEME_OPTIONS

export function readThemePreference(value: unknown): ThemePreference {
  return value === 'light' || value === 'dark' ? value : 'system'
}

export function resolveTheme(preference: ThemePreference, prefersDark: boolean): 'light' | 'dark' {
  return preference === 'system' ? prefersDark ? 'dark' : 'light' : preference
}

// Apply the saved choice before hydration so a reload does not flash the other theme.
export const THEME_INIT_SCRIPT = `(() => {
  let preference = 'system';
  try { preference = localStorage.getItem('${THEME_STORAGE_KEY}') || 'system'; } catch {}
  const dark = preference === 'dark' || (preference !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
})();`
