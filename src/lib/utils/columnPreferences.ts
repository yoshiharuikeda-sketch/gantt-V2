import type { GanttColKey } from '../../types/index.ts'

export interface ColumnDefinitionMeta {
  key: GanttColKey
  ja: string
  en: string
}

export const COLUMN_MENU_DEFINITIONS: readonly ColumnDefinitionMeta[] = [
  { key: 'name', ja: 'タスク名（常に表示）', en: 'Task Name (always visible)' },
  { key: 'phase_id', ja: 'フェーズ', en: 'Phase' },
  { key: 'status', ja: 'ステータス', en: 'Status' },
  { key: 'start_date', ja: '開始日', en: 'Start Date' },
  { key: 'end_date', ja: '終了日', en: 'End Date' },
  { key: 'assignee', ja: '担当者', en: 'Assignee' },
  { key: 'progress', ja: '進捗率', en: 'Progress' },
  { key: 'delay_days', ja: '遅延日数（＋遅延／−前倒し）', en: 'Delay days (+ late / − early)' },
  { key: 'vendor', ja: '担当', en: 'Responsible' },
  { key: 'updated_at', ja: '更新日', en: 'Updated' },
]

export const COLUMN_LABELS: Record<GanttColKey, { ja: string; en: string }> = {
  name: { ja: 'タスク名', en: 'Task Name' },
  phase_id: { ja: 'フェーズ', en: 'Phase' },
  status: { ja: 'ステータス', en: 'Status' },
  start_date: { ja: '開始日', en: 'Start Date' },
  end_date: { ja: '終了日', en: 'End Date' },
  assignee: { ja: '担当者', en: 'Assignee' },
  progress: { ja: '進捗率', en: 'Progress' },
  delay_days: { ja: '遅延日数', en: 'Delay' },
  vendor: { ja: '担当', en: 'Responsible' },
  updated_at: { ja: '更新日', en: 'Updated' },
}

export const DEFAULT_VISIBLE_COLUMNS: GanttColKey[] = COLUMN_MENU_DEFINITIONS.map(col => col.key)

const VALID_COL_SET = new Set<GanttColKey>(DEFAULT_VISIBLE_COLUMNS)

export function normalizeVisibleColumns(columns: readonly unknown[]): GanttColKey[] {
  const valid = columns.filter((col): col is GanttColKey => typeof col === 'string' && VALID_COL_SET.has(col as GanttColKey))
  return [...new Set<GanttColKey>(['name', ...valid])]
}

export function toggleVisibleColumn(columns: readonly GanttColKey[], col: GanttColKey, visible: boolean): GanttColKey[] {
  const current = normalizeVisibleColumns(columns)
  if (col === 'name') return current
  if (visible) {
    return current.includes(col) ? current : [...current, col]
  }
  return current.filter(key => key !== col)
}

export function reorderVisibleColumns(
  columns: readonly GanttColKey[],
  draggedCol: GanttColKey,
  targetCol: GanttColKey,
): GanttColKey[] {
  const current = normalizeVisibleColumns(columns)
  if (draggedCol === 'name' || targetCol === 'name' || draggedCol === targetCol) return current
  if (!current.includes(draggedCol) || !current.includes(targetCol)) return current
  const next = current.filter(key => key !== draggedCol)
  const destination = current.indexOf(targetCol)
  next.splice(destination, 0, draggedCol)
  return next
}

export interface StoredColumnPreferences {
  columns: GanttColKey[]
  showWbs: boolean
  needsMigration: boolean
}

export function parseStoredColumnPreferences(raw: string | null, alignLegacy = false): StoredColumnPreferences | null {
  if (!raw) return null
  try {
    const value = JSON.parse(raw) as { columns?: unknown; showWbs?: unknown; aligned?: unknown } | null
    if (!value || !Array.isArray(value.columns)) return null
    const savedColumns = value.columns.filter((key): key is GanttColKey => typeof key === 'string' && VALID_COL_SET.has(key as GanttColKey))
    const showWbs = value.showWbs !== false
    const needsMigration = alignLegacy && value.aligned !== true
    const columns = needsMigration
      ? DEFAULT_VISIBLE_COLUMNS.filter(key => savedColumns.includes(key) || ['phase_id', 'status', 'vendor', 'updated_at'].includes(key))
      : savedColumns
    return {
      columns: normalizeVisibleColumns(columns),
      showWbs,
      needsMigration,
    }
  } catch {
    return null
  }
}
