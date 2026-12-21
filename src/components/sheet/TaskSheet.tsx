'use client'

import { ProjectDisplayControls } from '@/components/project/ProjectDisplayControls'
import { ProjectTaskVisibilityMenu } from '@/components/project/TaskVisibilityMenu'

import { useWbsColumnWidth } from '@/hooks/useWbsColumnWidth'
import { ProgressReviewValue } from '@/components/task/ProgressReviewValue'
import { VendorRequestIcon } from '@/components/vendor/VendorRequestIcon'
import { VendorTaskLock } from '@/components/vendor/VendorTaskLock'
import { TaskResponsibleName } from '@/components/task/TaskResponsibleName'
import { PhaseAssigneeCell } from '@/components/gantt/PhaseAssigneeCell'
import { TASK_STATUS_BADGE_CLASSES, TASK_STATUS_LABELS, aggregateTaskStatuses, parseTaskStatus } from '@/lib/utils/taskStatus'

import { sideTaskInput, SIDE_TASK_TEXT_STYLE } from '@/lib/utils/sideTasks'


import { getLayoutViewport, toLayoutPixels } from '@/lib/utils/appZoom'
import { parseDelayDays, formatDelayDays } from '@/lib/utils/delayDays'
import { useProjectViewState } from '@/hooks/useProjectViewState'
import { useColumnReorder } from '@/hooks/useColumnReorder'
import { GanttColumnMenu } from '@/components/gantt/GanttColumnMenu'
import { ColumnDragGhost } from '@/components/shared/ColumnDragGhost'
import { UndoRedoButtons } from '@/components/shared/UndoRedoButtons'
import { DEFAULT_BAR_PREFERENCES } from '@/lib/utils/barAppearance'
import { DEFAULT_CALENDAR_STYLE, type CalendarStyleSettings } from '@/lib/utils/calendarStyle'
import { getColumnLabel, isCustomColKey, MAX_CUSTOM_FIELD_VALUE_LENGTH, updateTaskCustomField } from '@/lib/utils/customColumns'
import { computeCalendarDuration, computeWorkingDuration, endDateForWorkingDuration, formatTaskDuration, nextWorkingDayOnOrAfter, parseDurationExpression, parseDurationInput, resolveDurationEditDates, resolvedDurationMode, tokyoTodayIso } from '@/lib/utils/taskDuration'
import { DurationModeConfirmDialog, type PendingDurationModeConfirm } from '@/components/gantt/DurationModeConfirmDialog'
import { useBarAppearanceStore } from '@/store/barAppearanceStore'
import { taskRequest } from '@/lib/taskMutationClient'
import { pasteTasksOptimistically } from '@/lib/utils/optimisticTaskPaste'
import { aggregateTaskDates } from '@/lib/utils/taskDates'

import { useState, useCallback, useRef, useEffect, useMemo } from 'react'
import {
  useReactTable,
  getCoreRowModel,
  getSortedRowModel,
  flexRender,
  createColumnHelper,
  type SortingState,
  type CellContext,
} from '@tanstack/react-table'
import { ChevronUp, ChevronDown, ChevronsUpDown, Search, X } from 'lucide-react'
import { SheetColumnFilterPopover } from './SheetColumnFilterPopover'
import {
  EMPTY_SHEET_FILTER_STATE,
  applySheetFilters,
  createSheetFilterContext,
  getSheetColumnFilterOptions,
  hasActiveSheetFilters,
  loadSheetFilters,
  saveSheetFilters,
  type SheetFilterState,
} from '@/lib/utils/sheetFilter'
import { useTaskStore } from '@/store/taskStore'
import { useProjectStore } from '@/store/projectStore'
import { useUiStore } from '@/store/uiStore'
import { usePermissions } from '@/hooks/usePermissions'
import { useVisibleTasks } from '@/hooks/useVisibleTasks'
import { useUndoRedo } from '@/hooks/useUndoRedo'
import { canEditAssignedTask, canCreateAssignedTask } from '@/lib/utils/taskResponsibility'
import { confirmParentDates } from '@/lib/confirmParentDates'
import { orderHierarchy } from '@/lib/utils/taskHierarchy'
import { buildWbsNumberMap } from '@/lib/utils/taskTree'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import type { DurationMode, Task, TaskStatus, GanttColKey } from '@/types'
import { useLocale, useT } from '@/components/i18n/LocaleController'

// ─── Context menu (right-click on task row) ───────────────────────────────────

interface SheetContextMenuProps {
  onAddChild?: () => void
  sideTask?: boolean
  onToggleSideTask?: () => void
  onOpenMaterials?: () => void
  onOpenTaskReview?: () => void
  canEdit: boolean
  x: number
  y: number
  onDeleteTask: () => void
  onCopyRow: () => void
  onCutRow: () => void
  onClose: () => void
}

function SheetContextMenu({ sideTask, onToggleSideTask, onOpenMaterials, onOpenTaskReview, x, y, onAddChild, canEdit, onDeleteTask, onCopyRow, onCutRow, onClose }: SheetContextMenuProps) {
  const t = useT()
  // Clamp to viewport so the menu doesn't overflow off-screen
  const [pos, setPos] = useState({ left: x, top: y })
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!menuRef.current) return
    const { offsetWidth, offsetHeight } = menuRef.current
    const left = Math.max(8, Math.min(toLayoutPixels(x), getLayoutViewport().width - offsetWidth - 8))
    const top = Math.max(8, Math.min(toLayoutPixels(y), getLayoutViewport().height - offsetHeight - 8))
    setPos({ left, top })
  }, [x, y])

  // Close on any outside click
  useEffect(() => {
    const handler = () => onClose()
    document.addEventListener('click', handler)
    return () => document.removeEventListener('click', handler)
  }, [onClose])

  return (
    <div
      ref={menuRef}
      className="fixed z-50 bg-popover text-popover-foreground border border-border rounded shadow-lg py-1 min-w-[160px]"
      style={{ left: pos.left, top: pos.top }}
      onClick={(e) => e.stopPropagation()}
    >
      {onToggleSideTask && <button disabled={!canEdit} onClick={onToggleSideTask}
        className="w-full px-3 py-1.5 text-xs text-left text-popover-foreground hover:bg-accent disabled:opacity-40">
        {sideTask ? t('通常タスクにする', 'Make regular task') : t('サイドタスクにする', 'Make side task')}
      </button>}
      {onOpenTaskReview && <button onClick={onOpenTaskReview} className="w-full px-3 py-1.5 text-xs text-left text-popover-foreground hover:bg-accent">
        {t('タスクレビュー', 'Task Review')}
      </button>}
      {onOpenMaterials && <button onClick={onOpenMaterials} className="w-full px-3 py-1.5 text-xs text-left text-popover-foreground hover:bg-accent">
        {t('関連資料', 'Related materials')}
      </button>}
      {onAddChild && <button onClick={onAddChild}
        className="w-full px-3 py-1.5 text-xs text-left text-popover-foreground hover:bg-accent hover:text-accent-foreground">
        {t('サブタスクを追加', 'Add subtask')}
      </button>}
      <button
        onClick={onCopyRow}
        className="w-full flex items-center justify-between px-3 py-1.5 text-xs text-left text-popover-foreground hover:bg-accent hover:text-accent-foreground cursor-pointer"
      >
        <span>{t('行をコピー', 'Copy row')}</span>
        <span className="ml-4 text-muted-foreground">Cmd+C</span>
      </button>
      <button
        disabled={!canEdit}
        onClick={onCutRow}
        className="w-full flex items-center justify-between px-3 py-1.5 text-xs text-left text-popover-foreground hover:bg-accent hover:text-accent-foreground cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
      >
        <span>{t('行を切り取り', 'Cut row')}</span>
        <span className="ml-4 text-muted-foreground">Cmd+X</span>
      </button>
      <button
        disabled={!canEdit}
        onClick={onDeleteTask}
        className="w-full flex items-center px-3 py-1.5 text-xs text-left text-destructive hover:bg-destructive/10 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
      >
        {t('行を削除', 'Delete row')}
      </button>
    </div>
  )
}

// ─── Module augmentation for typed table meta ─────────────────────────────────

declare module '@tanstack/react-table' {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface TableMeta<TData> {
    selectedCell: { rowId: string; columnId: string } | null
    editingCell: { rowId: string; columnId: string } | null
    /** initialChar: when entering edit mode via printable key, the character to pre-fill */
    initialChar: string | null
    /** wrapText: when true, cell display text wraps instead of truncating */
    wrapText: boolean
    calendarStyle: CalendarStyleSettings
    canEditTask: (task: Task) => boolean
    isPhaseTask: (rowId: string) => boolean
    selectCell: (rowId: string, columnId: string) => void
    editCell: (rowId: string, columnId: string, char?: string) => void
    commitCell: (rowId: string, columnId: string, value: string) => void
    cancelCell: () => void
    /** navigateCell moves selection; openEditOnArrive=true also enters edit mode (used by Tab/Enter in edit) */
    navigateCell: (rowId: string, columnId: string, direction: 'next' | 'prev' | 'up' | 'down', openEditOnArrive?: boolean) => void
  }
}

// ─── Constants ────────────────────────────────────────────────────────────────

const STATUS_LABELS = TASK_STATUS_LABELS
const STATUS_BADGE_CLASSES = TASK_STATUS_BADGE_CLASSES

const EDITABLE_COLUMNS = new Set<string>(['name', 'status', 'start_date', 'end_date', 'duration', 'progress', 'delay_days'])
const PHASE_READ_ONLY_COLUMNS = new Set<string>(['status', 'start_date', 'end_date', 'duration', 'progress', 'delay_days'])

function isEditableColumn(columnId: string): boolean {
  return EDITABLE_COLUMNS.has(columnId) || isCustomColKey(columnId)
}

function formatDate(iso: string | null): string {
  if (!iso) return '—'
  return iso.slice(2, 10).replace(/-/g, '/')
}

function rawValue(task: Task, columnId: string, calendarStyle: CalendarStyleSettings = DEFAULT_CALENDAR_STYLE): string {
  switch (columnId) {
    case 'name':       return task.is_side_task ? `!!${task.name}` : task.name
    case 'status':     return task.status
    case 'start_date': return task.start_date ?? ''
    case 'end_date':   return task.end_date ?? ''
    case 'duration':   return formatTaskDuration(task, calendarStyle) ?? ''
    case 'delay_days': return task.delay_days == null ? '' : String(task.delay_days)
    case 'progress':   return String(task.progress)
    default:           return isCustomColKey(columnId) ? (task.custom_fields?.[columnId] ?? '') : ''
  }
}

// ─── Cell highlight helper ────────────────────────────────────────────────────

function cellClass(isSelected: boolean, isEditing: boolean, isEditable: boolean): string {
  const base = 'p-0 border border-slate-200 h-9'
  if (isEditing)  return `${base} ring-2 ring-inset ring-indigo-500 bg-white`
  if (isSelected) return `${base} ring-2 ring-inset ring-indigo-400 bg-indigo-50`
  if (isEditable) return `${base} hover:bg-indigo-50 cursor-pointer`
  return base
}

// ─── Shared key handler for edit mode ────────────────────────────────────────
// Called from within an active input/select while editing.

