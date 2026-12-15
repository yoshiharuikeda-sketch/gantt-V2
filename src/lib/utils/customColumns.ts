import type { BuiltinGanttColKey, CustomGanttColKey, GanttColKey } from '../../types/index.ts'
import type { Locale } from '../i18n/locale.ts'

export const MAX_CUSTOM_COLUMNS = 3
export const MAX_CUSTOM_COLUMN_NAME_LENGTH = 40
export const MAX_CUSTOM_FIELD_VALUE_LENGTH = 1000

export interface CustomColumnDefinition {
  key: CustomGanttColKey
  name: string
}

export const BUILTIN_COLUMN_LABELS: Record<BuiltinGanttColKey, { ja: string; en: string }> = {
  name: { ja: 'タスク名', en: 'Task Name' },
  phase_id: { ja: 'フェーズ', en: 'Phase' },
  status: { ja: 'ステータス', en: 'Status' },
  start_date: { ja: '開始日', en: 'Start Date' },
  end_date: { ja: '終了日', en: 'End Date' },
  duration_w: { ja: '期間(W)', en: 'Duration (W)' },
  duration_c: { ja: '期間(C)', en: 'Duration (C)' },
  assignee: { ja: '担当者', en: 'Assignee' },
  progress: { ja: '進捗率', en: 'Progress' },
  delay_days: { ja: '遅延日数', en: 'Delay' },
  vendor: { ja: '担当', en: 'Responsible' },
  updated_at: { ja: '更新日', en: 'Updated' },
}

export function isCustomColKey(value: unknown): value is CustomGanttColKey {
  return typeof value === 'string' && /^custom_[a-z0-9_]{1,32}$/.test(value)
}

export function createCustomColumnKey(existing: readonly CustomColumnDefinition[]): CustomGanttColKey {
  const used = new Set(existing.map(col => col.key))
  for (let attempt = 0; attempt < 16; attempt++) {
    const token = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 8)
      : Math.random().toString(36).slice(2, 10)
    const candidate = `custom_${token}` as CustomGanttColKey
    if (isCustomColKey(candidate) && !used.has(candidate)) return candidate
  }
  let index = 1
  while (used.has(`custom_${index}` as CustomGanttColKey)) index++
  return `custom_${index}` as CustomGanttColKey
}

export function normalizeCustomColumnName(raw: string): string {
  const trimmed = raw.trim().slice(0, MAX_CUSTOM_COLUMN_NAME_LENGTH)
  if (!trimmed) throw new Error('列名を入力してください。')
  return trimmed
}

export function readCustomColumns(value: unknown): CustomColumnDefinition[] {
  if (!Array.isArray(value)) return []
  const result: CustomColumnDefinition[] = []
  const seen = new Set<string>()
  for (const item of value) {
    if (result.length >= MAX_CUSTOM_COLUMNS) break
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue
    const key = Reflect.get(item, 'key')
    const rawName = Reflect.get(item, 'name')
    if (!isCustomColKey(key) || seen.has(key) || typeof rawName !== 'string') continue
    const name = rawName.trim().slice(0, MAX_CUSTOM_COLUMN_NAME_LENGTH)
    if (!name) continue
    seen.add(key)
    result.push({ key, name })
  }
  return result
}

export function addCustomColumn(
  columns: readonly CustomColumnDefinition[],
  rawName: string,
): CustomColumnDefinition[] {
  const current = readCustomColumns(columns)
  if (current.length >= MAX_CUSTOM_COLUMNS) {
    throw new Error(`任意列は${MAX_CUSTOM_COLUMNS}つまで追加できます。`)
  }
  const name = normalizeCustomColumnName(rawName)
  return [...current, { key: createCustomColumnKey(current), name }]
}

export function renameCustomColumn(
  columns: readonly CustomColumnDefinition[],
  key: CustomGanttColKey,
  rawName: string,
): CustomColumnDefinition[] {
  const current = readCustomColumns(columns)
  const name = normalizeCustomColumnName(rawName)
  return current.map(col => (col.key === key ? { ...col, name } : col))
}

export function removeCustomColumn(
  columns: readonly CustomColumnDefinition[],
  key: CustomGanttColKey,
): CustomColumnDefinition[] {
  return readCustomColumns(columns).filter(col => col.key !== key)
}

export function readTaskCustomFields(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const entries: [string, string][] = []
  for (const [key, raw] of Object.entries(value)) {
    if (!isCustomColKey(key) || ['__proto__', 'constructor', 'prototype'].includes(key)) continue
    if (typeof raw !== 'string') continue
    const text = raw.slice(0, MAX_CUSTOM_FIELD_VALUE_LENGTH)
    if (text.length > 0) entries.push([key, text])
  }
  return Object.fromEntries(entries)
}

export function updateTaskCustomField(
  fields: Record<string, string> | null | undefined,
  key: CustomGanttColKey,
  value: string,
): Record<string, string> {
  const next = readTaskCustomFields(fields)
  const text = value.slice(0, MAX_CUSTOM_FIELD_VALUE_LENGTH)
  if (text.length === 0) delete next[key]
  else next[key] = text
  return next
}

export function getColumnLabel(
  col: GanttColKey,
  locale: Locale,
  customColumns: readonly CustomColumnDefinition[] = [],
): string {
  if (isCustomColKey(col)) {
    return customColumns.find(item => item.key === col)?.name ?? (locale === 'en' ? 'Custom' : '任意列')
  }
  return BUILTIN_COLUMN_LABELS[col][locale]
}
