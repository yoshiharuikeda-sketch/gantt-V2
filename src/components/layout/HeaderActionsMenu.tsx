'use client'

import { useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Menu } from 'lucide-react'
import { useT } from '@/components/i18n/LocaleController'
import { ThemeSelector } from '@/components/theme/ThemeController'
import { AppZoomControls } from './AppZoom'
import './header-actions-menu.css'

const hostId = 'project-menu-actions'
function subscribeHost(listener: () => void) {
  const observer = new MutationObserver(listener)
  observer.observe(document.body, { childList: true, subtree: true })
  return () => observer.disconnect()
}
const getServerHost = () => null

export function ProjectMenuActions({ children, targetId = hostId }: { children: ReactNode; targetId?: string }) {
  const host = useSyncExternalStore(subscribeHost, () => document.getElementById(targetId), getServerHost)
  return host ? createPortal(children, host) : null
}

export function HeaderActionsMenu() {
  const t = useT()
  const ref = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Element && event.target.closest('[data-slot="dialog-content"], [data-slot="dialog-overlay"]')) return
      if (event.target instanceof Node && !ref.current?.contains(event.target) && ref.current) ref.current.open = false
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [])
  return <details ref={ref} className="header-actions-menu relative" onKeyDown={event => {
    if (event.key === 'Escape' && ref.current && event.target instanceof Node && ref.current.contains(event.target)) {
      ref.current.open = false
      ref.current.querySelector('summary')?.focus()
    }
  }}>
    <summary aria-label={t('メニュー', 'Menu')} className="flex h-8 cursor-pointer list-none items-center justify-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
      <Menu aria-hidden="true" className="size-3.5" />{t('メニュー', 'Menu')}
    </summary>
    <div className="absolute right-0 top-full z-40 mt-2 max-h-[calc(100dvh-60px)] w-64 max-w-[calc(100vw-24px)] overflow-y-auto rounded-lg border border-border bg-popover p-2 text-popover-foreground shadow-lg" aria-label={t('操作と表示設定', 'Actions and display settings')}>
      <div id={hostId} className="project-menu-actions flex flex-col gap-1 empty:hidden" />
      <div className="space-y-3 border-t border-border px-2 pb-1 pt-3">
        <div className="flex items-center justify-between gap-3"><span className="text-xs">{t('表示倍率', 'App zoom')}</span><AppZoomControls /></div>
        <div className="flex items-center justify-between gap-3"><span className="text-xs">{t('画面テーマ', 'Theme')}</span><ThemeSelector /></div>
      </div>
    </div>
  </details>
}
