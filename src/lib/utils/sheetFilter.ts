import type { CalendarStyleSettings } from './calendarStyle.ts'
import { formatDelayDays } from './delayDays.ts'
import { isCustomColKey } from './customColumns.ts'
import { taskCompanyAssignments } from './taskCompanyAssignment.ts'
import { formatTaskDuration, parseDurationInput } from './taskDuration.ts'
import { TASK_STATUS_LABELS, TASK_STATUS_ORDER } from './taskStatus.ts'
import type { Locale } from '../i18n/locale.ts'
import type { GanttColKey, MemberWithProfile, ProjectVendorCompany, Task } from '../../types/index.ts'

export const EMPTY_FILTER_TOKEN = '__EMPTY__'
export const SHEET_FILTER_STORAGE_PREFIX = 'sheet-filters:'

export type SheetColumnFilterMap = Partial<Record<string, string[]>>

export interface SheetFilterState {
  query: string
  columns: SheetColumnFilterMap
}

export const EMPTY_SHEET_FILTER_STATE: SheetFilterState = {
  query: '',
  columns: {},
}

export interface SheetFilterOption {
  value: string
  label: string
  count: number
}

export interface SheetFilterContext {
  tasksById: Map<string, Task>
  phaseTaskIds: Set<string>
  assignments: ReturnType<typeof taskCompanyAssignments>
  companiesById: Map<string, ProjectVendorCompany>
  membersByUserId: Map<string, MemberWithProfile>
  calendarStyle: CalendarStyleSettings
  locale: Locale
}

export function sheetFilterStorageKey(projectId: string): string {
  return `${SHEET_FILTER_STORAGE_PREFIX}${projectId}`
}

export function parseStoredSheetFilters(raw: string | null): SheetFilterState {
  if (!raw) return EMPTY_SHEET_FILTER_STATE
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object') return EMPTY_SHEET_FILTER_STATE
    const obj = parsed as { query?: unknown; columns?: unknown }
    const query = typeof obj.query === 'string' ? obj.query : ''
    const columns: SheetColumnFilterMap = {}
    if (obj.columns && typeof obj.columns === 'object' && !Array.isArray(obj.columns)) {
      for (const [key, val] of Object.entries(obj.columns as Record<string, unknown>)) {
        if (Array.isArray(val)) {
          columns[key] = val.filter((item): item is string => typeof item === 'string')
        }
      }
    }
    return { query, columns }
  } catch {
    return EMPTY_SHEET_FILTER_STATE
  }
}

export function loadSheetFilters(projectId: string): SheetFilterState {
  if (!projectId || typeof window === 'undefined') return EMPTY_SHEET_FILTER_STATE
  try {
    return parseStoredSheetFilters(window.localStorage.getItem(sheetFilterStorageKey(projectId)))
  } catch {
    return EMPTY_SHEET_FILTER_STATE
  }
}

export function saveSheetFilters(projectId: string, state: SheetFilterState): void {
  if (!projectId || typeof window === 'undefined') return
  try {
    const hasData = state.query.length > 0 || Object.keys(state.columns).length > 0
    if (!hasData) {
      window.localStorage.removeItem(sheetFilterStorageKey(projectId))
    } else {
      window.localStorage.setItem(sheetFilterStorageKey(projectId), JSON.stringify(state))
    }
  } catch {
    // Ignore storage quota or private browsing failures.
  }
}

export function createSheetFilterContext(params: {
  allTasks: readonly Task[]
  vendorCompanies: readonly ProjectVendorCompany[]
  members: readonly MemberWithProfile[]
  calendarStyle: CalendarStyleSettings
  locale: Locale
}): SheetFilterContext {
  const tasksById = new Map(params.allTasks.map(task => [task.id, task]))
  const phaseTaskIds = new Set<string>()
  for (const task of params.allTasks) {
    if (task.parent_task_id) phaseTaskIds.add(task.parent_task_id)
  }
  const assignments = taskCompanyAssignments([...params.allTasks])
  const companiesById = new Map(params.vendorCompanies.map(company => [company.id, company]))
  const membersByUserId = new Map(params.members.map(member => [member.user_id, member]))
  return {
    tasksById,
    phaseTaskIds,
    assignments,
    companiesById,
    membersByUserId,
    calendarStyle: params.calendarStyle,
    locale: params.locale,
  }
}

function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return ''
  return iso.slice(2, 10).replace(/-/g, '/')
}

function blankOptionLabel(locale: Locale): string {
  return locale === 'ja' ? '(空白)' : '(Blank)'
}

