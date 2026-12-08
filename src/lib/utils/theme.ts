export const THEME_STORAGE_KEY = 'gantt-v2:theme'
export const THEME_OPTIONS = { light: 'ライト', dark: 'ダーク' } as const
export type ThemePreference = keyof typeof THEME_OPTIONS

export function readThemePreference(value: unknown): ThemePreference {
  return value === 'light' || value === 'dark' ? value : 'light'
}

export function resolveTheme(preference: ThemePreference): 'light' | 'dark' {
  return preference
}

// Apply the saved choice before hydration so a reload does not flash the other theme.
export const THEME_INIT_SCRIPT = `(() => {
  let preference = 'light';
  try { preference = localStorage.getItem('${THEME_STORAGE_KEY}') || 'light'; } catch {}
  const dark = preference === 'dark';
  document.documentElement.classList.toggle('dark', dark);
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
})();`
