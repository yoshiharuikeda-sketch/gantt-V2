'use client'

import { useEffect, type ReactElement } from 'react'
import { ContextMenu } from '@base-ui/react/context-menu'
import { DropdownMenuContent, DropdownMenuCheckboxItem } from '@/components/ui/dropdown-menu'
import { useUiStore } from '@/store/uiStore'
import { useT } from '@/components/i18n/LocaleController'
import type { GanttColKey } from '@/types'
import {
  COLUMN_MENU_DEFINITIONS,
  parseStoredColumnPreferences,
  toggleVisibleColumn,
} from '@/lib/utils/columnPreferences'

const STORAGE_KEYS = {
  gantt: 'gantt-visible-columns',
  sheet: 'sheet-visible-columns',
} as const

export function GanttColumnMenu({
  disabled,
  scope = 'gantt',
  children,
}: {
  disabled: boolean
  scope?: 'gantt' | 'sheet'
  children: ReactElement
}) {
  const t = useT()
  const storageKey = STORAGE_KEYS[scope]
  const columns = useUiStore(s => (scope === 'sheet' ? s.sheetColumns : s.ganttColumns))
  const showWbs = useUiStore(s => (scope === 'sheet' ? s.showSheetWbs : s.showGanttWbs))

  useEffect(() => {
    try {
      const parsed = parseStoredColumnPreferences(localStorage.getItem(storageKey), scope === 'gantt')
      if (!parsed) return
      const state = useUiStore.getState()
      if (scope === 'sheet') {
        state.setSheetColumns(parsed.columns, false)
        state.setShowSheetWbs(parsed.showWbs, false)
      } else {
        state.setGanttColumns(parsed.columns, false)
        state.setShowGanttWbs(parsed.showWbs, false)
      }
      if (parsed.needsMigration) {
        localStorage.setItem(storageKey, JSON.stringify({ columns: parsed.columns, showWbs: parsed.showWbs, aligned: true }))
      }
    } catch { /* Keep defaults when storage is unavailable or invalid. */ }
  }, [scope, storageKey])

  function update(nextColumns: GanttColKey[], nextWbs: boolean) {
    const state = useUiStore.getState()
    if (scope === 'sheet') {
      state.setSheetColumns(nextColumns)
      state.setShowSheetWbs(nextWbs)
    } else {
      state.setGanttColumns(nextColumns)
      state.setShowGanttWbs(nextWbs)
    }
    try { localStorage.setItem(storageKey, JSON.stringify({ columns: nextColumns, showWbs: nextWbs, aligned: true })) }
    catch { /* The current session still reflects the selection. */ }
  }

  return <ContextMenu.Root>
    <ContextMenu.Trigger render={children} aria-label={t('表示列の設定（右クリック）', 'Column visibility settings (right-click)')} />
    <DropdownMenuContent>
      <div className="px-2 py-1 text-xs font-semibold text-muted-foreground">{t('表示列', 'Visible columns')}</div>
      <DropdownMenuCheckboxItem checked={showWbs} disabled={disabled} closeOnClick={false} onCheckedChange={checked => update(columns, checked)}>{t('WBS（行番号）', 'WBS (Row #)')}</DropdownMenuCheckboxItem>
      {COLUMN_MENU_DEFINITIONS.map(col => <DropdownMenuCheckboxItem key={col.key} checked={columns.includes(col.key)} disabled={disabled || col.key === 'name'} closeOnClick={false}
        onCheckedChange={checked => update(toggleVisibleColumn(columns, col.key, checked), showWbs)}>
        {t(col.ja, col.en)}
      </DropdownMenuCheckboxItem>)}
    </DropdownMenuContent>
  </ContextMenu.Root>
}
