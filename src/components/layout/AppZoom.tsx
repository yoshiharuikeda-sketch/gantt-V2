'use client'

import { useEffect, useSyncExternalStore } from 'react'
import { Minus, Plus } from 'lucide-react'
import { useT } from '@/components/i18n/LocaleController'
import { APP_ZOOM_LEVELS, APP_ZOOM_STORAGE_KEY, getAppScale, readAppZoom, stepAppZoom } from '@/lib/utils/appZoom'

const CHANGE_EVENT = 'gantt-app-zoom-change'
function subscribe(listener: () => void) {
  window.addEventListener(CHANGE_EVENT, listener)
  return () => window.removeEventListener(CHANGE_EVENT, listener)
}
const getSnapshot = () => Math.round(getAppScale() * 100)
const getServerSnapshot = () => 100

function applyZoom(zoom: number) {
  document.documentElement.style.setProperty('--app-zoom', String(zoom / 100))
  window.dispatchEvent(new Event(CHANGE_EVENT))
  window.dispatchEvent(new Event('resize'))
}

function saveZoom(zoom: number) {
  try { localStorage.setItem(APP_ZOOM_STORAGE_KEY, String(zoom)) } catch {}
  applyZoom(zoom)
}

export function AppZoomController() {
  useEffect(() => {
    const load = () => {
      try { applyZoom(readAppZoom(localStorage.getItem(APP_ZOOM_STORAGE_KEY))) }
      catch { applyZoom(100) }
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key === APP_ZOOM_STORAGE_KEY || event.key === null) load()
    }
    load()
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])
  return null
}

export function AppZoomControls() {
  const zoom = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
  const t = useT()
  const buttonClass = 'flex h-full w-8 shrink-0 items-center justify-center hover:bg-accent focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-40 first:rounded-l-md last:rounded-r-md'
  return <div role="group" aria-label={t('画面全体の表示倍率', 'App zoom')} className="flex h-8 shrink-0 items-center rounded-md border border-border bg-background text-foreground shadow-xs">
    <button type="button" className={buttonClass} aria-label={t('画面全体を縮小', 'Zoom out app')} title={t('画面全体を縮小', 'Zoom out app')}
      disabled={zoom <= APP_ZOOM_LEVELS[0]} onClick={() => saveZoom(stepAppZoom(zoom, -1))}><Minus className="size-3.5" /></button>
    <button type="button" className="h-full w-11 shrink-0 border-x border-border/60 text-xs tabular-nums hover:bg-accent focus-visible:outline-2 focus-visible:outline-primary"
      aria-label={t(`表示倍率 ${zoom}%・100%に戻す`, `App zoom ${zoom}%; reset to 100%`)} title={t('100%に戻す', 'Reset to 100%')}
      onClick={() => saveZoom(100)}>{zoom}%</button>
    <button type="button" className={buttonClass} aria-label={t('画面全体を拡大', 'Zoom in app')} title={t('画面全体を拡大', 'Zoom in app')}
      disabled={zoom >= APP_ZOOM_LEVELS[APP_ZOOM_LEVELS.length - 1]} onClick={() => saveZoom(stepAppZoom(zoom, 1))}><Plus className="size-3.5" /></button>
  </div>
}