export function getSheetCellFilterEntry(
  task: Task,
  colId: string,
  ctx: SheetFilterContext,
): { value: string; label: string; searchText: string } {
  const blank = blankOptionLabel(ctx.locale)
  const isPhase = ctx.phaseTaskIds.has(task.id)

  switch (colId) {
    case 'name': {
      const trimmed = task.name.trim()
      if (!trimmed) return { value: EMPTY_FILTER_TOKEN, label: blank, searchText: '' }
      const searchText = task.is_side_task ? `!!${task.name} ${task.name}` : task.name
      return { value: trimmed, label: trimmed, searchText }
    }
    case 'phase_id': {
      const parent = task.parent_task_id ? ctx.tasksById.get(task.parent_task_id) : undefined
      if (!parent) return { value: EMPTY_FILTER_TOKEN, label: blank, searchText: '' }
      return { value: parent.id, label: parent.name, searchText: parent.name }
    }
    case 'status': {
      const label = TASK_STATUS_LABELS[task.status][ctx.locale]
      return { value: task.status, label, searchText: label }
    }
    case 'start_date': {
      const iso = task.start_date?.slice(0, 10) ?? ''
      if (!iso) return { value: EMPTY_FILTER_TOKEN, label: blank, searchText: '' }
      const short = formatShortDate(iso)
      return { value: iso, label: short, searchText: `${short} ${iso}` }
    }
    case 'end_date': {
      const iso = task.end_date?.slice(0, 10) ?? ''
      if (!iso) return { value: EMPTY_FILTER_TOKEN, label: blank, searchText: '' }
      const short = formatShortDate(iso)
      return { value: iso, label: short, searchText: `${short} ${iso}` }
    }
    case 'duration': {
      const formatted = formatTaskDuration(task, ctx.calendarStyle, { isPhase })
      if (!formatted) return { value: EMPTY_FILTER_TOKEN, label: blank, searchText: '' }
      return { value: formatted, label: formatted, searchText: formatted }
    }
    case 'assignee': {
      if (task.assigned_company_id) {
        const company = ctx.companiesById.get(task.assigned_company_id)
        const label = company?.name ?? (ctx.locale === 'ja' ? '会社' : 'Company')
        return { value: `company:${task.assigned_company_id}`, label, searchText: label }
      }
      if (task.assignee_id) {
        const member = ctx.membersByUserId.get(task.assignee_id)
        const label = member?.profiles?.display_name || member?.profiles?.email || (ctx.locale === 'ja' ? '以前の担当者' : 'Former assignee')
        return { value: `person:${task.assignee_id}`, label, searchText: label }
      }
      const unassigned = ctx.locale === 'ja' ? '未設定' : 'Unassigned'
      return { value: EMPTY_FILTER_TOKEN, label: unassigned, searchText: '' }
    }
    case 'progress': {
      if (isPhase) return { value: EMPTY_FILTER_TOKEN, label: blank, searchText: '' }
      const label = `${task.progress}%`
      return { value: String(task.progress), label, searchText: label }
    }
    case 'delay_days': {
      if (isPhase || task.delay_days == null) return { value: EMPTY_FILTER_TOKEN, label: blank, searchText: '' }
      const label = formatDelayDays(task.delay_days)
      return { value: String(task.delay_days), label, searchText: label }
    }
    case 'vendor': {
      const assignment = ctx.assignments.get(task.id)
      const company = assignment ? ctx.companiesById.get(assignment.companyId) : undefined
      if (company) return { value: `company:${company.id}`, label: company.name, searchText: company.name }
      if (task.vendor_id) {
        const member = ctx.membersByUserId.get(task.vendor_id)
        const label = member?.profiles?.display_name || member?.profiles?.email || ''
        if (label) return { value: `vendor:${task.vendor_id}`, label, searchText: label }
      }
      return { value: EMPTY_FILTER_TOKEN, label: blank, searchText: '' }
    }
    case 'updated_at': {
      const iso = task.updated_at?.slice(0, 10) ?? ''
      if (!iso) return { value: EMPTY_FILTER_TOKEN, label: blank, searchText: '' }
      const short = formatShortDate(iso)
      return { value: iso, label: short, searchText: `${short} ${iso}` }
    }
    default: {
      if (isCustomColKey(colId)) {
        const raw = task.custom_fields?.[colId]?.trim() ?? ''
        if (!raw) return { value: EMPTY_FILTER_TOKEN, label: blank, searchText: '' }
        return { value: raw, label: raw, searchText: raw }
      }
      return { value: EMPTY_FILTER_TOKEN, label: blank, searchText: '' }
    }
  }
}

export function normalizeActiveColumnFilters(
  columns: SheetColumnFilterMap,
  visibleColumns?: readonly GanttColKey[],
): SheetColumnFilterMap {
  const visibleSet = visibleColumns ? new Set<string>(visibleColumns) : null
  const result: SheetColumnFilterMap = {}
  for (const [colId, selected] of Object.entries(columns)) {
    if (!Array.isArray(selected)) continue
    if (visibleSet && !visibleSet.has(colId)) continue
    result[colId] = selected
  }
  return result
}

