'use client'

import { useEffect, useSyncExternalStore } from 'react'
import { readThemePreference, resolveTheme, THEME_OPTIONS, THEME_STORAGE_KEY, type ThemePreference } from '@/lib/utils/theme'

const CHANGE_EVENT = 'gantt-theme-change'
let currentPreference: ThemePreference = 'system'

function getPreference() { return currentPreference }
function getServerPreference(): ThemePreference { return 'system' }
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
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      const theme = resolveTheme(currentPreference, media.matches)
      document.documentElement.classList.toggle('dark', theme === 'dark')
      document.documentElement.style.colorScheme = theme
    }
    const load = () => {
      try { setPreference(readThemePreference(localStorage.getItem(THEME_STORAGE_KEY))) }
      catch { setPreference('system') }
      apply()
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key === THEME_STORAGE_KEY || event.key === null) load()
    }
    load()
    media.addEventListener('change', apply)
    window.addEventListener(CHANGE_EVENT, apply)
    window.addEventListener('storage', onStorage)
    return () => {
      media.removeEventListener('change', apply)
      window.removeEventListener(CHANGE_EVENT, apply)
      window.removeEventListener('storage', onStorage)
    }
  }, [])
  return null
}

export function ThemeSelector() {
  const preference = useSyncExternalStore(subscribe, getPreference, getServerPreference)
  return <label className="workspace-muted flex items-center gap-2 text-xs">
    <span className="hidden sm:inline">画面テーマ</span>
    <select aria-label="画面テーマ" value={preference}
      className="max-w-40 rounded-md border border-border bg-background px-2 py-1.5 text-foreground"
      onChange={event => {
        const next = readThemePreference(event.target.value)
        try { localStorage.setItem(THEME_STORAGE_KEY, next) } catch {}
        setPreference(next)
      }}>
      {Object.entries(THEME_OPTIONS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select>
  </label>
}
