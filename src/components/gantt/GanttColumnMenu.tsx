'use client'

import { useEffect, type ReactElement } from 'react'
import { ContextMenu } from '@base-ui/react/context-menu'
import { DropdownMenuContent, DropdownMenuCheckboxItem } from '@/components/ui/dropdown-menu'
import { useUiStore } from '@/store/uiStore'
import type { GanttColKey } from '@/types'

const COLUMNS: { key: GanttColKey; label: string }[] = [
  { key: 'name', label: 'タスク名（常に表示）' },
  { key: 'start_date', label: '開始日' },
  { key: 'end_date', label: '終了日' },
  { key: 'assignee', label: '担当' },
  { key: 'progress', label: '進捗率' },
  { key: 'vendor', label: 'ベンダー' },
  { key: 'updated_at', label: '更新日' },
]
const STORAGE_KEY = 'gantt-visible-columns'

export function GanttColumnMenu({ disabled, children }: { disabled: boolean; children: ReactElement }) {
  const columns = useUiStore(s => s.ganttColumns)
  const showWbs = useUiStore(s => s.showGanttWbs)
  useEffect(() => {
    try {
      const value = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
      if (!value || !Array.isArray(value.columns)) return
      useUiStore.getState().setGanttColumns(COLUMNS.filter(col => col.key === 'name' || value.columns.includes(col.key)).map(col => col.key))
      useUiStore.getState().setShowGanttWbs(value.showWbs !== false)
    } catch { /* Keep defaults when storage is unavailable or invalid. */ }
  }, [])

  function update(nextColumns: GanttColKey[], nextWbs: boolean) {
    useUiStore.getState().setGanttColumns(nextColumns)
    useUiStore.getState().setShowGanttWbs(nextWbs)
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ columns: nextColumns, showWbs: nextWbs })) }
    catch { /* The current session still reflects the selection. */ }
  }

  return <ContextMenu.Root>
    <ContextMenu.Trigger render={children} aria-label="表示列の設定（右クリック）" />
    <DropdownMenuContent>
      <div className="px-2 py-1 text-xs font-semibold text-muted-foreground">表示列</div>
      <DropdownMenuCheckboxItem checked={showWbs} disabled={disabled} closeOnClick={false} onCheckedChange={checked => update(columns, checked)}>WBS（行番号）</DropdownMenuCheckboxItem>
      {COLUMNS.map(col => <DropdownMenuCheckboxItem key={col.key} checked={columns.includes(col.key)} disabled={disabled || col.key === 'name'} closeOnClick={false}
        onCheckedChange={checked => update(COLUMNS.filter(item => item.key === 'name' || (item.key === col.key ? checked : columns.includes(item.key))).map(item => item.key), showWbs)}>
        {col.label}
      </DropdownMenuCheckboxItem>)}
    </DropdownMenuContent>
  </ContextMenu.Root>
}