export function hasActiveSheetFilters(
  state: SheetFilterState,
  visibleColumns?: readonly GanttColKey[],
): boolean {
  if (state.query.trim().length > 0) return true
  return Object.keys(normalizeActiveColumnFilters(state.columns, visibleColumns)).length > 0
}

const SEARCHABLE_BASE_COLUMNS: readonly string[] = [
  'name',
  'phase_id',
  'status',
  'start_date',
  'end_date',
  'duration',
  'assignee',
  'progress',
  'delay_days',
  'vendor',
  'updated_at',
]

export function applySheetFilters<T extends Task>(
  tasks: readonly T[],
  state: SheetFilterState,
  ctx: SheetFilterContext,
  visibleColumns?: readonly GanttColKey[],
  excludeColumnId?: string,
): T[] {
  const query = state.query.trim().toLowerCase()
  const activeColumns = normalizeActiveColumnFilters(state.columns, visibleColumns)
  const colFilters: Array<[string, Set<string>]> = []
  for (const [colId, selected] of Object.entries(activeColumns)) {
    if (colId === excludeColumnId || !selected) continue
    colFilters.push([colId, new Set(selected)])
  }

  if (!query && colFilters.length === 0) return [...tasks]

  const searchCols = visibleColumns
    ? [...new Set<string>(['name', ...visibleColumns])]
    : null

  return tasks.filter(task => {
    for (const [colId, allowed] of colFilters) {
      const entry = getSheetCellFilterEntry(task, colId, ctx)
      if (!allowed.has(entry.value)) return false
    }
    if (query) {
      const cols = searchCols ?? [...SEARCHABLE_BASE_COLUMNS, ...Object.keys(task.custom_fields ?? {})]
      let matched = false
      for (const colId of cols) {
        const entry = getSheetCellFilterEntry(task, colId, ctx)
        if (entry.searchText.toLowerCase().includes(query)) {
          matched = true
          break
        }
      }
      if (!matched) return false
    }
    return true
  })
}

function compareFilterOptions(colId: string, a: SheetFilterOption, b: SheetFilterOption, locale: Locale): number {
  if (a.value === EMPTY_FILTER_TOKEN && b.value !== EMPTY_FILTER_TOKEN) return 1
  if (b.value === EMPTY_FILTER_TOKEN && a.value !== EMPTY_FILTER_TOKEN) return -1
  if (colId === 'status') {
    const idxA = TASK_STATUS_ORDER.indexOf(a.value as (typeof TASK_STATUS_ORDER)[number])
    const idxB = TASK_STATUS_ORDER.indexOf(b.value as (typeof TASK_STATUS_ORDER)[number])
    const orderA = idxA === -1 ? TASK_STATUS_ORDER.length : idxA
    const orderB = idxB === -1 ? TASK_STATUS_ORDER.length : idxB
    if (orderA !== orderB) return orderA - orderB
  }
  if (colId === 'progress' || colId === 'delay_days') {
    const numA = Number(a.value)
    const numB = Number(b.value)
    if (Number.isFinite(numA) && Number.isFinite(numB)) return numA - numB
  }
  if (colId === 'duration') {
    const numA = parseDurationInput(a.value) ?? Number.MAX_SAFE_INTEGER
    const numB = parseDurationInput(b.value) ?? Number.MAX_SAFE_INTEGER
    if (numA !== numB) return numA - numB
  }
  if (colId === 'start_date' || colId === 'end_date' || colId === 'updated_at') {
    return a.value.localeCompare(b.value)
  }
  return a.label.localeCompare(b.label, locale === 'ja' ? 'ja' : 'en')
}

export function getSheetColumnFilterOptions(
  baseTasks: readonly Task[],
  colId: string,
  state: SheetFilterState,
  ctx: SheetFilterContext,
  visibleColumns?: readonly GanttColKey[],
): SheetFilterOption[] {
  const scopedTasks = applySheetFilters(baseTasks, state, ctx, visibleColumns, colId)
  const counts = new Map<string, SheetFilterOption>()

  for (const task of scopedTasks) {
    const entry = getSheetCellFilterEntry(task, colId, ctx)
    const existing = counts.get(entry.value)
    if (existing) {
      existing.count += 1
    } else {
      counts.set(entry.value, { value: entry.value, label: entry.label, count: 1 })
    }
  }

  // Keep any currently checked value visible even if no rows match anymore.
  const selected = state.columns[colId]
  if (selected && selected.length > 0) {
    for (const val of selected) {
      if (counts.has(val)) continue
      const fromBase = baseTasks.find(task => getSheetCellFilterEntry(task, colId, ctx).value === val)
      const label = fromBase
        ? getSheetCellFilterEntry(fromBase, colId, ctx).label
        : (val === EMPTY_FILTER_TOKEN ? blankOptionLabel(ctx.locale) : val)
      counts.set(val, { value: val, label, count: 0 })
    }
  }

  return [...counts.values()].sort((a, b) => compareFilterOptions(colId, a, b, ctx.locale))
}
