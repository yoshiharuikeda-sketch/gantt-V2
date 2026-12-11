'use client'

import { getLayoutViewport, toLayoutPixels } from '@/lib/utils/appZoom'
import { useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useT } from '@/components/i18n/LocaleController'

export function TimelineContextMenu({ x, y, caption, actions, onClose }: {
  x: number; y: number; caption: string
  actions: { label: string; onClick: () => void; disabled?: boolean }[]
  onClose: () => void
}) {
  const t = useT()
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const menu = ref.current
    if (!menu) return
    const previous = document.activeElement
    const rect = menu.getBoundingClientRect()
    menu.style.left = `${Math.max(8, Math.min(toLayoutPixels(x), getLayoutViewport().width - toLayoutPixels(rect.width) - 8))}px`
    menu.style.top = `${Math.max(8, Math.min(toLayoutPixels(y), getLayoutViewport().height - toLayoutPixels(rect.height) - 8))}px`
    menu.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
    const outside = (event: PointerEvent) => { if (event.target instanceof Node && !menu.contains(event.target)) onClose() }
    document.addEventListener('pointerdown', outside)
    window.addEventListener('resize', onClose)
    window.addEventListener('scroll', onClose, true)
    return () => {
      document.removeEventListener('pointerdown', outside)
      window.removeEventListener('resize', onClose)
      window.removeEventListener('scroll', onClose, true)
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true })
    }
  }, [x, y, onClose])
  return createPortal(<div ref={ref} role="menu" aria-label={t('日付列の操作', 'Date column actions')} className="fixed z-50 max-w-[calc(calc(var(--app-vw)*100)-16px)] rounded-lg border bg-popover p-1 text-sm text-popover-foreground shadow-lg"
    style={{ left: toLayoutPixels(x), top: toLayoutPixels(y) }} onContextMenu={event => event.preventDefault()}
    onKeyDown={event => {
      if (event.key === 'Escape' || event.key === 'Tab') { event.preventDefault(); onClose() }
      if (['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) {
        event.preventDefault()
        const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'))
        const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : (index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length
        buttons[next]?.focus()
      }
    }}>
    <p className="px-3 py-2 text-xs text-muted-foreground">{caption}</p>
    {actions.map(action => <button key={action.label} type="button" role="menuitem" disabled={action.disabled}
      className="block w-full rounded px-3 py-2 text-left hover:bg-accent focus:bg-accent focus:outline-none disabled:opacity-40"
      onClick={() => { action.onClick(); onClose() }}>{action.label}</button>)}
  </div>, document.body)
}
