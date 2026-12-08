'use client'

import { useCallback, useEffect, useSyncExternalStore } from 'react'
import { DEFAULT_LOCALE, LOCALE_OPTIONS, LOCALE_STORAGE_KEY, readLocale, type Locale } from '@/lib/i18n/locale'

const CHANGE_EVENT = 'gantt-locale-change'
let currentLocale: Locale = DEFAULT_LOCALE

function getLocale(): Locale {
  return currentLocale
}

function getServerLocale(): Locale {
  return DEFAULT_LOCALE
}

function subscribe(listener: () => void) {
  window.addEventListener(CHANGE_EVENT, listener)
  return () => window.removeEventListener(CHANGE_EVENT, listener)
}

function setLocaleState(locale: Locale) {
  if (currentLocale === locale) return
  currentLocale = locale
  window.dispatchEvent(new Event(CHANGE_EVENT))
}

export function updateLocale(locale: Locale) {
  try {
    localStorage.setItem(LOCALE_STORAGE_KEY, locale)
  } catch { /* storage unavailable */ }
  document.documentElement.lang = locale
  setLocaleState(locale)
}

export function useLocale(): Locale {
  return useSyncExternalStore(subscribe, getLocale, getServerLocale)
}

export function useT() {
  const locale = useLocale()
  return useCallback((ja: string, en: string) => (locale === 'en' ? en : ja), [locale])
}

export function LocalizedText({ ja, en }: { ja: string; en: string }) {
  const locale = useLocale()
  return <>{locale === 'en' ? en : ja}</>
}

export function LocaleController() {
  useEffect(() => {
    const apply = () => {
      document.documentElement.lang = currentLocale
    }
    const load = () => {
      try {
        setLocaleState(readLocale(localStorage.getItem(LOCALE_STORAGE_KEY)))
      } catch {
        setLocaleState(DEFAULT_LOCALE)
      }
      apply()
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key === LOCALE_STORAGE_KEY || event.key === null) load()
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

export function LocaleSelector({ compact = false }: { compact?: boolean }) {
  const locale = useLocale()
  const label = locale === 'en' ? 'Language' : '表示言語'
  return (
    <label className="workspace-muted flex items-center gap-2 text-xs">
      {!compact && <span className="hidden sm:inline">{label}</span>}
      <select
        aria-label={label}
        value={locale}
        className="max-w-28 rounded-md border border-border bg-background px-2 py-1.5 text-foreground"
        onChange={event => updateLocale(readLocale(event.target.value))}
      >
        {Object.entries(LOCALE_OPTIONS).map(([value, text]) => (
          <option key={value} value={value}>{text}</option>
        ))}
      </select>
    </label>
  )
}