function makeEditKeyHandler(
  e: React.KeyboardEvent<HTMLElement>,
  rowId: string,
  columnId: string,
  getValue: () => string,
  meta: {
    commitCell: (r: string, c: string, v: string) => void
    cancelCell: () => void
    navigateCell: (r: string, c: string, dir: 'next' | 'prev' | 'up' | 'down', openEditOnArrive?: boolean) => void
  },
) {
  if (e.key === 'Tab') {
    e.preventDefault()
    meta.commitCell(rowId, columnId, getValue())
    // After confirm, move to next/prev cell and immediately enter edit mode (like GanttLeftPanel)
    meta.navigateCell(rowId, columnId, e.shiftKey ? 'prev' : 'next', true)
  } else if (e.key === 'Enter') {
    e.preventDefault()
    meta.commitCell(rowId, columnId, getValue())
    // After confirm, move down and enter edit mode on that cell
    meta.navigateCell(rowId, columnId, 'down', true)
  } else if (e.key === 'Escape') {
    e.preventDefault()
    meta.cancelCell()
  }
}

// ─── Editable cell renderers ──────────────────────────────────────────────────

function EditableTextCell({ info }: { info: CellContext<Task, unknown> }) {
  const { row, column, table } = info
  const meta = table.options.meta!
  const isEditing =
    meta.editingCell?.rowId === row.id && meta.editingCell.columnId === column.id
  const isDuration = column.id === 'duration'
  const inputRef = useRef<HTMLInputElement>(null)
  const skipBlurCommit = useRef(false)

  // When entering edit mode via printable key, replace content with that character.
  const startValue =
    isEditing && meta.initialChar !== null
      ? meta.initialChar
      : rawValue(row.original, column.id, meta.calendarStyle)

  // Position cursor at end after entering edit mode. Must run unconditionally (hooks rule).
  useEffect(() => {
    if (!isEditing || !inputRef.current) return
    skipBlurCommit.current = false
    const el = inputRef.current
    el.focus()
    const len = el.value.length
    el.setSelectionRange(len, len)
  }, [isEditing])

  if (!isEditing) {
    const displayValue = isDuration
      ? (info.getValue() == null ? '—' : String(info.getValue()))
      : String(info.getValue() ?? '')
    return (
      <span className={`block w-full h-full px-2 py-1 text-sm leading-5 ${isDuration ? 'tabular-nums text-right' : ''} ${meta.wrapText ? 'whitespace-normal break-words' : 'truncate'}`}>
        {column.id === 'name' && <VendorTaskLock task={row.original} />}
        {displayValue}
        {column.id === 'name' && <VendorRequestIcon task={row.original} />}
      </span>
    )
  }

  return (
    <input
      ref={inputRef}
      autoFocus
      inputMode={isDuration ? 'text' : undefined}
      defaultValue={startValue}
      maxLength={isCustomColKey(column.id) ? MAX_CUSTOM_FIELD_VALUE_LENGTH : undefined}
      className="w-full h-full px-2 py-1 text-sm bg-white outline-none"
      onBlur={(e) => { if (!skipBlurCommit.current) meta.commitCell(row.id, column.id, e.currentTarget.value) }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === 'Tab' || e.key === 'Escape') skipBlurCommit.current = true
        makeEditKeyHandler(e, row.id, column.id, () => inputRef.current?.value ?? '', meta)
      }}
    />
  )
}

function EditableDateCell({ info }: { info: CellContext<Task, string | null> }) {
  const { row, column, table } = info
  const meta = table.options.meta!
  const isEditing =
    meta.editingCell?.rowId === row.id && meta.editingCell.columnId === column.id
  const inputRef = useRef<HTMLInputElement>(null)

  // Printable key on date field: clear value (browser native date picker handles entry)
  const startValue = isEditing && meta.initialChar !== null ? '' : (info.getValue() ?? '')

  if (!isEditing) {
    return (
      <span className={`block w-full h-full px-2 py-1 text-sm leading-5 ${meta.wrapText ? 'whitespace-normal break-words' : ''}`}>
        {formatDate(info.getValue())}
      </span>
    )
  }

  return (
    <input
      ref={inputRef}
      autoFocus
      type="date"
      defaultValue={startValue}
      className="w-full h-full px-2 py-1 text-sm bg-white outline-none"
      onBlur={(e) => meta.commitCell(row.id, column.id, e.currentTarget.value)}
      onKeyDown={(e) =>
        makeEditKeyHandler(e, row.id, column.id, () => inputRef.current?.value ?? '', meta)
      }
    />
  )
}

function EditableProgressCell({ info }: { info: CellContext<Task, number | null | undefined> }) {
  const { row, column, table } = info
  const meta = table.options.meta!
  const isEditing =
    meta.editingCell?.rowId === row.id && meta.editingCell.columnId === column.id
  const inputRef = useRef<HTMLInputElement>(null)
  const skipBlurCommit = useRef(false)

  // Printable digit key: start fresh with that digit; otherwise preserve existing value.
  const startValue =
    isEditing && meta.initialChar !== null ? meta.initialChar : String(info.getValue() ?? '')

  useEffect(() => {
    if (!isEditing) return
    skipBlurCommit.current = false
    inputRef.current?.focus()
  }, [isEditing])

  if (!isEditing) {
    return (
      <span className={`block w-full h-full px-2 py-1 text-sm leading-5 ${meta.wrapText ? 'whitespace-normal break-words' : ''}`}>
        <ProgressReviewValue task={row.original}>{column.id === 'delay_days' ? formatDelayDays(info.getValue()) : `${info.getValue()}%`}</ProgressReviewValue>
      </span>
    )
  }

  return (
    <input
      ref={inputRef}
      autoFocus
      type={column.id === 'delay_days' ? 'text' : 'number'}
      min={column.id === 'progress' ? 0 : undefined}
      max={column.id === 'progress' ? 100 : undefined}
      step={1}
      title={column.id === 'delay_days' ? '+ late / − early, 0 on schedule, blank unreported' : undefined}
      defaultValue={startValue}
      className="w-full h-full px-2 py-1 text-sm bg-white outline-none"
      onBlur={(e) => { if (!skipBlurCommit.current) meta.commitCell(row.id, column.id, e.currentTarget.value) }}
      onKeyDown={(e) => {
        // Keyboard confirmation/cancellation moves focus and also triggers blur.
        if (e.key === 'Enter' || e.key === 'Tab' || e.key === 'Escape') skipBlurCommit.current = true
        makeEditKeyHandler(e, row.id, column.id, () => inputRef.current?.value ?? '', meta)
      }}
    />
  )
}

