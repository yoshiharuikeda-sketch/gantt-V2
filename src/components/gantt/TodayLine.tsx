'use client'

import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { BarColorPalette } from './BarColorPalette'
import { DEFAULT_TODAY_LINE, TODAY_LINE_STYLES, todayLineDashArray, validTodayLineStyle, type TodayLineAppearance } from '@/lib/utils/todayLineAppearance'

export function TodayLine({ x, appearance, onChange, progressPoints, width, height, readOnly = false }: {
  readOnly?: boolean
  x: number
  progressPoints?: string
  width?: number
  height?: number
  appearance: TodayLineAppearance
  onChange: (appearance: TodayLineAppearance) => void
}) {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const [editing, setEditing] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const lineRef = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    const element = menuRef.current
    if (!menu || !element) return
    const bounds = element.getBoundingClientRect()
    element.style.left = `${Math.max(8, Math.min(menu.x, window.innerWidth - bounds.width - 8))}px`
    element.style.top = `${Math.max(8, Math.min(menu.y, window.innerHeight - bounds.height - 8))}px`
    element.querySelector('button')?.focus()
    const outside = (event: PointerEvent) => { if (event.target instanceof Node && !element.contains(event.target)) setMenu(null) }
    const dismiss = () => setMenu(null)
    document.addEventListener('pointerdown', outside)
    window.addEventListener('resize', dismiss)
    window.addEventListener('scroll', dismiss, true)
    return () => {
      document.removeEventListener('pointerdown', outside)
      window.removeEventListener('resize', dismiss)
      window.removeEventListener('scroll', dismiss, true)
    }
  }, [menu])
  const openEditor = () => { if (!readOnly) { setMenu(null); setEditing(true) } }
  return <>
    {appearance.mode === 'progress' && progressPoints && <svg width={width} height={height} aria-label="稲妻線" className="pointer-events-none absolute left-0 top-0 z-10 overflow-hidden">
      <polyline points={progressPoints} fill="none" stroke={appearance.color} strokeWidth={2} strokeLinejoin="round" strokeDasharray={todayLineDashArray(appearance.style)} className="cursor-context-menu" style={{ pointerEvents: 'stroke' }} onClick={openEditor} onContextMenu={event => { event.preventDefault(); event.stopPropagation(); if (!readOnly) setMenu({ x: event.clientX, y: event.clientY }) }} />
    </svg>}
    <button ref={lineRef} disabled={readOnly} type="button" aria-label="今日の日付線の表示設定" aria-haspopup="menu"
      title={readOnly ? '今日の日付線' : '今日の日付線（右クリックで色・線の種類を変更）'}
      className="absolute inset-y-0 z-10 w-3 cursor-context-menu rounded-none hover:bg-blue-400/10 focus-visible:outline-2 focus-visible:outline-indigo-500"
      style={{ left: x - 5, ...(appearance.mode === 'progress' ? { bottom: 'auto', height: 12 } : {}) }} onClick={openEditor}
      onContextMenu={event => {
        event.preventDefault(); event.stopPropagation()
        if (readOnly) return
        const bounds = event.currentTarget.getBoundingClientRect()
        setMenu({ x: event.clientX || bounds.right, y: event.clientY || bounds.top })
      }}>
      {appearance.mode !== 'progress' && <svg aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-[5px] h-full w-0.5 overflow-visible">
        <line x1="1" x2="1" y1="0" y2="100%" stroke={appearance.color} strokeWidth="2" strokeLinecap="round" strokeDasharray={todayLineDashArray(appearance.style)} />
      </svg>}
    </button>
    {menu && createPortal(<div ref={menuRef} role="menu" aria-label="今日の日付線の設定"
      className="fixed z-50 max-w-[calc(100vw-16px)] rounded-lg border bg-popover p-1 text-sm text-popover-foreground shadow-lg"
      style={{ left: menu.x, top: menu.y }} onContextMenu={event => event.preventDefault()}
      onKeyDown={event => {
        if (event.key === 'Escape' || event.key === 'Tab') {
          event.preventDefault(); setMenu(null); lineRef.current?.focus({ preventScroll: true })
        }
      }}>
      <button type="button" role="menuitem" className="rounded px-3 py-2 hover:bg-accent focus:bg-accent focus:outline-none" onClick={openEditor}>線の色・種類を変更…</button>
    </div>, document.body)}
    <Dialog open={editing} onOpenChange={open => { setEditing(open); if (!open) lineRef.current?.focus({ preventScroll: true }) }}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogTitle>今日の日付線の表示設定</DialogTitle>
        <DialogDescription>変更はすぐに反映され、プロジェクト共通の設定としてデータベースに保存されます。</DialogDescription>
        <label className="grid gap-1 text-xs">表示する線<select className="rounded-md border bg-background p-2 text-sm" value={appearance.mode ?? 'today'} onChange={event => onChange({ ...appearance, mode: event.target.value === 'progress' ? 'progress' : 'today' })}><option value="today">今日の日付線</option><option value="progress">稲妻線</option></select></label>
        {appearance.mode === 'progress' && <p className="text-xs text-muted-foreground">各行の進捗%位置を結びます。フェーズ行は対象外です。</p>}
        <BarColorPalette color={appearance.color} label="線の色" onChange={color => onChange({ ...appearance, color })} />
        <label className="grid gap-1 text-xs">線の種類
          <select className="rounded-md border bg-background p-2 text-sm" value={appearance.style} onChange={event => {
            if (validTodayLineStyle(event.target.value)) onChange({ ...appearance, style: event.target.value })
          }}>
            {Object.entries(TODAY_LINE_STYLES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <Button variant="outline" size="xs" onClick={() => onChange({ ...DEFAULT_TODAY_LINE })}>標準に戻す</Button>
      </DialogContent>
    </Dialog>
  </>
}
