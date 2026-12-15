import type { BuiltinGanttColKey, GanttColKey } from '../../types/index.ts'
import { isCustomColKey } from './customColumns.ts'

export type CellTextStyle = { color?: string; bold?: boolean; strike?: boolean }
export type CellTextStyles = Record<string, Partial<Record<GanttColKey, CellTextStyle>>>
export type FormattedCell = { taskId: string; col: GanttColKey }
const columns: BuiltinGanttColKey[] = ['name', 'phase_id', 'status', 'start_date', 'end_date', 'duration_w', 'duration_c', 'assignee', 'delay_days', 'progress', 'vendor', 'updated_at']
export function validCellColumn(value: unknown): value is GanttColKey {
  return columns.some(col => col === value) || isCustomColKey(value)
}

export function readCellTextStyles(value: unknown): CellTextStyles {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  return Object.fromEntries(Object.entries(value).flatMap(([id, cells]) => {
    if (['__proto__', 'constructor', 'prototype'].includes(id) || !cells || typeof cells !== 'object' || Array.isArray(cells)) return []
    const styles = Object.fromEntries(Object.entries(cells).flatMap(([col, raw]) => {
      if (!validCellColumn(col) || !raw || typeof raw !== 'object' || Array.isArray(raw)) return []
      const style: CellTextStyle = {}
      if ('color' in raw && typeof raw.color === 'string' && /^#[0-9a-f]{6}$/i.test(raw.color)) style.color = raw.color
      if ('bold' in raw && typeof raw.bold === 'boolean') style.bold = raw.bold
      if ('strike' in raw && typeof raw.strike === 'boolean') style.strike = raw.strike
      return Object.keys(style).length ? [[col, style]] : []
    }))
    return Object.keys(styles).length ? [[id, styles]] : []
  }))
}

export function cellTextStyle(styles: CellTextStyles | undefined, cell: FormattedCell): CellTextStyle {
  return styles && Object.hasOwn(styles, cell.taskId) ? styles[cell.taskId][cell.col] ?? {} : {}
}

export function updateCellTextStyles(styles: CellTextStyles | undefined, cells: FormattedCell[], patch: CellTextStyle | null): CellTextStyles {
  const next = { ...styles }
  for (const cell of cells) {
    if (!validCellColumn(cell.col) || ['__proto__', 'constructor', 'prototype'].includes(cell.taskId)) continue
    const row = { ...(Object.hasOwn(next, cell.taskId) ? next[cell.taskId] : {}) }
    if (patch === null) delete row[cell.col]
    else row[cell.col] = { ...row[cell.col], ...patch }
    if (Object.keys(row).length) next[cell.taskId] = row
    else delete next[cell.taskId]
  }
  return next
}
