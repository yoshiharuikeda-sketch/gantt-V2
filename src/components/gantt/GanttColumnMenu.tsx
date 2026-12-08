'use client'

import { useEffect, type ReactElement } from 'react'
import { ContextMenu } from '@base-ui/react/context-menu'
import { DropdownMenuContent, DropdownMenuCheckboxItem } from '@/components/ui/dropdown-menu'
import { useUiStore } from '@/store/uiStore'
import { useT } from '@/components/i18n/LocaleController'
import type { GanttColKey } from '@/types'

const COLUMNS: { key: GanttColKey; ja: string; en: string }[] = [
  { key: 'name', ja: 'タスク名（常に表示）', en: 'Task Name (always visible)' },
  { key: 'start_date', ja: '開始日', en: 'Start Date' },
  { key: 'end_date', ja: '終了日', en: 'End Date' },
  { key: 'assignee', ja: '担当', en: 'Assignee' },
  { key: 'delay_days', ja: '遅延日数（＋遅延／−前倒し）', en: 'Delay days (+ late / − early)' },
  { key: 'progress', ja: '進捗率', en: 'Progress' },
  { key: 'vendor', ja: 'ベンダー', en: 'Vendor' },
  { key: 'updated_at', ja: '更新日', en: 'Updated' },
]
const STORAGE_KEY = 'gantt-visible-columns'

export function GanttColumnMenu({ disabled, children }: { disabled: boolean; children: ReactElement }) {
  const t = useT()
  const columns = useUiStore(s => s.ganttColumns)
  const showWbs = useUiStore(s => s.showGanttWbs)
  useEffect(() => {
    try {
      const value = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
      if (!value || !Array.isArray(value.columns)) return
      useUiStore.getState().setGanttColumns(COLUMNS.filter(col => col.key === 'name' || value.columns.includes(col.key)).map(col => col.key), false)
      useUiStore.getState().setShowGanttWbs(value.showWbs !== false, false)
    } catch { /* Keep defaults when storage is unavailable or invalid. */ }
  }, [])

  function update(nextColumns: GanttColKey[], nextWbs: boolean) {
    useUiStore.getState().setGanttColumns(nextColumns)
    useUiStore.getState().setShowGanttWbs(nextWbs)
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ columns: nextColumns, showWbs: nextWbs })) }
    catch { /* The current session still reflects the selection. */ }
  }

  return <ContextMenu.Root>
    <ContextMenu.Trigger render={children} aria-label={t('表示列の設定（右クリック）', 'Column visibility settings (right-click)')} />
    <DropdownMenuContent>
      <div className="px-2 py-1 text-xs font-semibold text-muted-foreground">{t('表示列', 'Visible columns')}</div>
      <DropdownMenuCheckboxItem checked={showWbs} disabled={disabled} closeOnClick={false} onCheckedChange={checked => update(columns, checked)}>{t('WBS（行番号）', 'WBS (Row #)')}</DropdownMenuCheckboxItem>
      {COLUMNS.map(col => <DropdownMenuCheckboxItem key={col.key} checked={columns.includes(col.key)} disabled={disabled || col.key === 'name'} closeOnClick={false}
        onCheckedChange={checked => update(COLUMNS.filter(item => item.key === 'name' || (item.key === col.key ? checked : columns.includes(item.key))).map(item => item.key), showWbs)}>
        {t(col.ja, col.en)}
      </DropdownMenuCheckboxItem>)}
    </DropdownMenuContent>
  </ContextMenu.Root>
}
