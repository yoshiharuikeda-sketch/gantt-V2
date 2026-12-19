import type { BuiltinGanttColKey, CustomGanttColKey, GanttColKey } from '../../types/index.ts'
import { isCustomColKey, type CustomColumnDefinition } from './customColumns.ts'

export interface ColumnDefinitionMeta {
  key: BuiltinGanttColKey
  ja: string
  en: string
}

export const COLUMN_MENU_DEFINITIONS: readonly ColumnDefinitionMeta[] = [
  { key: 'name', ja: 'タスク名（常に表示）', en: 'Task Name (always visible)' },
  { key: 'phase_id', ja: 'フェーズ', en: 'Phase' },
  { key: 'status', ja: 'ステータス', en: 'Status' },
  { key: 'start_date', ja: '開始日', en: 'Start Date' },
  { key: 'end_date', ja: '終了日', en: 'End Date' },
  { key: 'duration', ja: '期間', en: 'Duration' },
  { key: 'assignee', ja: '担当者', en: 'Assignee' },
  { key: 'progress', ja: '進捗率', en: 'Progress' },
  { key: 'delay_days', ja: '遅延日数（＋遅延／−前倒し）', en: 'Delay days (+ late / − early)' },
  { key: 'vendor', ja: '担当', en: 'Responsible' },
  { key: 'updated_at', ja: '更新日', en: 'Updated' },
]

export const COLUMN_LABELS: Record<BuiltinGanttColKey, { ja: string; en: string }> = {
  name: { ja: 'タスク名', en: 'Task Name' },
  phase_id: { ja: 'フェーズ', en: 'Phase' },
  status: { ja: 'ステータス', en: 'Status' },
  start_date: { ja: '開始日', en: 'Start Date' },
  end_date: { ja: '終了日', en: 'End Date' },
  duration: { ja: '期間', en: 'Duration' },
  assignee: { ja: '担当者', en: 'Assignee' },
  progress: { ja: '進捗率', en: 'Progress' },
  delay_days: { ja: '遅延日数', en: 'Delay' },
  vendor: { ja: '担当', en: 'Responsible' },
  updated_at: { ja: '更新日', en: 'Updated' },
}

export const DEFAULT_VISIBLE_COLUMNS: BuiltinGanttColKey[] = COLUMN_MENU_DEFINITIONS.map(col => col.key)

const VALID_BUILTIN_COL_SET = new Set<BuiltinGanttColKey>(DEFAULT_VISIBLE_COLUMNS)

export function isValidColKey(
  value: unknown,
  customColumns?: readonly CustomColumnDefinition[],
): value is GanttColKey {
  if (typeof value !== 'string') return false
  if (VALID_BUILTIN_COL_SET.has(value as BuiltinGanttColKey)) return true
  if (!isCustomColKey(value)) return false
  return customColumns ? customColumns.some(col => col.key === value) : true
}

export function normalizeVisibleColumns(
  columns: readonly unknown[],
  customColumns?: readonly CustomColumnDefinition[],
): GanttColKey[] {
  const valid = columns.filter((col): col is GanttColKey => isValidColKey(col, customColumns))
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

export function reconcileVisibleCustomColumns(
  columns: readonly GanttColKey[],
  customColumns: readonly CustomColumnDefinition[],
  knownCustomKeys: readonly string[],
): { columns: GanttColKey[]; knownCustomKeys: CustomGanttColKey[]; changed: boolean } {
  const activeCustomKeys = customColumns.map(col => col.key)
  const activeCustomSet = new Set<string>(activeCustomKeys)
  const knownSet = new Set(knownCustomKeys)
  const nextColumns = normalizeVisibleColumns(
    columns.filter(key => !isCustomColKey(key) || activeCustomSet.has(key)),
  )
  for (const col of customColumns) {
    if (!knownSet.has(col.key) && !nextColumns.includes(col.key)) {
      nextColumns.push(col.key)
    }
  }
  const changed =
    nextColumns.length !== columns.length
    || nextColumns.some((key, index) => key !== columns[index])
    || activeCustomKeys.length !== knownCustomKeys.length
    || activeCustomKeys.some((key, index) => key !== knownCustomKeys[index])
  return { columns: nextColumns, knownCustomKeys: activeCustomKeys, changed }
}

export interface StoredColumnPreferences {
  columns: GanttColKey[]
  showWbs: boolean
  knownCustomKeys: CustomGanttColKey[]
  needsMigration: boolean
}

function migrateDurationColumn(columns: GanttColKey[], rawColumns: readonly unknown[]): GanttColKey[] {
  const hadLegacyDuration = rawColumns.some(col => col === 'duration_w' || col === 'duration_c')
  const legacyIdx = rawColumns.findIndex(col => col === 'duration_w' || col === 'duration_c')
  if (columns.includes('duration')) return columns
  const next = [...columns]
  const endIdx = next.indexOf('end_date')
  const startIdx = next.indexOf('start_date')
  const insertAt = hadLegacyDuration && legacyIdx >= 0
    ? Math.min(legacyIdx, next.length)
    : endIdx >= 0 ? endIdx + 1 : startIdx >= 0 ? startIdx + 1 : 1
  next.splice(insertAt, 0, 'duration')
  return next
}

export function parseStoredColumnPreferences(raw: string | null, alignLegacy = false): StoredColumnPreferences | null {
  if (!raw) return null
  try {
    const value = JSON.parse(raw) as {
      columns?: unknown
      showWbs?: unknown
      aligned?: unknown
      durationAligned?: unknown
      durationSingleAligned?: unknown
      knownCustomKeys?: unknown
    } | null
    if (!value || !Array.isArray(value.columns)) return null
    const rawColumns = value.columns
    const savedColumns = rawColumns.filter((key): key is GanttColKey => isValidColKey(key))
    const showWbs = value.showWbs !== false
    const needsLegacyAlign = alignLegacy && value.aligned !== true
    const needsDurationAlign = value.durationSingleAligned !== true
    const needsMigration = needsLegacyAlign || needsDurationAlign
    const knownCustomKeys = Array.isArray(value.knownCustomKeys)
      ? [...new Set(value.knownCustomKeys.filter(isCustomColKey))]
      : savedColumns.filter(isCustomColKey)
    let columns = needsLegacyAlign
      ? DEFAULT_VISIBLE_COLUMNS.filter(key => savedColumns.includes(key) || ['phase_id', 'status', 'vendor', 'updated_at'].includes(key))
      : savedColumns
    columns = normalizeVisibleColumns(columns)
    if (needsDurationAlign) {
      columns = migrateDurationColumn(columns, rawColumns)
    }
    return {
      columns,
      showWbs,
      knownCustomKeys,
      needsMigration,
    }
  } catch {
    return null
  }
}
