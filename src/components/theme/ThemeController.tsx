'use client'

import { useEffect, useSyncExternalStore } from 'react'
import { readThemePreference, resolveTheme, THEME_OPTIONS, THEME_STORAGE_KEY, type ThemePreference } from '@/lib/utils/theme'
import { useLocale, useT } from '@/components/i18n/LocaleController'
import { themeOptionLabel } from '@/lib/i18n/messages'

const CHANGE_EVENT = 'gantt-theme-change'
let currentPreference: ThemePreference = 'light'

function getPreference() { return currentPreference }
function getServerPreference(): ThemePreference { return 'light' }
function subscribe(listener: () => void) {
  window.addEventListener(CHANGE_EVENT, listener)
  return () => window.removeEventListener(CHANGE_EVENT, listener)
}
function setPreference(preference: ThemePreference) {
  currentPreference = preference
  window.dispatchEvent(new Event(CHANGE_EVENT))
}

export function ThemeController() {
  useEffect(() => {
    const apply = () => {
      const theme = resolveTheme(currentPreference)
      document.documentElement.classList.toggle('dark', theme === 'dark')
      document.documentElement.style.colorScheme = theme
    }
    const load = () => {
      try { setPreference(readThemePreference(localStorage.getItem(THEME_STORAGE_KEY))) }
      catch { setPreference('light') }
      apply()
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key === THEME_STORAGE_KEY || event.key === null) load()
    }
    load()
    window.addEventListener(CHANGE_EVENT, apply)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener(CHANGE_EVENT, apply)
      window.removeEventListener('storage', onStorage)
    }
  }, [])
  return null
}

export function ThemeSelector() {
  const preference = useSyncExternalStore(subscribe, getPreference, getServerPreference)
  const locale = useLocale()
  const t = useT()
  return <label className="workspace-muted flex items-center gap-2 text-xs">
    <select aria-label={t('画面テーマ', 'Theme')} value={preference}
      className="h-8 w-20 rounded-md border border-border bg-background px-2 text-xs text-foreground shadow-xs focus-visible:outline-2 focus-visible:outline-primary"
      onChange={event => {
        const next = readThemePreference(event.target.value)
        try { localStorage.setItem(THEME_STORAGE_KEY, next) } catch {}
        setPreference(next)
      }}>
      {(Object.keys(THEME_OPTIONS) as ThemePreference[]).map(value => <option key={value} value={value}>{themeOptionLabel(value, locale)}</option>)}
    </select>
  </label>
}
