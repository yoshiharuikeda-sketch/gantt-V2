'use client'

import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { BarAppearanceForm } from './BarAppearanceSettings'
import { BarColorPalette } from './BarColorPalette'
import { applyBarAppearance } from '@/lib/utils/bulkBarAppearance'
import type { BarPreferences } from '@/lib/utils/barAppearance'

export function BarAppearanceContextMenu({ x, y, task, isGroup, preferences, onChange, onClose, selectedIds = [task.id], onBulkEdit }: {
  selectedIds?: string[]
  onBulkEdit?: () => void
  isGroup: boolean
  x: number
  y: number
  task: { id: string; name: string; status: string; start_date?: string | null; end_date?: string | null }
  preferences: BarPreferences
  onChange: (preferences: BarPreferences) => void
  onClose: () => void
}) {
  const menuRef = useRef<HTMLDivElement>(null)
  const [editing, setEditing] = useState(false)
  const override = preferences.tasks[task.id]
  const defaults = isGroup ? preferences.groupDefaults : preferences.defaults
  const color = override?.color === undefined ? defaults?.color ?? null : override.color
  const changeColor = (color: string | null | undefined) => {
    onChange(applyBarAppearance(preferences, selectedIds, color === undefined ? {} : { color }, color === undefined ? ['color'] : []))
    onClose()
  }
  useLayoutEffect(() => {
    if (editing) return
    const menu = menuRef.current
    if (!menu) return
    const previousFocus = document.activeElement
    const bounds = menu.getBoundingClientRect()
    menu.style.left = `${Math.max(8, Math.min(x, window.innerWidth - bounds.width - 8))}px`
    menu.style.top = `${Math.max(8, Math.min(y, window.innerHeight - bounds.height - 8))}px`
    menu.querySelector<HTMLButtonElement>('button')?.focus()
    const outside = (e: PointerEvent) => { if (e.target instanceof Node && !menu.contains(e.target)) onClose() }
    const dismiss = () => onClose()
    const onScroll = (e: Event) => {
      if (e.target instanceof Node && menu.contains(e.target)) return
      onClose()
    }
    document.addEventListener('pointerdown', outside)
    window.addEventListener('resize', dismiss)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      document.removeEventListener('pointerdown', outside)
      window.removeEventListener('resize', dismiss)
      window.removeEventListener('scroll', onScroll, true)
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus({ preventScroll: true })
    }
  }, [x, y, editing, onClose])
  const reset = () => {
    const tasks = { ...preferences.tasks }
    for (const id of selectedIds) delete tasks[id]
    onChange({ ...preferences, tasks })
    onClose()
  }
  return <>
    {!editing && createPortal(<div ref={menuRef} role="menu" aria-label={`${task.name}のバー設定`}
      className="fixed z-50 max-h-[calc(100dvh-16px)] w-72 max-w-[calc(100vw-16px)] overflow-y-auto rounded-lg border border-border bg-popover p-1 text-sm text-popover-foreground shadow-lg"
      style={{ left: x, top: y }} onContextMenu={e => e.preventDefault()}
      onKeyDown={e => {
        if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); onClose() }
        if (e.defaultPrevented) return
        if (e.target instanceof Element && e.target.closest('fieldset')) return
        if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
          e.preventDefault()
          const buttons = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button'))
          const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
          const next = e.key === 'Home' ? 0 : e.key === 'End' ? buttons.length - 1 : (index + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length
          buttons[next]?.focus()
        }
      }}>
      <p className="max-w-64 truncate px-3 py-1 text-xs text-slate-500">{selectedIds.length > 1 ? `${selectedIds.length}件のバーを変更` : task.name || '名称未設定'}</p>
      <div role="group" aria-label="バーの色" className="border-b border-border px-3 py-2">
        <BarColorPalette label="バーの色" color={color} onChange={changeColor} />
      </div>
      <button type="button" role="menuitem" className="block w-full rounded px-3 py-2 text-left hover:bg-accent focus:bg-accent focus:outline-none" onClick={() => changeColor(undefined)}>色を全体設定に合わせる</button>
      <button type="button" role="menuitem" className="block w-full rounded px-3 py-2 text-left hover:bg-accent focus:bg-accent focus:outline-none" onClick={() => changeColor(null)}>自動色（ステータス・タスク種別）</button>
      <button type="button" role="menuitem" className="block w-full rounded px-3 py-2 text-left hover:bg-accent focus:bg-accent focus:outline-none" onClick={() => { if (selectedIds.length > 1 && onBulkEdit) onBulkEdit(); else setEditing(true) }}>その他のバー表示設定…</button>
      {isGroup && selectedIds.length === 1 && <button type="button" role="menuitem" className="block w-full rounded px-3 py-2 text-left hover:bg-accent focus:bg-accent focus:outline-none" onClick={() => {
        onChange({ ...preferences, tasks: { ...preferences.tasks, [task.id]: { ...preferences.tasks[task.id], hidden: true } } })
        onClose()
      }}>グループバーを非表示</button>}
      <button type="button" role="menuitem" className="block w-full rounded px-3 py-2 text-left hover:bg-accent focus:bg-accent focus:outline-none" onClick={reset}>個別設定を解除</button>
    </div>, document.body)}
    <Dialog open={editing} onOpenChange={open => { if (!open) onClose() }}>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] w-[304px] flex-col overflow-hidden [&>div]:min-w-0 [&_select]:min-w-0 [&_select]:max-w-full">
        <DialogTitle className="shrink-0 pr-6">個別のバー表示設定</DialogTitle>
        <DialogDescription className="min-w-0 shrink-0 [overflow-wrap:anywhere]">{task.name || '名称未設定'} — このブラウザに自分用の設定を保存します。</DialogDescription>
        <BarAppearanceForm isGroup={isGroup} task={task} preferences={preferences} onChange={onChange} />
      </DialogContent>
    </Dialog>
  </>
}