function EditableStatusCell({ info }: { info: CellContext<Task, TaskStatus> }) {
  const locale = useLocale()
  const t = useT()
  const { row, column, table } = info
  const meta = table.options.meta!
  const status = info.getValue()
  const selectRef = useRef<HTMLSelectElement>(null)
  const skipBlurCommit = useRef(false)
  const isEditing =
    meta.editingCell?.rowId === row.id && meta.editingCell.columnId === column.id
  const isPhase = meta.isPhaseTask(row.id)
  const canEdit = !isPhase && meta.canEditTask(row.original)

  useEffect(() => {
    if (isEditing) selectRef.current?.focus()
  }, [isEditing])

  return (
    <span
      className={`group relative block w-full h-full px-2 py-1 ${meta.wrapText ? 'whitespace-normal' : ''}`}
      title={isPhase ? t('フェーズのステータスは子タスクから自動判別されます', 'Phase status is automatically derived from child tasks') : undefined}
    >
      <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium ${STATUS_BADGE_CLASSES[status]}`}>
        {STATUS_LABELS[status][locale]}
      </span>
      {canEdit && <>
        <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-1 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-500 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100" />
        <select
          ref={selectRef}
          aria-label={t(`${row.original.name}のステータス`, `Status for ${row.original.name}`)}
          value={status}
          tabIndex={isEditing ? 0 : -1}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          onMouseDown={(e) => { if (e.shiftKey) e.preventDefault() }}
          onClick={(e) => { if (!e.shiftKey) e.stopPropagation() }}
          onDoubleClick={(e) => e.stopPropagation()}
          onFocus={() => {
            skipBlurCommit.current = false
            if (!isEditing) meta.editCell(row.id, column.id)
          }}
          onBlur={(e) => {
            if (!skipBlurCommit.current) meta.commitCell(row.id, column.id, e.currentTarget.value)
          }}
          onChange={(e) => {
            skipBlurCommit.current = true
            meta.commitCell(row.id, column.id, e.currentTarget.value)
          }}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === 'Tab' || e.key === 'Enter' || e.key === 'Escape') skipBlurCommit.current = true
            makeEditKeyHandler(e, row.id, column.id, () => e.currentTarget.value, meta)
          }}
        >
          {(Object.keys(STATUS_LABELS) as TaskStatus[]).map((s) => (
            <option key={s} value={s}>{STATUS_LABELS[s][locale]}</option>
          ))}
        </select>
      </>}
    </span>
  )
}

// ─── Empty row (Excel-style blank row for new-task entry) ─────────────────────

interface EmptyRowProps {
  columnIds: readonly GanttColKey[]
  showWbs: boolean
  rowIndex: number
  isEditing: boolean
  selectedColumnId: string | null
  onDoubleClick: () => void
  onCommit: (name: string) => Promise<void>
  onCancel: () => void
  onCellClick: (columnId: string) => void
}

function EmptyRow({ columnIds, showWbs, rowIndex, isEditing, selectedColumnId, onDoubleClick, onCommit, onCancel, onCellClick }: EmptyRowProps) {
  const t = useT()
  const inputRef = useRef<HTMLInputElement>(null)
  const isEven = rowIndex % 2 === 0

  const handleCommit = useCallback(async () => {
    const value = inputRef.current?.value.trim() ?? ''
    if (!value) { onCancel(); return }
    await onCommit(value)
  }, [onCommit, onCancel])

  if (isEditing) {
    return (
      <TableRow className={isEven ? 'bg-white' : 'bg-slate-50/60'}>
        {/* Row number cell — empty rows have no WBS number */}
        {showWbs && (
          <td className="p-0 border border-dashed border-slate-300 h-9 text-center text-xs text-gray-400 select-none whitespace-nowrap tabular-nums" />
        )}
        <TableCell className="border border-dashed border-slate-300 p-0 h-9 ring-2 ring-inset ring-indigo-500 bg-white" colSpan={1}>
          <input
            ref={inputRef}
            autoFocus
            placeholder={t('タスク名を入力', 'Enter task name')}
            className="w-full h-full px-2 py-1 text-sm outline-none"
            onBlur={handleCommit}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === 'Tab') {
                e.preventDefault()
                void handleCommit()
              } else if (e.key === 'Escape') {
                e.preventDefault()
                onCancel()
              }
            }}
          />
        </TableCell>
        {columnIds.slice(1).map((colId) => (
          <TableCell key={colId} className="border border-dashed border-slate-300 h-9" />
        ))}
      </TableRow>
    )
  }

  return (
    <TableRow
      className={isEven ? 'bg-white' : 'bg-slate-50/60'}
      onDoubleClick={onDoubleClick}
    >
      {/* Row number cell — empty rows have no WBS number */}
      {showWbs && (
        <td className="p-0 border border-dashed border-slate-300 h-9 text-center text-xs text-gray-400 select-none whitespace-nowrap tabular-nums" />
      )}
      {columnIds.map((colId) => {
        const isSelected = selectedColumnId === colId
        return (
          <TableCell
            key={colId}
            className={[
              'border border-dashed border-slate-300 h-9 px-2 py-1 text-sm select-none cursor-default',
              isSelected ? 'ring-2 ring-inset ring-indigo-400 bg-indigo-50' : 'hover:bg-indigo-50',
            ].join(' ')}
            onClick={() => onCellClick(colId)}
          >
            &nbsp;
          </TableCell>
        )
      })}
    </TableRow>
  )
}

// ─── Column definitions ───────────────────────────────────────────────────────

const columnHelper = createColumnHelper<Task>()

// ─── Component ────────────────────────────────────────────────────────────────

export function TaskSheet() {
  const t = useT()
  const locale = useLocale()
  const phases = useTaskStore((s) => s.phases)
  const storeTasks = useTaskStore((s) => s.tasks)
  const upsertTask = useTaskStore((s) => s.upsertTask)
  const removeTask = useTaskStore((s) => s.removeTask)
  const permissions = usePermissions()
  const currentUserId = useProjectStore((s) => s.currentUserId)
  const currentProject = useProjectStore((s) => s.currentProject)
  const vendorCompanies = useProjectStore((s) => s.vendorCompanies)
  const members = useProjectStore((s) => s.members)
  const filteredTasks = useVisibleTasks()
  const numberingTasks = useVisibleTasks(true)
  const sheetColumns = useUiStore((s) => s.sheetColumns)
  const showSheetWbs = useUiStore((s) => s.showSheetWbs)
  const projectBarPreferences = useBarAppearanceStore((s) =>
    currentProject?.id ? s.preferences[currentProject.id] : undefined,
  )
  const customColumns = useMemo(
    () => projectBarPreferences?.customColumns ?? DEFAULT_BAR_PREFERENCES.customColumns ?? [],
    [projectBarPreferences?.customColumns],
  )
  const calendarStyle = useMemo(
    () => projectBarPreferences?.calendarStyle ?? DEFAULT_BAR_PREFERENCES.calendarStyle ?? DEFAULT_CALENDAR_STYLE,
    [projectBarPreferences?.calendarStyle],
  )
  const loadBarAppearance = useBarAppearanceStore((s) => s.load)
  useEffect(() => {
    if (!currentProject?.id) return
    void loadBarAppearance(currentProject.id)
  }, [currentProject?.id, loadBarAppearance])
  // Browser-local filter state per project (intentionally not saved to shared DB)
  const [sheetFilter, setSheetFilter] = useState<SheetFilterState>(EMPTY_SHEET_FILTER_STATE)
  const loadedFilterProjectRef = useRef<string | null>(null)
  useEffect(() => {
    const pid = currentProject?.id ?? ''
    loadedFilterProjectRef.current = pid
    setSheetFilter(pid ? loadSheetFilters(pid) : EMPTY_SHEET_FILTER_STATE)
  }, [currentProject?.id])
  useEffect(() => {
    const pid = currentProject?.id ?? ''
    if (!pid || loadedFilterProjectRef.current !== pid) return
    saveSheetFilters(pid, sheetFilter)
  }, [currentProject?.id, sheetFilter])
  const baseTasks = useMemo(
    () => orderHierarchy(aggregateTaskStatuses(aggregateTaskDates(filteredTasks))),
    [filteredTasks],
  )
  const filterContext = useMemo(
    () =>
      createSheetFilterContext({
        allTasks: storeTasks,
        vendorCompanies,
        members,
        calendarStyle,
        locale,
      }),
    [storeTasks, vendorCompanies, members, calendarStyle, locale],
  )
  const tasks = useMemo(
    () => applySheetFilters(baseTasks, sheetFilter, filterContext, sheetColumns),
    [baseTasks, sheetFilter, filterContext, sheetColumns],
  )
  const filtersActive = useMemo(
    () => hasActiveSheetFilters(sheetFilter, sheetColumns),
    [sheetFilter, sheetColumns],
  )
  const columnFilterOptionsMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof getSheetColumnFilterOptions>>()
    for (const colId of sheetColumns) {
      map.set(colId, getSheetColumnFilterOptions(baseTasks, colId, sheetFilter, filterContext, sheetColumns))
    }
    return map
  }, [baseTasks, sheetColumns, sheetFilter, filterContext])
  const visibleEditableColumns = useMemo(
    () => sheetColumns.filter((col) => isEditableColumn(col)),
    [sheetColumns],
  )
  const [sorting, setSorting] = useProjectViewState<SortingState>('sheet-sorting', [])
  const activeSorting = useMemo(
    () => sorting.filter((item) => sheetColumns.includes(item.id as GanttColKey)),
    [sorting, sheetColumns],
  )
  const [selectedCell, setSelectedCell] = useState<{ rowId: string; columnId: string } | null>(null)
  const [editingCell, setEditingCell] = useState<{ rowId: string; columnId: string } | null>(null)
  const [pendingDurationConfirm, setPendingDurationConfirm] = useState<PendingDurationModeConfirm | null>(null)
  // Range selection: anchor is the fixed corner, head tracks the moving corner (Shift+Click / Shift+Arrow)
  const [selectionAnchor, setSelectionAnchor] = useState<{ rowId: string; columnId: string } | null>(null)
  const [selectionHead, setSelectionHead] = useState<{ rowId: string; columnId: string } | null>(null)
  // Index of the empty row currently in edit mode (null = none)
  const [editingEmptyRowIndex, setEditingEmptyRowIndex] = useState<number | null>(null)
  // Selected empty row (for single-click selection and paste origin)
  const [selectedEmptyRow, setSelectedEmptyRow] = useState<{ rowIndex: number; columnId: string } | null>(null)
  // Extra empty rows added by the "+ 10行追加" button
  const [extraEmptyRows, setExtraEmptyRows] = useProjectViewState('sheet-empty-rows', 0)
  // Tracks the printable character that triggered edit mode (null = F2 / double-click)
  const [initialChar, setInitialChar] = useState<string | null>(null)
  // Ref to the focusable table container so we can receive keyboard events when a cell is selected
  const tableRef = useRef<HTMLDivElement>(null)
  // WBS number column drag-selection flag
  const isWbsDraggingRef = useRef(false)
  // Text always wraps (no toggle)
  const wrapText = true
  // Mirror editingCell in a ref so useUndoRedo's isEditing getter always reads the latest value
  const editingCellRef = useRef(editingCell)
  editingCellRef.current = editingCell

  const columnReorderDisabled = editingCell !== null || editingEmptyRowIndex !== null
  const handleColumnReorder = useCallback((nextColumns: GanttColKey[]) => {
    useUiStore.getState().setSheetColumns(nextColumns)
  }, [])
  const { columnGhost, startColumnDrag, consumeSuppressClick } = useColumnReorder({
    columns: sheetColumns,
    disabled: columnReorderDisabled,
    headerDataAttr: 'data-sheet-header-col',
    headerDatasetKey: 'sheetHeaderCol',
    onReorder: handleColumnReorder,
  })

  useEffect(() => {
    const visibleRowIds = new Set(tasks.map((t) => t.id))
    if (selectedCell && !visibleRowIds.has(selectedCell.rowId)) {
      setSelectedCell(null)
    }
    if (editingCell && !visibleRowIds.has(editingCell.rowId)) {
      setEditingCell(null)
      setInitialChar(null)
    }
    if (
      (selectionAnchor && !visibleRowIds.has(selectionAnchor.rowId)) ||
      (selectionHead && !visibleRowIds.has(selectionHead.rowId))
    ) {
      setSelectionAnchor(null)
      setSelectionHead(null)
    }
  }, [tasks, selectedCell, editingCell, selectionAnchor, selectionHead])

  useEffect(() => {
    if (selectedCell && !sheetColumns.includes(selectedCell.columnId as GanttColKey)) {
      setSelectedCell(null)
    }
    if (selectedEmptyRow && !sheetColumns.includes(selectedEmptyRow.columnId as GanttColKey)) {
      setSelectedEmptyRow(null)
    }
    if (
      (selectionAnchor && !sheetColumns.includes(selectionAnchor.columnId as GanttColKey)) ||
      (selectionHead && !sheetColumns.includes(selectionHead.columnId as GanttColKey))
    ) {
      setSelectionAnchor(null)
      setSelectionHead(null)
    }
  }, [sheetColumns, selectedCell, selectedEmptyRow, selectionAnchor, selectionHead])

  const { pushCommand, undo, redo, canUndo, canRedo } = useUndoRedo(() => editingCellRef.current !== null)

  // Derive the set of "rowId:columnId" keys that form the current rectangular selection range.
  // Returns null when there is no multi-cell range (anchor === head, or either is missing).
  const selectionRange = useMemo((): Set<string> | null => {
    if (!selectionAnchor || !selectionHead) return null
    const anchorRowIdx = tasks.findIndex((t) => t.id === selectionAnchor.rowId)
    const headRowIdx   = tasks.findIndex((t) => t.id === selectionHead.rowId)
    const anchorColIdx = visibleEditableColumns.indexOf(selectionAnchor.columnId as GanttColKey)
    const headColIdx   = visibleEditableColumns.indexOf(selectionHead.columnId as GanttColKey)
    if (anchorRowIdx === -1 || headRowIdx === -1 || anchorColIdx === -1 || headColIdx === -1) return null
    const minRow = Math.min(anchorRowIdx, headRowIdx)
    const maxRow = Math.max(anchorRowIdx, headRowIdx)
    const minCol = Math.min(anchorColIdx, headColIdx)
    const maxCol = Math.max(anchorColIdx, headColIdx)
    // A single-cell range is not meaningful; caller should just use selectedCell
    if (minRow === maxRow && minCol === maxCol) return null
    const keys = new Set<string>()
    for (let r = minRow; r <= maxRow; r++) {
      const task = tasks[r]
      if (!task) continue
      for (let c = minCol; c <= maxCol; c++) {
        const col = visibleEditableColumns[c]
        if (col) keys.add(`${task.id}:${col}`)
      }
    }
    return keys.size > 0 ? keys : null
  }, [selectionAnchor, selectionHead, tasks, visibleEditableColumns])
  // TSV clipboard for cell-level Cmd+C/X/V (mirrors GanttLeftPanel behaviour)
  const tsvClipboardRef = useRef<string>('')
  // Ref so that navigateCell (inside useCallback) can read the latest emptyRowCount without re-creating
  const emptyRowCountRef = useRef(0)
  // Context menu state (right-click on task row)
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; rowId: string } | null>(null)

  const phaseMap = useMemo(() => new Map(storeTasks.map((p) => [p.id, p.name])), [storeTasks])

  const canEditTask = useCallback(
    (task: Task): boolean => {
      return canEditAssignedTask(permissions.role, currentUserId, task, storeTasks)
    },
    [permissions, currentUserId, storeTasks],
  )

  const selectCell = useCallback(
    (rowId: string, columnId: string) => {
      if (!isEditableColumn(columnId)) return
      if (rowId.startsWith('__empty__')) {
        // Delegate to the empty-row selection path
        const emptyIndex = parseInt(rowId.slice('__empty__'.length), 10)
        if (isNaN(emptyIndex)) return
        setSelectedEmptyRow({ rowIndex: emptyIndex, columnId })
        setSelectedCell(null)
        setEditingCell(null)
        setInitialChar(null)
        tableRef.current?.focus()
        return
      }
      const task = tasks.find((t) => t.id === rowId)
      if (!task) return
      setSelectedCell({ rowId, columnId })
      setSelectedEmptyRow(null)
      setEditingCell(null)
      setInitialChar(null)
      setSelectionAnchor(null)
      setSelectionHead(null)
      // Keep focus on the container so keyboard events keep working
      tableRef.current?.focus()
    },
    [tasks],
  )

  // Select a cell in an empty row (single click; canEdit must be true at call site)
  const selectEmptyCell = useCallback((rowIndex: number, columnId: string) => {
    setSelectedEmptyRow({ rowIndex, columnId })
    setSelectedCell(null)
    setEditingCell(null)
    setInitialChar(null)
    tableRef.current?.focus()
  }, [])

  // Enter edit mode on a cell (double-click, F2, or printable keypress)
  const editCell = useCallback(
    (rowId: string, columnId: string, char?: string) => {
      const task = tasks.find((t) => t.id === rowId)
      if (!task || !canEditTask(task) || !isEditableColumn(columnId)) return
      if (PHASE_READ_ONLY_COLUMNS.has(columnId) && storeTasks.some(t => t.parent_task_id === rowId)) return
      setSelectedCell({ rowId, columnId })
      setEditingCell({ rowId, columnId })
      setInitialChar(char ?? null)
    },
    [tasks, storeTasks, canEditTask],
  )

  // Cancel edit: return to selected state
  const cancelCell = useCallback(() => {
    setEditingCell(null)
    setInitialChar(null)
    tableRef.current?.focus()
  }, [])

  // Navigate selection/editing to adjacent cell.
  // openEditOnArrive=true immediately enters edit mode on the destination cell (Tab/Enter in edit).
  const navigateCell = useCallback(
    (rowId: string, columnId: string, direction: 'next' | 'prev' | 'up' | 'down', openEditOnArrive = false) => {
      const colIndex = visibleEditableColumns.indexOf(columnId as GanttColKey)
      const rowIndex = tasks.findIndex((t) => t.id === rowId)
      if (rowIndex === -1 || colIndex === -1) return

      let nextColIndex = colIndex
      let nextRowIndex = rowIndex

      switch (direction) {
        case 'next':
          nextColIndex = colIndex + 1
          if (nextColIndex >= visibleEditableColumns.length) {
            nextColIndex = 0
            nextRowIndex = rowIndex + 1
          }
          break
        case 'prev':
          nextColIndex = colIndex - 1
          if (nextColIndex < 0) {
            nextColIndex = visibleEditableColumns.length - 1
            nextRowIndex = rowIndex - 1
          }
          break
        case 'down':
          nextRowIndex = rowIndex + 1
          break
        case 'up':
          nextRowIndex = rowIndex - 1
          break
      }

      if (nextRowIndex < 0) {
        setEditingCell(null)
        setInitialChar(null)
        setSelectedCell(null)
        return
      }

      // When navigating past the last task row, move into the empty rows area
      if (nextRowIndex >= tasks.length && emptyRowCountRef.current > 0) {
        setEditingCell(null)
        setInitialChar(null)
        setSelectedCell(null)
        // Use column as-is when moving down into empty rows
        const emptyColId = visibleEditableColumns[nextColIndex] ?? columnId
        setSelectedEmptyRow({ rowIndex: 0, columnId: emptyColId })
        tableRef.current?.focus()
        return
      }

      if (nextRowIndex >= tasks.length) {
        setEditingCell(null)
        setInitialChar(null)
        setSelectedCell(null)
        return
      }

      const nextTask = tasks[nextRowIndex]
      const nextColumn = visibleEditableColumns[nextColIndex]

      setSelectedCell({ rowId: nextTask.id, columnId: nextColumn })
      setSelectedEmptyRow(null)
      setInitialChar(null)
      setSelectionAnchor(null)
      setSelectionHead(null)

      if (openEditOnArrive) {
        // Enter edit mode on the destination cell (matches GanttLeftPanel Tab/Enter behaviour)
        setEditingCell({ rowId: nextTask.id, columnId: nextColumn })
      } else {
        setEditingCell(null)
        tableRef.current?.focus()
      }
    },
    // emptyRowCountRef is a ref so it doesn't cause stale closure issues
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tasks, visibleEditableColumns],
  )

  const commitCell = useCallback(
    async (rowId: string, columnId: string, rawInput: string) => {
      setEditingCell(null)
      setInitialChar(null)

      const task = tasks.find((t) => t.id === rowId)
      if (!task) return

      type EditablePayload = {
        id: string
        version: number
        is_side_task?: boolean
        name?: string
        status?: TaskStatus
        start_date?: string | null
        end_date?: string | null
        duration_mode?: DurationMode
        delay_days?: number | null
        progress?: number
        custom_fields?: Record<string, string>
      }

      if (PHASE_READ_ONLY_COLUMNS.has(columnId) && storeTasks.some(t => t.parent_task_id === rowId)) return
      const persistPatch = async (
        patchToApply: EditablePayload,
        undoField: string,
        undoBefore: string | number | null,
        undoAfter: string | number | null,
      ) => {
        pushCommand({ taskId: rowId, field: undoField, before: undoBefore, after: undoAfter })
        upsertTask({ ...task, ...patchToApply })
        try {
          const res = await taskRequest('/api/tasks', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(patchToApply),
          })
          if (!res.ok) {
            upsertTask(task)
            return
          }
          const json = await res.json() as { data: Task }
          upsertTask(json.data)
        } catch {
          upsertTask(task)
        }
      }

      const patch: EditablePayload = { id: task.id, version: task.version }
      // Capture before value for undo
      let beforeValue: string | number | null = null
      let afterValue: string | number | null = null

      switch (columnId) {
        case 'name':
          if (!rawInput.trim() || rawInput.trim() === task.name) return
          beforeValue = task.name
          afterValue = rawInput.trim()
          try { Object.assign(patch, sideTaskInput({ name: rawInput.trim() })) }
          catch (error) { window.alert(error instanceof Error ? error.message : '入力内容を確認してください。'); return }
          break
        case 'status': {
          const parsed = parseTaskStatus(rawInput)
          if (!parsed || parsed === task.status) return
          beforeValue = task.status
          afterValue = parsed
          patch.status = parsed
          break
        }
        case 'start_date': {
          const nextStart = rawInput || null
          if (nextStart === task.start_date) return
          if (nextStart && task.end_date && nextStart > task.end_date) return
          if (resolvedDurationMode(task) === 'working' && nextStart && task.end_date) {
            const origW = Math.max(1, computeWorkingDuration(task.start_date, task.end_date, calendarStyle) ?? 1)
            const nextCalendarDays = computeCalendarDuration(nextStart, task.end_date) ?? 1
            const nextWorkingDays = Math.max(1, computeWorkingDuration(nextStart, task.end_date, calendarStyle) ?? 1)
            const snappedStart = nextWorkingDayOnOrAfter(nextStart, calendarStyle)
            const adjustedEnd = endDateForWorkingDuration(snappedStart, origW, calendarStyle)
            setPendingDurationConfirm({
              taskName: task.name,
              originalWorkingDays: origW,
              nextStart,
              nextEnd: task.end_date,
              nextCalendarDays,
              nextWorkingDays,
              ...(adjustedEnd !== task.end_date ? { adjustedWorkingEnd: adjustedEnd } : {}),
              onChooseCalendar: () => {
                setPendingDurationConfirm(null)
                void persistPatch({ id: task.id, version: task.version, start_date: nextStart, duration_mode: 'calendar' }, 'start_date', task.start_date, nextStart)
              },
              onChooseWorkingNew: () => {
                setPendingDurationConfirm(null)
                void persistPatch({ id: task.id, version: task.version, start_date: nextStart, duration_mode: 'working' }, 'start_date', task.start_date, nextStart)
              },
              ...(adjustedEnd !== task.end_date ? {
                onChooseWorkingKeepEnd: () => {
                  setPendingDurationConfirm(null)
                  void persistPatch({ id: task.id, version: task.version, start_date: snappedStart, end_date: adjustedEnd, duration_mode: 'working' }, 'start_date', task.start_date, snappedStart)
                },
              } : {}),
              onCancel: () => setPendingDurationConfirm(null),
            })
            return
          }
          beforeValue = task.start_date
          afterValue = nextStart
          patch.start_date = nextStart
          break
        }
        case 'end_date': {
          const nextEnd = rawInput || null
          if (nextEnd === task.end_date) return
          if (nextEnd && task.start_date && nextEnd < task.start_date) return
          if (resolvedDurationMode(task) === 'working' && task.start_date && nextEnd) {
            const origW = Math.max(1, computeWorkingDuration(task.start_date, task.end_date, calendarStyle) ?? 1)
            const nextCalendarDays = computeCalendarDuration(task.start_date, nextEnd) ?? 1
            const nextWorkingDays = Math.max(1, computeWorkingDuration(task.start_date, nextEnd, calendarStyle) ?? 1)
            setPendingDurationConfirm({
              taskName: task.name,
              originalWorkingDays: origW,
              nextStart: task.start_date,
              nextEnd,
              nextCalendarDays,
              nextWorkingDays,
              onChooseCalendar: () => {
                setPendingDurationConfirm(null)
                void persistPatch({ id: task.id, version: task.version, end_date: nextEnd, duration_mode: 'calendar' }, 'end_date', task.end_date, nextEnd)
              },
              onChooseWorkingNew: () => {
                setPendingDurationConfirm(null)
                void persistPatch({ id: task.id, version: task.version, end_date: nextEnd, duration_mode: 'working' }, 'end_date', task.end_date, nextEnd)
              },
              onCancel: () => setPendingDurationConfirm(null),
            })
            return
          }
          beforeValue = task.end_date
          afterValue = nextEnd
          patch.end_date = nextEnd
          break
        }
        case 'duration': {
          const parsed = parseDurationExpression(rawInput)
          if (parsed === null) return
          const resolved = resolveDurationEditDates({
            kind: parsed.mode === 'working' ? 'w' : 'c',
            days: parsed.days,
            currentStart: task.start_date,
            currentEnd: task.end_date,
            defaultAnchorDate: tokyoTodayIso(),
            calendarStyle,
          })
          if (
            resolved.start_date === task.start_date
            && resolved.end_date === task.end_date
            && parsed.mode === resolvedDurationMode(task)
          ) return
          beforeValue = rawValue(task, columnId, calendarStyle)
          afterValue = parsed.mode === 'working' ? `${parsed.days}wd` : String(parsed.days)
          patch.start_date = resolved.start_date
          patch.end_date = resolved.end_date
          patch.duration_mode = parsed.mode
          break
        }
        case 'delay_days': {
          const days = parseDelayDays(rawInput)
          if (days === undefined) return
          beforeValue = task.delay_days ?? null
          afterValue = days
          patch.delay_days = days
          break
        }
        case 'progress': {
          const n = Math.min(100, Math.max(0, parseInt(rawInput, 10)))
          if (isNaN(n)) return
          beforeValue = task.progress
          afterValue = n
          patch.progress = n
          break
        }
        default:
          if (isCustomColKey(columnId)) {
            const normalized = rawInput.slice(0, MAX_CUSTOM_FIELD_VALUE_LENGTH)
            const current = rawValue(task, columnId, calendarStyle)
            if (normalized === current) return
            beforeValue = current
            afterValue = normalized
            patch.custom_fields = updateTaskCustomField(task.custom_fields, columnId, normalized)
            break
          }
          return
      }

      await persistPatch(patch, columnId, beforeValue, afterValue)
    },
    [tasks, storeTasks, upsertTask, pushCommand, calendarStyle],
  )

  // Clear a single cell value and persist via API (Delete/Backspace key)
  const clearCell = useCallback(
    async (rowId: string, columnId: string) => {
      if (columnId === 'name') return // name is required; cannot be cleared
      const task = useTaskStore.getState().tasks.find((t) => t.id === rowId) ?? tasks.find((t) => t.id === rowId)
      if (!task || !canEditTask(task)) return
      if (PHASE_READ_ONLY_COLUMNS.has(columnId) && storeTasks.some(child => child.parent_task_id === rowId)) return

      type ClearPayload = {
        id: string
        version: number
        status?: TaskStatus
        start_date?: null
        end_date?: null
        duration_mode?: DurationMode
        delay_days?: number | null
        progress?: number
        custom_fields?: Record<string, string>
      }

      const patch: ClearPayload = { id: task.id, version: task.version }
      let beforeValue: string | number | null = null
      let afterValue: string | number | null = null

      switch (columnId) {
        case 'status':
          beforeValue = task.status
          afterValue = 'not_started'
          patch.status = 'not_started'
          break
        case 'start_date':
          beforeValue = task.start_date
          afterValue = null
          patch.start_date = null
          break
        case 'end_date':
          beforeValue = task.end_date
          afterValue = null
          patch.end_date = null
          break
        case 'duration':
          if (task.start_date === null && task.end_date === null && resolvedDurationMode(task) !== 'working') return
          beforeValue = rawValue(task, columnId, calendarStyle)
          afterValue = ''
          patch.start_date = null
          patch.end_date = null
          patch.duration_mode = 'calendar'
          break
        case 'delay_days':
          beforeValue = task.delay_days ?? null
          afterValue = null
          patch.delay_days = null
          break
        case 'progress':
          beforeValue = task.progress
          afterValue = 0
          patch.progress = 0
          break
        default:
          if (isCustomColKey(columnId)) {
            const current = rawValue(task, columnId, calendarStyle)
            if (current === '') return
            beforeValue = current
            afterValue = ''
            patch.custom_fields = updateTaskCustomField(task.custom_fields, columnId, '')
            break
          }
          return
      }

      pushCommand({ taskId: rowId, field: columnId, before: beforeValue, after: afterValue })
      upsertTask({ ...task, ...patch })

      try {
        const res = await taskRequest('/api/tasks', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
        })
        if (res.ok) {
          const json = await res.json() as { data: Task }
          upsertTask(json.data)
        } else {
          upsertTask(task)
        }
      } catch {
        upsertTask(task)
      }
    },
    [tasks, storeTasks, canEditTask, upsertTask, pushCommand, calendarStyle],
  )

  // Delete a task by ID without confirmation
  const deleteTaskById = useCallback(
    async (rowId: string) => {
      const task = tasks.find((t) => t.id === rowId)
      if (!task || !canEditTask(task)) return

      const before = useTaskStore.getState().tasks

      // Record deletion for undo before removing from store
      pushCommand({ type: 'delete_task', task })

      // Optimistic removal
      removeTask(rowId)
      const removed = before.filter(task => !useTaskStore.getState().tasks.some(row => row.id === task.id))
      if (selectedCell?.rowId === rowId) setSelectedCell(null)

      try {
        const res = await taskRequest(`/api/tasks?id=${encodeURIComponent(rowId)}`, { method: 'DELETE' })
        if (!res.ok) {
          // Restore the entire removed subtree if the delete is rejected.
          useTaskStore.getState().upsertTasks(removed)
        }
      } catch {
        useTaskStore.getState().upsertTasks(removed)
      }
    },
    [tasks, canEditTask, removeTask, selectedCell, pushCommand],
  )

  const addChildTask = async (parentId: string) => {
    const state = useProjectStore.getState()
    const currentTasks = useTaskStore.getState().tasks
    const parent = currentTasks.find(task => task.id === parentId)
    if (!parent || !state.currentUserRole || !canCreateAssignedTask(state.currentUserRole, state.currentUserId, parent, currentTasks)) return
    if (!await confirmParentDates(currentTasks, [parentId])) return
    try {
      await createRows([{
        project_id: parent.project_id, parent_task_id: parent.id, phase_id: parent.phase_id,
        name: t('新しいサブタスク', 'New subtask'), display_order: currentTasks.length,
      }], task => {
        setSelectedEmptyRow(null)
        setSelectedCell({ rowId: task.id, columnId: 'name' })
        setEditingCell({ rowId: task.id, columnId: 'name' })
        setInitialChar(null)
      })
    } catch (error) { window.alert(error instanceof Error ? error.message : t('追加に失敗しました。', 'Failed to add.')) }
  }

  const createRows = useCallback(async (
    rows: Parameters<typeof pasteTasksOptimistically>[0],
    onCreate?: (task: Task) => void,
  ) => pasteTasksOptimistically(rows, {
    apply: tasks => {
      useTaskStore.getState().upsertTasks(tasks)
      if (onCreate) { onCreate(tasks[0]); onCreate = undefined }
    },
    save: async tasks => {
      const res = await taskRequest('/api/tasks', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tasks }),
      })
      const json = await res.json() as { data?: Task[]; error?: string }
      if (!res.ok || !json.data) throw new Error(json.error ?? t('タスクを追加できませんでした。', 'Failed to add task.'))
      return json.data
    },
    rollback: ids => {
      useTaskStore.setState(state => ({ tasks: state.tasks.filter(task => !ids.includes(task.id)) }))
    },
  }), [t])

  const handleNewTask = useCallback(async (name: string) => {
    if (!currentProject) return
    try {
      const rows = await createRows([{
        project_id: currentProject.id, phase_id: phases[0]?.id ?? null,
        ...sideTaskInput({ name }), display_order: useTaskStore.getState().tasks.length,
      }])
      return rows[0]
    } catch (error) { window.alert(error instanceof Error ? error.message : t('追加に失敗しました。', 'Failed to add.')) }
  }, [currentProject, phases, createRows, t])

  const handlePasteIntoEmpty = useCallback(async (text: string, emptyRowIndex: number) => {
    if (!currentProject || !permissions.canEdit) return
    const rows: Parameters<typeof pasteTasksOptimistically>[0] = []
    for (const line of text.split('\n').slice(0, emptyRowCountRef.current - emptyRowIndex)) {
      const cells = line.split('\t')
      const nameIdx = visibleEditableColumns.indexOf('name')
      const name = nameIdx !== -1 ? cells[nameIdx]?.trim() : ''
      if (!name) continue
      const valid: TaskStatus[] = ['not_started', 'in_progress', 'completed', 'blocked']
      const row: Parameters<typeof pasteTasksOptimistically>[0][number] = {
        project_id: currentProject.id,
        phase_id: phases[0]?.id ?? null,
        name,
        display_order: useTaskStore.getState().tasks.length + rows.length,
      }
      visibleEditableColumns.forEach((col, idx) => {
        const val = cells[idx]
        if (val === undefined || col === 'name') return
        if (col === 'status' && valid.includes(val as TaskStatus)) row.status = val as TaskStatus
        else if (col === 'start_date') row.start_date = val || null
        else if (col === 'end_date') row.end_date = val || null
        else if (col === 'duration') {
          const parsed = parseDurationExpression(val)
          if (parsed !== null) {
            const resolved = resolveDurationEditDates({
              kind: parsed.mode === 'working' ? 'w' : 'c',
              days: parsed.days,
              currentStart: row.start_date,
              currentEnd: row.end_date,
              defaultAnchorDate: tokyoTodayIso(),
              calendarStyle,
            })
            row.start_date = resolved.start_date
            row.end_date = resolved.end_date
            row.duration_mode = parsed.mode
          }
        }
        else if (col === 'delay_days') row.delay_days = parseDelayDays(val) ?? null
        else if (col === 'progress' && !isNaN(parseInt(val, 10))) {
          row.progress = Math.min(100, Math.max(0, parseInt(val, 10)))
        } else if (isCustomColKey(col)) {
          row.custom_fields = updateTaskCustomField(row.custom_fields, col, val)
        }
      })
      rows.push(row)
    }
    if (!rows.length) return
    try { await createRows(rows) }
    catch (error) { window.alert(error instanceof Error ? error.message : t('貼り付けに失敗しました。', 'Failed to paste.')) }
  }, [currentProject, permissions.canEdit, phases, createRows, visibleEditableColumns, calendarStyle, t])

  // Write text to clipboard with execCommand fallback for non-secure contexts
  const writeClipboard = useCallback(async (text: string) => {
    tsvClipboardRef.current = text
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      const ta = document.createElement('textarea')
      ta.value = text
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      document.execCommand('copy')
      document.body.removeChild(ta)
    }
  }, [])

  // Reset WBS drag flag on mouseup anywhere in the document
  useEffect(() => {
    const onMouseUp = () => { isWbsDraggingRef.current = false }
    document.addEventListener('mouseup', onMouseUp)
    return () => document.removeEventListener('mouseup', onMouseUp)
  }, [])

  // Handle keyboard events on the table container when a cell is selected but not editing.
  // This implements Excel-style: arrow keys move, F2 enters edit mode, printable keys replace content.
  const handleTableKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (editingCell) return

      // Ctrl+Home / Ctrl+End: jump to data boundary regardless of current selection state
      {
        const isMod = e.ctrlKey || e.metaKey
        if (isMod && e.key === 'Home') {
          e.preventDefault()
          if (tasks.length > 0) {
            const firstTask = tasks[0]
            const firstCol = visibleEditableColumns[0]
            setSelectedCell({ rowId: firstTask.id, columnId: firstCol })
            setSelectedEmptyRow(null)
            setSelectionAnchor(null)
            setSelectionHead(null)
          }
          return
        }
        if (isMod && e.key === 'End') {
          e.preventDefault()
          if (tasks.length > 0) {
            const lastTask = tasks[tasks.length - 1]
            const lastCol = visibleEditableColumns[visibleEditableColumns.length - 1]
            setSelectedCell({ rowId: lastTask.id, columnId: lastCol })
            setSelectedEmptyRow(null)
            setSelectionAnchor(null)
            setSelectionHead(null)
          }
          return
        }
      }

      // ─── Empty-row keyboard handling ─────────────────────────────────────────
      if (!selectedCell && selectedEmptyRow) {
        const { rowIndex, columnId } = selectedEmptyRow
        const colIndex = visibleEditableColumns.indexOf(columnId as GanttColKey)
        const isMod = e.ctrlKey || e.metaKey

        if (e.key === 'ArrowUp') {
          e.preventDefault()
          if (rowIndex > 0) {
            setSelectedEmptyRow({ rowIndex: rowIndex - 1, columnId })
          } else if (tasks.length > 0) {
            // Move back into the last task row
            const lastTask = tasks[tasks.length - 1]
            setSelectedEmptyRow(null)
            setSelectedCell({ rowId: lastTask.id, columnId })
          }
          return
        }
        if (e.key === 'ArrowDown') {
          e.preventDefault()
          if (rowIndex < emptyRowCountRef.current - 1) {
            setSelectedEmptyRow({ rowIndex: rowIndex + 1, columnId })
          }
          return
        }
        if (e.key === 'ArrowRight') {
          e.preventDefault()
          if (colIndex !== -1 && colIndex < visibleEditableColumns.length - 1) {
            setSelectedEmptyRow({ rowIndex, columnId: visibleEditableColumns[colIndex + 1] })
          }
          return
        }
        if (e.key === 'ArrowLeft') {
          e.preventDefault()
          if (colIndex > 0) {
            setSelectedEmptyRow({ rowIndex, columnId: visibleEditableColumns[colIndex - 1] })
          }
          return
        }
        // Double-click action via Enter/F2: open edit mode for the empty row
        if (e.key === 'Enter' || e.key === 'F2') {
          e.preventDefault()
          setEditingEmptyRowIndex(rowIndex)
          return
        }
        if (e.key === 'Escape') {
          e.preventDefault()
          setSelectedEmptyRow(null)
          return
        }
        // Cmd+V: paste TSV into empty rows — create new tasks for each line
        if (isMod && e.key === 'v') {
          e.preventDefault()
          navigator.clipboard.readText().then((t) => void handlePasteIntoEmpty(t, rowIndex)).catch(() => {
            void handlePasteIntoEmpty(tsvClipboardRef.current, rowIndex)
          })
          return
        }
        // Printable key while an empty row is selected → open the empty row editor
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault()
          setEditingEmptyRowIndex(rowIndex)
          return
        }
        return
      }

      // When a whole-row range is selected (WBS click) but no individual cell is focused,
      // handle Cmd+C/X/Delete for the range and Escape to clear selection.
      if (!selectedCell && selectionRange && selectionAnchor && selectionHead) {
        const isMod2 = e.ctrlKey || e.metaKey

        if (isMod2 && (e.key === 'Delete' || e.key === 'Backspace')) {
          e.preventDefault()
          if (permissions.canEdit) {
            // Delete all rows covered by the range
            const rowIdsToDelete = new Set<string>()
            selectionRange.forEach((key) => {
              const colonIdx = key.indexOf(':')
              if (colonIdx !== -1) rowIdsToDelete.add(key.slice(0, colonIdx))
            })
            for (const id of rowIdsToDelete) void deleteTaskById(id)
            setSelectionAnchor(null)
            setSelectionHead(null)
          }
          return
        }

        if (e.key === 'Delete' || e.key === 'Backspace') {
          e.preventDefault()
          selectionRange.forEach((key) => {
            const [cellRowId, cellColId] = key.split(':')
            if (cellRowId && cellColId) void clearCell(cellRowId, cellColId)
          })
          return
        }

        if (isMod2 && e.key === 'c') {
          e.preventDefault()
          const anchorRowIdx = tasks.findIndex((t) => t.id === selectionAnchor.rowId)
          const headRowIdx   = tasks.findIndex((t) => t.id === selectionHead.rowId)
          const anchorColIdx = visibleEditableColumns.indexOf(selectionAnchor.columnId as GanttColKey)
          const headColIdx   = visibleEditableColumns.indexOf(selectionHead.columnId as GanttColKey)
          const minRow = Math.min(anchorRowIdx, headRowIdx)
          const maxRow = Math.max(anchorRowIdx, headRowIdx)
          const minCol = Math.min(anchorColIdx, headColIdx)
          const maxCol = Math.max(anchorColIdx, headColIdx)
          const lines: string[] = []
          for (let r = minRow; r <= maxRow; r++) {
            const task = tasks[r]
            if (!task) continue
            const cells: string[] = []
            for (let c = minCol; c <= maxCol; c++) {
              const col = visibleEditableColumns[c]
              if (col) cells.push(rawValue(task, col, calendarStyle))
            }
            lines.push(cells.join('\t'))
          }
          void writeClipboard(lines.join('\n'))
          return
        }

        if (isMod2 && e.key === 'x') {
          e.preventDefault()
          const anchorRowIdx = tasks.findIndex((t) => t.id === selectionAnchor.rowId)
          const headRowIdx   = tasks.findIndex((t) => t.id === selectionHead.rowId)
          const anchorColIdx = visibleEditableColumns.indexOf(selectionAnchor.columnId as GanttColKey)
          const headColIdx   = visibleEditableColumns.indexOf(selectionHead.columnId as GanttColKey)
          const minRow = Math.min(anchorRowIdx, headRowIdx)
          const maxRow = Math.max(anchorRowIdx, headRowIdx)
          const minCol = Math.min(anchorColIdx, headColIdx)
          const maxCol = Math.max(anchorColIdx, headColIdx)
          const lines: string[] = []
          for (let r = minRow; r <= maxRow; r++) {
            const task = tasks[r]
            if (!task) continue
            const cells: string[] = []
            for (let c = minCol; c <= maxCol; c++) {
              const col = visibleEditableColumns[c]
              if (col) cells.push(rawValue(task, col, calendarStyle))
            }
            lines.push(cells.join('\t'))
          }
          void writeClipboard(lines.join('\n'))
          selectionRange.forEach((key) => {
            const [cellRowId, cellColId] = key.split(':')
            if (cellRowId && cellColId && cellColId !== 'name') {
              const task = tasks.find((t) => t.id === cellRowId)
              if (task && canEditTask(task)) void clearCell(cellRowId, cellColId)
            }
          })
          return
        }

        if (e.key === 'Escape') {
          e.preventDefault()
          setSelectionAnchor(null)
          setSelectionHead(null)
          return
        }

        return
      }

      if (!selectedCell) return

      const { rowId, columnId } = selectedCell
      const isMod = e.ctrlKey || e.metaKey

      // Cmd+Delete: delete the task row (with confirmation)
      if (isMod && (e.key === 'Delete' || e.key === 'Backspace')) {
        e.preventDefault()
        if (permissions.canEdit) void deleteTaskById(rowId)
        return
      }

      // Delete / Backspace (no modifier): clear selected cell(s)
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        if (selectionRange && selectionRange.size > 0) {
          // Clear all cells in the range (skipping name; clearCell handles that guard too)
          selectionRange.forEach((key) => {
            const [cellRowId, cellColId] = key.split(':')
            if (cellRowId && cellColId) void clearCell(cellRowId, cellColId)
          })
        } else {
          void clearCell(rowId, columnId)
        }
        return
      }

      // Cmd+C: copy selected cell(s) as TSV (range-aware)
      if (isMod && e.key === 'c') {
        e.preventDefault()
        if (selectionRange && selectionAnchor && selectionHead) {
          // Copy the rectangular range as TSV
          const anchorRowIdx = tasks.findIndex((t) => t.id === selectionAnchor.rowId)
          const headRowIdx   = tasks.findIndex((t) => t.id === selectionHead.rowId)
          const anchorColIdx = visibleEditableColumns.indexOf(selectionAnchor.columnId as GanttColKey)
          const headColIdx   = visibleEditableColumns.indexOf(selectionHead.columnId as GanttColKey)
          const minRow = Math.min(anchorRowIdx, headRowIdx)
          const maxRow = Math.max(anchorRowIdx, headRowIdx)
          const minCol = Math.min(anchorColIdx, headColIdx)
          const maxCol = Math.max(anchorColIdx, headColIdx)
          const lines: string[] = []
          for (let r = minRow; r <= maxRow; r++) {
            const task = tasks[r]
            if (!task) continue
            const cells: string[] = []
            for (let c = minCol; c <= maxCol; c++) {
              const col = visibleEditableColumns[c]
              if (col) cells.push(rawValue(task, col, calendarStyle))
            }
            lines.push(cells.join('\t'))
          }
          void writeClipboard(lines.join('\n'))
        } else {
          const task = tasks.find((t) => t.id === rowId)
          if (task) void writeClipboard(rawValue(task, columnId, calendarStyle))
        }
        return
      }

      // Cmd+X: copy and clear selected cell(s) (range-aware)
      if (isMod && e.key === 'x') {
        e.preventDefault()
        if (selectionRange && selectionAnchor && selectionHead) {
          // Copy range as TSV, then clear non-name cells
          const anchorRowIdx = tasks.findIndex((t) => t.id === selectionAnchor.rowId)
          const headRowIdx   = tasks.findIndex((t) => t.id === selectionHead.rowId)
          const anchorColIdx = visibleEditableColumns.indexOf(selectionAnchor.columnId as GanttColKey)
          const headColIdx   = visibleEditableColumns.indexOf(selectionHead.columnId as GanttColKey)
          const minRow = Math.min(anchorRowIdx, headRowIdx)
          const maxRow = Math.max(anchorRowIdx, headRowIdx)
          const minCol = Math.min(anchorColIdx, headColIdx)
          const maxCol = Math.max(anchorColIdx, headColIdx)
          const lines: string[] = []
          for (let r = minRow; r <= maxRow; r++) {
            const task = tasks[r]
            if (!task) continue
            const cells: string[] = []
            for (let c = minCol; c <= maxCol; c++) {
              const col = visibleEditableColumns[c]
              if (col) cells.push(rawValue(task, col, calendarStyle))
            }
            lines.push(cells.join('\t'))
          }
          void writeClipboard(lines.join('\n'))
          // Clear non-name cells in the range
          selectionRange.forEach((key) => {
            const [cellRowId, cellColId] = key.split(':')
            if (cellRowId && cellColId && cellColId !== 'name') {
              const task = tasks.find((t) => t.id === cellRowId)
              if (task && canEditTask(task)) void clearCell(cellRowId, cellColId)
            }
          })
        } else {
          const task = tasks.find((t) => t.id === rowId)
          if (task && canEditTask(task)) {
            void writeClipboard(rawValue(task, columnId, calendarStyle))
            void clearCell(rowId, columnId)
          }
        }
        return
      }

      // Cmd+V: paste TSV into selected cell
      if (isMod && e.key === 'v') {
        e.preventDefault()
        const task = tasks.find((t) => t.id === rowId)
        if (!task || !canEditTask(task)) return
        const doPaste = (text: string) => {
          // Single-cell paste: take top-left cell of TSV
          const value = text.split('\n')[0]?.split('\t')[0] ?? ''
          // name column: skip empty values (RBAC check + empty guard)
          if (columnId === 'name' && !value.trim()) return
          void commitCell(rowId, columnId, value)
        }
        navigator.clipboard.readText().then(doPaste).catch(() => {
          // Fall back to in-memory clipboard if browser API is unavailable
          doPaste(tsvClipboardRef.current)
        })
        return
      }

      // Arrow key navigation (Shift+Arrow extends the selection range)
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        const dir = e.key === 'ArrowRight' ? 'next'
          : e.key === 'ArrowLeft' ? 'prev'
          : e.key === 'ArrowDown' ? 'down'
          : 'up'
        if (e.shiftKey) {
          // Extend range: anchor stays fixed, head advances in arrow direction
          const currentHead = selectionHead ?? { rowId, columnId }
          const headColIdx = visibleEditableColumns.indexOf(currentHead.columnId as GanttColKey)
          const headRowIdx = tasks.findIndex((t) => t.id === currentHead.rowId)
          if (headRowIdx === -1 || headColIdx === -1) return
          let nextHeadRowIdx = headRowIdx
          let nextHeadColIdx = headColIdx
          if (dir === 'next')  nextHeadColIdx = Math.min(headColIdx + 1, visibleEditableColumns.length - 1)
          if (dir === 'prev')  nextHeadColIdx = Math.max(headColIdx - 1, 0)
          if (dir === 'down')  nextHeadRowIdx = Math.min(headRowIdx + 1, tasks.length - 1)
          if (dir === 'up')    nextHeadRowIdx = Math.max(headRowIdx - 1, 0)
          const nextHeadTask = tasks[nextHeadRowIdx]
          const nextHeadCol = visibleEditableColumns[nextHeadColIdx]
          if (!nextHeadTask || !nextHeadCol) return
          if (!selectionAnchor) setSelectionAnchor({ rowId, columnId })
          setSelectionHead({ rowId: nextHeadTask.id, columnId: nextHeadCol })
        } else {
          // Normal arrow: clear range and move selectedCell
          setSelectionAnchor(null)
          setSelectionHead(null)
          navigateCell(rowId, columnId, dir)
        }
        return
      }

      // Tab: move selection
      if (e.key === 'Tab') {
        e.preventDefault()
        navigateCell(rowId, columnId, e.shiftKey ? 'prev' : 'next')
        return
      }

      // Enter / F2: enter edit mode preserving content (Excel / GanttLeftPanel behaviour)
      if (e.key === 'Enter' || e.key === 'F2') {
        e.preventDefault()
        editCell(rowId, columnId)
        return
      }

      // Escape: deselect and clear range
      if (e.key === 'Escape') {
        e.preventDefault()
        setSelectedCell(null)
        setSelectionAnchor(null)
        setSelectionHead(null)
        return
      }

      // Printable character: start editing.
      // IME入力中（e.isComposing または e.key === 'Process'）の場合はセル内容をクリアせず
      // フォーカスのみ当てて IME が正常に動作するようにする
      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.nativeEvent.isComposing || e.key === 'Process') {
          // IME composition: open edit preserving existing content so IME can compose normally
          editCell(rowId, columnId)
        } else {
          e.preventDefault()
          editCell(rowId, columnId, e.key)
        }
      }
    },
    [selectedCell, selectedEmptyRow, editingCell, selectionRange, selectionAnchor, selectionHead, navigateCell, editCell, tasks, visibleEditableColumns, canEditTask, commitCell, writeClipboard, handlePasteIntoEmpty, clearCell, deleteTaskById, permissions.canEdit, calendarStyle],
  )

  const columns = useMemo(() => {
    const allColumns = [
      columnHelper.accessor('name', {
        id: 'name',
        header: t('タスク名', 'Task Name'),
        cell: (info) => (
          <span className="block" style={{ paddingLeft: (tasks.find(t => t.id === info.row.id)?.depth ?? 0) * 16 }}>
            {tasks.some(t => t.parent_task_id === info.row.id) && <span className="text-xs text-indigo-600 font-semibold">{t('フェーズ', 'Phase')}</span>}
            <EditableTextCell info={info} />
          </span>
        ),
      }),
      columnHelper.accessor('phase_id', {
        id: 'phase_id',
        header: t('フェーズ', 'Phase'),
        enableSorting: false,
        cell: (info) => {
          const id = info.row.original.parent_task_id
          return (
            <span className="block px-2 py-1 text-sm text-slate-600">
              {id ? (phaseMap.get(id) ?? '—') : '—'}
            </span>
          )
        },
      }),
      columnHelper.accessor('status', {
        id: 'status',
        header: t('ステータス', 'Status'),
        cell: (info) => <EditableStatusCell info={info} />,
      }),
      columnHelper.accessor('start_date', {
        id: 'start_date',
        header: t('開始日', 'Start Date'),
        cell: (info) => <EditableDateCell info={info} />,
      }),
      columnHelper.accessor('end_date', {
        id: 'end_date',
        header: t('終了日', 'End Date'),
        cell: (info) => <EditableDateCell info={info} />,
      }),
      columnHelper.accessor((row) => formatTaskDuration(row, calendarStyle, { isPhase: storeTasks.some(task => task.parent_task_id === row.id) }), {
        id: 'duration',
        header: t('期間', 'Duration'),
        cell: (info) => <EditableTextCell info={info} />,
        sortingFn: (rowA, rowB) => {
          const a = parseDurationInput(String(rowA.getValue('duration') ?? '')) ?? -1
          const b = parseDurationInput(String(rowB.getValue('duration') ?? '')) ?? -1
          return a - b
        },
      }),
      columnHelper.display({
        id: 'assignee',
        header: t('担当者', 'Assignee'),
        cell: info => <div className="min-w-[130px] px-2 py-1"><PhaseAssigneeCell task={info.row.original} /></div>,
      }),
      columnHelper.accessor('progress', {
        id: 'progress',
        header: t('進捗', 'Progress'),
        cell: (info) => tasks.some(task => task.parent_task_id === info.row.id) ? <span className="block px-2 py-1 text-sm text-muted-foreground" aria-label={t('フェーズの進捗は対象外', 'Progress not applicable to phases')}>—</span> : <EditableProgressCell info={info} />,
      }),
      columnHelper.accessor('delay_days', {
        id: 'delay_days',
        header: t('遅延日数', 'Delay'),
        cell: info => tasks.some(task => task.parent_task_id === info.row.id) ? <span className="block px-2 py-1 text-sm text-muted-foreground">—</span> : <EditableProgressCell info={info} />,
      }),
      columnHelper.display({
        id: 'vendor',
        header: t('担当', 'Responsible'),
        cell: info => <span className="block px-2 py-1"><TaskResponsibleName task={info.row.original} /></span>,
      }),
      columnHelper.accessor('updated_at', {
        id: 'updated_at',
        header: t('更新日', 'Updated'),
        cell: (info) => (
          <span className="block px-2 py-1 text-sm text-slate-500">
            {formatDate(info.getValue())}
          </span>
        ),
      }),
      ...customColumns.map((customCol) =>
        columnHelper.accessor((row) => row.custom_fields?.[customCol.key] ?? '', {
          id: customCol.key,
          header: customCol.name,
          cell: (info) => <EditableTextCell info={info} />,
        }),
      ),
    ]
    const byId = new Map(allColumns.map((col) => [col.id ?? '', col]))
    return sheetColumns.flatMap((key) => {
      const def = byId.get(key)
      return def ? [def] : []
    })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phaseMap, sheetColumns, customColumns, calendarStyle, tasks, t])

  const table = useReactTable({
    data: tasks,
    columns,
    state: { sorting: activeSorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    meta: {
      selectedCell,
      editingCell,
      initialChar,
      wrapText,
      calendarStyle,
      canEditTask,
      isPhaseTask: (rowId) => storeTasks.some(t => t.parent_task_id === rowId),
      selectCell,
      editCell,
      commitCell,
      cancelCell,
      navigateCell,
    },
    getRowId: (row) => row.id,
  })

  const rows = table.getRowModel().rows

  // Compute WBS numbers keyed by task id based on phase grouping (same logic as GanttLeftPanel).
  // Phase order matches display_order; tasks within each phase follow their rendered order.
  const wbsNumberMap = useMemo(
    () => buildWbsNumberMap(numberingTasks, phases),
    [numberingTasks, phases]
  )

  const { width: wbsWidth, probe: wbsProbe, probeText: wbsProbeText } = useWbsColumnWidth(wbsNumberMap.values())

  // Number of empty rows to display so that task rows + empty rows = at least 20.
  // Extra rows are appended by the "+ 10行追加" button.
  const MIN_TOTAL_ROWS = 20
  const emptyRowCount = permissions.canEdit
    ? Math.max(MIN_TOTAL_ROWS - rows.length, 0) + extraEmptyRows
    : 0

  // Keep the ref in sync so navigateCell / handleTableKeyDown can read it without stale closures
  emptyRowCountRef.current = emptyRowCount

  return (
    <div className="flex min-h-0 flex-col h-full" style={{ '--wbs-width': `${wbsWidth}px` } as React.CSSProperties}>
      <ColumnDragGhost ghost={columnGhost} />
      <span ref={wbsProbe} aria-hidden="true" className="pointer-events-none invisible absolute whitespace-nowrap text-xs tabular-nums">{wbsProbeText}</span>
      {/* Toolbar */}
      <div className="workspace-toolbar flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <UndoRedoButtons canUndo={canUndo} canRedo={canRedo} onUndo={undo} onRedo={redo} />
          <ProjectDisplayControls />
          <ProjectTaskVisibilityMenu />
          <span className="workspace-border mx-0.5 h-5 border-l" aria-hidden="true" />
          <div className="relative flex items-center">
            <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
            <input
              type="text"
              value={sheetFilter.query}
              onChange={(e) => setSheetFilter((prev) => ({ ...prev, query: e.target.value }))}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && sheetFilter.query) {
                  e.stopPropagation()
                  setSheetFilter((prev) => ({ ...prev, query: '' }))
                }
              }}
              placeholder={t('シートを絞り込み...', 'Filter sheet...')}
              aria-label={t('シートをキーワードで絞り込み', 'Filter sheet by keyword')}
              className="h-8 w-44 sm:w-52 rounded-md border border-border bg-background pl-8 pr-7 text-xs text-foreground placeholder:text-muted-foreground focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
            {sheetFilter.query && (
              <button
                type="button"
                onClick={() => setSheetFilter((prev) => ({ ...prev, query: '' }))}
                aria-label={t('検索条件をクリア', 'Clear keyword filter')}
                className="absolute right-2 text-muted-foreground hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
          {filtersActive && (
            <div className="flex items-center gap-1.5">
              <span className="inline-flex h-8 items-center rounded-md border border-indigo-200 bg-indigo-50 px-2.5 text-xs font-medium text-indigo-700 tabular-nums">
                {t(`${tasks.length} / ${baseTasks.length} 件`, `${tasks.length} / ${baseTasks.length}`)}
              </span>
              <button
                type="button"
                onClick={() => setSheetFilter(EMPTY_SHEET_FILTER_STATE)}
                className="inline-flex h-8 items-center gap-1 rounded-md border border-border bg-background px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                {t('フィルター解除', 'Clear filters')}
              </button>
            </div>
          )}
        </div>
      </div>
      {/* tabIndex makes the div focusable so it can receive keyboard events for selected-cell navigation */}
      <div
        ref={tableRef}
        className="min-h-0 flex-1 overflow-auto outline-none [&>[data-slot=table-container]]:overflow-visible"
        tabIndex={0}
        onKeyDown={handleTableKeyDown}
      >
      <Table className="border-collapse text-sm">
        <TableHeader className="sticky top-0 z-20 bg-slate-50">
          {table.getHeaderGroups().map((headerGroup) => (
            <GanttColumnMenu key={headerGroup.id} scope="sheet" disabled={columnReorderDisabled}>
            <TableRow className="bg-slate-50">
              {/* Row number column header */}
              {showSheetWbs && (
                <TableHead className="border border-slate-300 px-1 py-2 text-xs font-semibold text-slate-400 bg-slate-50 select-none whitespace-nowrap text-center" style={{ width: 'var(--wbs-width, 36px)', minWidth: 'var(--wbs-width, 36px)' }}>
                  #
                </TableHead>
              )}
              {headerGroup.headers.map((header) => {
                const sorted = header.column.getIsSorted()
                const colId = header.column.id as GanttColKey
                const isSelectableCol = isEditableColumn(colId)
                const isDraggableCol = colId !== 'name' && !columnReorderDisabled
                return (
                  <TableHead
                    key={header.id}
                    data-sheet-header-col={colId}
                    title={
                      colId === 'delay_days'
                        ? t('＋：遅延／−：前倒し、0：予定どおり、空欄：未報告（ドラッグで列を移動）', '+ late / − early, 0 on schedule, blank unreported (drag to reorder column)')
                        : colId !== 'name'
                          ? t('ドラッグで列を移動', 'Drag to reorder column')
                          : undefined
                    }
                    onMouseDown={(e) => {
                      if (e.button !== 0 || !isDraggableCol) return
                      startColumnDrag(colId, e.clientX)
                    }}
                    onClick={(e) => {
                      if (consumeSuppressClick()) return
                      // Column-wide selection: select all rows in this column
                      if (isSelectableCol && tasks.length > 0) {
                        const firstTask = tasks[0]
                        const lastTask = tasks[tasks.length - 1]
                        setSelectedCell({ rowId: firstTask.id, columnId: colId })
                        setSelectionAnchor({ rowId: firstTask.id, columnId: colId })
                        setSelectionHead({ rowId: lastTask.id, columnId: colId })
                        setEditingCell(null)
                        setInitialChar(null)
                        tableRef.current?.focus()
                      }
                      // Also toggle sorting (existing behaviour)
                      header.column.getToggleSortingHandler()?.(e)
                    }}
                    className={[
                      'border border-slate-300 px-2 py-2 text-xs font-semibold text-slate-700 bg-slate-50 select-none',
                      header.column.getCanSort() || isSelectableCol ? (columnGhost ? 'cursor-pointer' : 'cursor-pointer hover:bg-indigo-50') : '',
                      isDraggableCol ? 'cursor-grab active:cursor-grabbing' : '',
                      columnGhost?.col === colId ? 'opacity-40' : '',
                    ].join(' ')}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="inline-flex items-center gap-1 min-w-0">
                        {flexRender(header.column.columnDef.header, header.getContext())}
                        {sorted === 'asc' && <ChevronUp className="h-3 w-3 shrink-0" />}
                        {sorted === 'desc' && <ChevronDown className="h-3 w-3 shrink-0" />}
                        {sorted === false && header.column.getCanSort() && (
                          <ChevronsUpDown className="h-3 w-3 shrink-0 text-slate-300" />
                        )}
                      </span>
                      <SheetColumnFilterPopover
                        columnLabel={getColumnLabel(colId, locale, customColumns)}
                        options={columnFilterOptionsMap.get(colId) ?? []}
                        selectedValues={sheetFilter.columns[colId]}
                        onChange={(nextSelected) => {
                          setSheetFilter((prev) => {
                            const nextCols = { ...prev.columns }
                            if (nextSelected === undefined) {
                              delete nextCols[colId]
                            } else {
                              nextCols[colId] = nextSelected
                            }
                            return { ...prev, columns: nextCols }
                          })
                        }}
                      />
                    </div>
                  </TableHead>
                )
              })}
            </TableRow>
            </GanttColumnMenu>
          ))}
        </TableHeader>
        <TableBody>
          {rows.length === 0 && (
            <TableRow>
              {/* +1 for the row number column when shown */}
              <TableCell
                colSpan={columns.length + (showSheetWbs ? 1 : 0)}
                className="h-16 text-center text-slate-400 border border-slate-200"
              >
                {filtersActive ? (
                  <span className="inline-flex items-center gap-3">
                    <span>{t('フィルター条件に一致するタスクがありません', 'No tasks match the active filters')}</span>
                    <button
                      type="button"
                      onClick={() => setSheetFilter(EMPTY_SHEET_FILTER_STATE)}
                      className="rounded border border-border bg-background px-2.5 py-1 text-xs font-medium text-indigo-600 hover:bg-indigo-50"
                    >
                      {t('フィルターを解除', 'Clear filters')}
                    </button>
                  </span>
                ) : (
                  t('タスクがありません', 'No tasks')
                )}
              </TableCell>
            </TableRow>
          )}
          {rows.map((row, rowIndex) => {
            const isEven = rowIndex % 2 === 0
            return (
              <TableRow
                key={row.id}
                className={isEven ? 'bg-white' : 'bg-slate-50/60'}
                onClick={() => setSelectedEmptyRow(null)}
                onContextMenu={
                  (['owner', 'editor', 'viewer'].includes(permissions.role) && !!row.original.name.trim()) ||
                  (permissions.canEdit && (canEditTask(row.original) || canCreateAssignedTask(permissions.role, currentUserId, row.original, storeTasks)))
                    ? (e) => {
                        e.preventDefault()
                        setContextMenu({ x: e.clientX, y: e.clientY, rowId: row.id })
                      }
                    : undefined
                }
              >
                {/* Row number cell — clicking selects the entire row; dragging extends the range */}
                {showSheetWbs && (
                  <td
                    style={{ minWidth: 'var(--wbs-width, 36px)' }}
                    className="p-0 border border-slate-200 h-9 text-center text-xs text-gray-400 select-none whitespace-nowrap tabular-nums px-1 cursor-pointer hover:bg-indigo-100"
                    onMouseDown={(e) => {
                      if (e.button !== 0) return
                      // Prevent text selection during drag
                      e.preventDefault()
                      e.stopPropagation()
                      const firstCol = visibleEditableColumns[0]
                      const lastCol = visibleEditableColumns[visibleEditableColumns.length - 1]
                      const isMod = e.ctrlKey || e.metaKey
                      setSelectedEmptyRow(null)
                      setEditingCell(null)
                      setInitialChar(null)
                      setSelectedCell(null)

                      if (e.shiftKey && selectionAnchor) {
                        // Shift+click: extend existing anchor to this row
                        setSelectionHead({ rowId: row.id, columnId: lastCol })
                        tableRef.current?.focus()
                        return
                      }

                      if (isMod && (selectionAnchor || selectedCell)) {
                        // Cmd+click: extend range to span from existing anchor to this row
                        const currentAnchorRowId = selectionAnchor?.rowId ?? selectedCell?.rowId ?? null
                        if (currentAnchorRowId) {
                          const anchorIdx = tasks.findIndex((t) => t.id === currentAnchorRowId)
                          const currentIdx = tasks.findIndex((t) => t.id === row.id)
                          if (anchorIdx !== -1 && currentIdx !== -1) {
                            const lo = Math.min(anchorIdx, currentIdx)
                            const hi = Math.max(anchorIdx, currentIdx)
                            setSelectionAnchor({ rowId: tasks[lo].id, columnId: firstCol })
                            setSelectionHead({ rowId: tasks[hi].id, columnId: lastCol })
                            tableRef.current?.focus()
                            return
                          }
                        }
                      }

                      // Plain mousedown: start drag from this row
                      isWbsDraggingRef.current = true
                      setSelectionAnchor({ rowId: row.id, columnId: firstCol })
                      setSelectionHead({ rowId: row.id, columnId: lastCol })
                      tableRef.current?.focus()
                    }}
                    onMouseEnter={() => {
                      if (!isWbsDraggingRef.current) return
                      const lastCol = visibleEditableColumns[visibleEditableColumns.length - 1]
                      setSelectionHead({ rowId: row.id, columnId: lastCol })
                    }}
                  >
                    {row.original.is_side_task ? '' : wbsNumberMap.get(row.id) ?? ''}
                  </td>
                )}
                {row.getVisibleCells().map((cell) => {
                  const colId = cell.column.id
                  const isEditable =
                    isEditableColumn(colId) &&
                    !(PHASE_READ_ONLY_COLUMNS.has(colId) && storeTasks.some(task => task.parent_task_id === row.id)) &&
                    canEditTask(row.original)
                  const isSelected =
                    selectedCell?.rowId === row.id && selectedCell.columnId === colId
                  const isEditing =
                    editingCell?.rowId === row.id && editingCell.columnId === colId
                  const inRange = selectionRange?.has(`${row.id}:${colId}`) ?? false
                  const cellClassName = inRange && !isEditing
                    ? 'p-0 border border-slate-200 h-9 ring-2 ring-inset ring-indigo-400 bg-indigo-50'
                    : cellClass(isSelected, isEditing, isEditable)
                  return (
                    <TableCell
                      key={cell.id}
                      className={`${cellClassName} ${row.original.is_side_task ? "side-task-cell" : ""}`}
                      style={row.original.is_side_task ? SIDE_TASK_TEXT_STYLE : undefined}
                      // Single click: Shift extends range, normal click selects
                      onClick={
                        isEditable
                          ? (e) => {
                              if (e.shiftKey && selectedCell) {
                                // Keep existing anchor (or set it from selectedCell first time)
                                setSelectionAnchor((prev) => prev ?? selectedCell)
                                setSelectionHead({ rowId: row.id, columnId: colId })
                              } else {
                                selectCell(row.id, colId)
                              }
                            }
                          : undefined
                      }
                      // Double click → edit
                      onDoubleClick={
                        isEditable
                          ? () => editCell(row.id, colId)
                          : undefined
                      }
                    >
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  )
                })}
              </TableRow>
            )
          })}
          {Array.from({ length: emptyRowCount }).map((_, i) => (
            <EmptyRow
              key={`empty-${i}`}
              columnIds={sheetColumns}
              showWbs={showSheetWbs}
              rowIndex={rows.length + i}

              isEditing={editingEmptyRowIndex === i}
              selectedColumnId={
                selectedEmptyRow?.rowIndex === i ? selectedEmptyRow.columnId : null
              }
              onDoubleClick={() => {
                setEditingEmptyRowIndex(i)
                setSelectedEmptyRow(null)
              }}
              onCommit={async (name) => {
                setEditingEmptyRowIndex(null)
                await handleNewTask(name)
              }}
              onCancel={() => setEditingEmptyRowIndex(null)}
              onCellClick={(colId) => {
                if (!permissions.canEdit) return
                setSelectedEmptyRow({ rowIndex: i, columnId: colId })
                setSelectedCell(null)
                setEditingCell(null)
                setInitialChar(null)
                tableRef.current?.focus()
              }}
            />
          ))}
        </TableBody>
      </Table>
      <div className="flex items-center gap-4 px-2 py-1">
        {permissions.canEdit && (
          <button
            type="button"
            className="text-slate-400 hover:text-slate-600 text-sm"
            onClick={() => setExtraEmptyRows((n) => n + 10)}
          >
            {t('+ 10行追加', '+ Add 10 rows')}
          </button>
        )}
      </div>

      {contextMenu != null && (
        <SheetContextMenu
          sideTask={tasks.find(task => task.id === contextMenu.rowId)?.is_side_task === true}
          onOpenTaskReview={currentProject && ['owner', 'editor', 'viewer'].includes(permissions.role) &&
            tasks.some(task => task.id === contextMenu.rowId && task.name.trim()) ? () => {
              setContextMenu(null)
              useUiStore.getState().openTaskReview(currentProject.id, contextMenu.rowId)
            } : undefined}
          onOpenMaterials={currentProject ? () => {
            setContextMenu(null)
            useUiStore.getState().setDriveMaterialsTarget({ projectId: currentProject.id, taskId: contextMenu.rowId })
          } : undefined}
          onToggleSideTask={() => {
            const task = tasks.find(task => task.id === contextMenu.rowId)
            setContextMenu(null)
            if (!task || !canEditTask(task)) return
            void taskRequest('/api/tasks', { method: 'PATCH', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: task.id, version: task.version, is_side_task: !task.is_side_task }),
            }).then(async response => {
              const result = await response.json() as { data?: Task; error?: string }
              if (!response.ok || !result.data) throw new Error(result.error ?? '保存に失敗しました。')
              upsertTask(result.data)
            }).catch(error => window.alert(error instanceof Error ? error.message : '保存に失敗しました。'))
          }}
          x={contextMenu.x}
          y={contextMenu.y}
          canEdit={tasks.some(task => task.id === contextMenu.rowId && canEditTask(task))}
          onAddChild={tasks.some(task => task.id === contextMenu.rowId &&
            canCreateAssignedTask(permissions.role, currentUserId, task, storeTasks))
            ? () => { const id = contextMenu.rowId; setContextMenu(null); void addChildTask(id) }
            : undefined}
          onCopyRow={() => {
            const task = tasks.find((t) => t.id === contextMenu.rowId)
            setContextMenu(null)
            if (!task) return
            // Build TSV for all visible editable columns of this row
            const tsv = visibleEditableColumns.map((col) => rawValue(task, col, calendarStyle)).join('\t')
            void writeClipboard(tsv)
            // Also set the selection range to the whole row so Cmd+V can paste correctly
            setSelectionAnchor({ rowId: task.id, columnId: visibleEditableColumns[0] })
            setSelectionHead({ rowId: task.id, columnId: visibleEditableColumns[visibleEditableColumns.length - 1] })
            setSelectedCell(null)
          }}
          onCutRow={() => {
            const task = tasks.find((t) => t.id === contextMenu.rowId)
            setContextMenu(null)
            if (!task || !permissions.canEdit) return
            const tsv = visibleEditableColumns.map((col) => rawValue(task, col, calendarStyle)).join('\t')
            void writeClipboard(tsv)
            // Clear visible editable non-name columns
            for (const col of visibleEditableColumns) {
              if (col !== 'name') void clearCell(task.id, col)
            }
          }}
          onDeleteTask={() => {
            const rowId = contextMenu.rowId
            setContextMenu(null)
            void deleteTaskById(rowId)
          }}
          onClose={() => setContextMenu(null)}
        />
      )}
      <DurationModeConfirmDialog pending={pendingDurationConfirm} />
      </div>
    </div>
  )
}
