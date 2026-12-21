'use client'

import { columnContentWidth } from '@/lib/utils/columnContentWidth'
import { useWbsColumnWidth } from '@/hooks/useWbsColumnWidth'
import { ProgressReviewValue } from '@/components/task/ProgressReviewValue'
import { VendorRequestIcon } from '@/components/vendor/VendorRequestIcon'
import { VendorTaskLock } from '@/components/vendor/VendorTaskLock'

import { taskInsertionOrder, taskSelectionInsertionOrder } from '@/lib/utils/taskInsertion'
import { projectHistory } from '@/lib/utils/editHistory'
import { sideTaskInput, SIDE_TASK_TEXT_STYLE } from '@/lib/utils/sideTasks'
import { useVisibleTasks } from '@/hooks/useVisibleTasks'

import { cellTextStyle, type CellTextStyles, type CellTextStyle, type FormattedCell } from '@/lib/utils/cellTextStyle'
import type { TaskPanelDateStyle } from '@/lib/utils/ganttTextSettings'
import { toLayoutPixels } from '@/lib/utils/appZoom'
import { useProjectViewState } from '@/hooks/useProjectViewState'
import { patchTasks, taskRequest } from '@/lib/taskMutationClient'
import { phaseDelayValue, phaseProgressTasks, phaseProgressValue, planPhaseDelay, planPhaseProgress } from '@/lib/utils/phaseProgress'
import { MIN_GANTT_ROWS } from '@/lib/utils/ganttRows'
import { buildEmptyTaskPaste } from '@/lib/utils/taskClipboard'
import { clearCellsOptimistically, settleCellClear } from '@/lib/utils/optimisticCellClear'
import { pasteTasksOptimistically } from '@/lib/utils/optimisticTaskPaste'

import { GanttColumnMenu } from './GanttColumnMenu'

import React, { useState, useCallback, useRef, useEffect, useLayoutEffect, useMemo } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { ArrowLeftRight, ChevronRight } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { TaskResponsibleName } from '@/components/task/TaskResponsibleName'
import { useTaskStore } from '@/store/taskStore'
import { useProjectStore } from '@/store/projectStore'
import { useUiStore } from '@/store/uiStore'
import { canCreateAssignedTask, canEditAssignedTask } from '@/lib/utils/taskResponsibility'
import { confirmParentDates } from '@/lib/confirmParentDates'
import { PhaseAssigneeCell } from './PhaseAssigneeCell'
import { TaskDetailModal } from '@/components/task/TaskDetailModal'
import type { UndoCommand } from '@/hooks/useUndoRedo'
import { orderHierarchy } from '@/lib/utils/taskHierarchy'
import { collapsedRows } from '@/lib/utils/collapsedTasks'
import { interleaveGanttSeparators, type GanttSeparator } from '@/lib/utils/ganttSeparators'
import { GanttSeparatorRow } from './GanttSeparatorRow'
import { buildTaskPanelWbs } from '@/lib/utils/taskRowWbs'
import { taskPanelRowBackground } from '@/lib/utils/taskPanelRowAppearance'
import type { TaskWithBaseline, BuiltinGanttColKey, GanttColKey, UserPermissions, MemberWithProfile } from '@/types'
import type { Task } from '@/types'
import { normalizeDateInput, getRawValue, getDisplayValue, getDefaultRawValue } from './left-panel/cellValues'
import {
  type CustomColumnDefinition,
  getColumnLabel,
  isCustomColKey,
  MAX_CUSTOM_FIELD_VALUE_LENGTH,
  readTaskCustomFields,
  updateTaskCustomField,
} from '@/lib/utils/customColumns'
import { DatePickerButton } from './left-panel/DatePickerButton'
import { CellTextMenu } from './CellTextMenu'
import { ContextMenu, EmptyRowContextMenu } from './left-panel/ContextMenu'
import { formatDelayDays, parseDelayDays } from '@/lib/utils/delayDays'
import { isGanttShortcutTarget, resolveGanttShortcutAction } from '@/lib/utils/ganttKeyboardShortcuts'
import { TASK_STATUS_BADGE_CLASSES, TASK_STATUS_LABELS, TASK_STATUS_ORDER, parseTaskStatus } from '@/lib/utils/taskStatus'
import { DEFAULT_CALENDAR_STYLE, type CalendarStyleSettings } from '@/lib/utils/calendarStyle'
import {
  computeCalendarDuration,
  computeWorkingDuration,
  endDateForWorkingDuration,
  nextWorkingDayOnOrAfter,
  parseDurationExpression,
  resolveDurationEditDates,
  resolvedDurationMode,
  tokyoTodayIso,
} from '@/lib/utils/taskDuration'
import { DurationModeConfirmDialog, type PendingDurationModeConfirm } from './DurationModeConfirmDialog'
import { useLocale, useT } from '@/components/i18n/LocaleController'
import type { DurationMode, TaskStatus } from '@/types/database'

const TASK_NAME_INSET = 32
const DEFAULT_COL_WIDTHS: Record<BuiltinGanttColKey, number> = {
  name:       180,
  phase_id:   120,
  status:     96,
  start_date: 90,
  end_date:   90,
  duration:   76,
  assignee:   140,
  delay_days: 90,
  progress:   70,
  vendor:     100,
  updated_at: 100,
}

const DEFAULT_CUSTOM_COL_WIDTH = 120

function minimumColumnWidth(scope: 'gantt' | 'sheet', col: GanttColKey) {
  return scope === 'sheet' && (col === 'progress' || col === 'delay_days') ? 128 : 40
}

const LOCAL_STORAGE_COL_WIDTHS_KEY = 'gantt-column-widths'

function loadColWidths(storageKey: string): Record<string, number> {
  if (typeof window === 'undefined') return { ...DEFAULT_COL_WIDTHS }
  try {
    const stored = localStorage.getItem(storageKey)
    if (!stored) return { ...DEFAULT_COL_WIDTHS }
    const parsed = JSON.parse(stored) as Record<string, unknown>
    const result: Record<string, number> = { ...DEFAULT_COL_WIDTHS }
    for (const [key, value] of Object.entries(parsed)) {
      if ((key in DEFAULT_COL_WIDTHS || isCustomColKey(key)) && typeof value === 'number' && Number.isFinite(value) && value >= 40) {
        result[key] = value
      }
    }
    return result
  } catch {
    return { ...DEFAULT_COL_WIDTHS }
  }
}

// Columns that cannot be directly edited in the inline cell
const NON_EDITABLE_COLS = new Set<GanttColKey>(['phase_id', 'vendor', 'updated_at', 'assignee'])

// Vendor column locking is implemented via the `members` prop on GanttLeftPanel.
// vendorLockedPhaseIds (built inside GanttLeftPanel) marks phases assigned to any vendor
// member via vendor_phase_ids. TaskRow's vendor cell is non-clickable and shows a lock
// indicator when the task's phase_id is in that set.

// Identifies a cell within the grid
type CellId = { taskId: string; col: GanttColKey }

// When activeCell was opened by a printable key, we skip full-text-select on focus
type ActiveCell = CellId & { fromKey: boolean }

interface GanttLeftPanelProps {
  scope?: 'gantt' | 'sheet'
  preserveRowOrder?: boolean
  collapseReadOnly?: boolean
  renderColumnActions?: (col: GanttColKey) => React.ReactNode
  emptyMessage?: React.ReactNode
  cellTextStyles?: CellTextStyles
  onChangeCellTextStyles?: (cells: FormattedCell[], patch: CellTextStyle | null) => void
  dateStyle?: TaskPanelDateStyle
  collapsedPhaseIds: Set<string>
  onTogglePhaseCollapse: (id: string) => void
  appearanceReadOnly: boolean
  separators: GanttSeparator[]
  onAddSeparator: (taskId: string, position: 'before' | 'after') => void
  onChangeSeparator: (separator: GanttSeparator) => void
  onDeleteSeparator: (id: string) => void
  columnMenuDisabled: boolean
  tasks: TaskWithBaseline[]
  rowHeight: number
  columns: GanttColKey[]
  customColumns?: readonly CustomColumnDefinition[]
  calendarStyle?: CalendarStyleSettings
  getDefaultInsertStartDate?: () => string
  onTaskClick?: (taskId: string) => void
  permissions: UserPermissions | null
  pushCommand: (cmd: UndoCommand) => void
  /** Called with true when a cell enters edit mode, false when it exits */
  onEditingChange: (isEditing: boolean) => void
  onChangeHierarchy?: (direction: 'indent' | 'outdent') => void | Promise<void>
  /** Called whenever the primary selected row changes (null = deselected) */
  onSelectedRowsChange?: (taskIds: string[]) => void
  /** Width of the left panel container (from the drag divider). Used to compute dynamic name column width. */
  containerWidth: number
  onContentWidthLimitChange?: (width: number | null) => void
  /** Project members — used to compute vendor-locked phases (phases assigned to a vendor via vendor_phase_ids) */
  members?: MemberWithProfile[]
  /** Parent ref to also attach to the inner scroll grid so the parent can sync scrollTop */
  outerScrollRef?: React.RefObject<HTMLDivElement | null>
  onRowCountChange?: (count: number) => void
  timelinePanel?: (nameInset: number) => React.ReactNode
  headerHeight?: number
  onOpenAppearance?: (taskIds: string[], anchorRect: { left: number; top: number; right: number; bottom: number }) => void
}

// ─── TaskRow ──────────────────────────────────────────────────────────────────

interface TaskRowProps {
  phaseName: string
  phaseDelay: number | null
  phaseProgress: number | null
  cellTextStyles?: CellTextStyles
  dateStyle: TaskPanelDateStyle
  calendarStyle: CalendarStyleSettings
  collapsed: boolean
  collapseDisabled: boolean
  onToggleCollapse: (id: string) => void
  task: TaskWithBaseline
  rowHeight: number
  columns: GanttColKey[]
  colWidths: Record<string, number>
  rowIndex: number
  wbsNumber: string
  canEdit: boolean
  activeCell: ActiveCell | null
  selectedCell: CellId | null
  selectionRange: Set<string> | null
  editValue: string
  isSelected: boolean
  wrapText: boolean
  isInRowClipboard: boolean
  rowClipboardMode: 'copy' | 'cut' | null
  cellCutCols: Set<GanttColKey> | null
  /** Phase IDs whose vendor column cells are locked (non-clickable) for non-vendor roles */
  vendorLockedPhaseIds: Set<string>
  onEditValueChange: (v: string) => void
  onCellClick: (task: TaskWithBaseline, col: GanttColKey) => void
  onCellDoubleClick: (task: TaskWithBaseline, col: GanttColKey) => void
  onCommitEdit: (task: TaskWithBaseline) => void
  onCancelEdit: () => void
  onKeyDown: (e: React.KeyboardEvent, task: TaskWithBaseline, col: GanttColKey) => void
  onRowDetailClick: (taskId: string) => void
  onRowSelect: (taskId: string, e: React.MouseEvent) => void
  onContextMenu: (e: React.MouseEvent, taskId: string) => void
  onCellMouseDown: (task: TaskWithBaseline, col: GanttColKey, e: React.MouseEvent) => void
  onCellMouseEnter: (task: TaskWithBaseline, col: GanttColKey) => void
  onWbsClick: (taskId: string, e: React.MouseEvent) => void
  onWbsMouseDown: (taskId: string, e: React.MouseEvent) => void
  onWbsMouseEnter: (taskId: string) => void
  // 隠しinput関連 (名前列IME対応)
  onHiddenInputRef?: (el: HTMLInputElement | null, taskId: string, col: GanttColKey) => void
  compositionText?: string   // IME合成中テキスト（選択セルのみ）
  confirmedText?: string     // 確定済み編集テキスト（選択セルのみ）
  onHiddenInputCompositionStart?: (taskId: string, col: GanttColKey) => void
  onHiddenInputCompositionUpdate?: (taskId: string, col: GanttColKey, text: string) => void
  onHiddenInputCompositionEnd?: (taskId: string, col: GanttColKey, text: string) => void
  onHiddenInputChange?: (taskId: string, col: GanttColKey, value: string) => void
  onHiddenInputKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>, taskId: string, col: GanttColKey) => void
  onHiddenInputBlur?: (taskId: string, col: GanttColKey) => void
  /** Called when the user picks a date via the calendar icon on a date cell */
  onDatePickerCommit?: (task: TaskWithBaseline, col: 'start_date' | 'end_date', dateVal: string) => void
  onStatusCommit?: (task: TaskWithBaseline, status: TaskStatus) => void
}

function TaskRow({
  phaseName,
  phaseDelay,
  phaseProgress,
  cellTextStyles,
  dateStyle,
  calendarStyle,
  collapsed,
  collapseDisabled,
  onToggleCollapse,
  task,
  rowHeight,
  columns,
  colWidths,
  rowIndex,
  wbsNumber,
  canEdit,
  activeCell,
  selectedCell,
  selectionRange,
  editValue,
  isSelected,
  wrapText,
  isInRowClipboard,
  rowClipboardMode,
  cellCutCols,
  vendorLockedPhaseIds,
  onEditValueChange,
  onCellClick,
  onCellDoubleClick,
  onCommitEdit,
  onCancelEdit,
  onKeyDown,
  onRowDetailClick,
  onRowSelect,
  onContextMenu,
  onCellMouseDown,
  onCellMouseEnter,
  onWbsClick,
  onWbsMouseDown,
  onWbsMouseEnter,
  onHiddenInputRef,
  compositionText,
  confirmedText,
  onHiddenInputCompositionStart,
  onHiddenInputCompositionUpdate,
  onHiddenInputCompositionEnd,
  onHiddenInputChange,
  onHiddenInputKeyDown,
  onHiddenInputBlur,
  onDatePickerCommit,
  onStatusCommit,
}: TaskRowProps) {
  const locale = useLocale()
  const t = useT()
  const isPhase = task.children.length > 0
  const baseRowBg = taskPanelRowBackground({ index: rowIndex, selected: isSelected, sideTask: task.is_side_task, group: isPhase, collapsed })
  const groupFont = isPhase && !isSelected && !task.is_side_task ? 'font-semibold' : ''

  // Clipboard highlight class for clipboard rows
  const clipboardClass = isInRowClipboard
    ? rowClipboardMode === 'cut'
      ? 'row-clipboard-cut'
      : 'row-clipboard-copy'
    : ''

  return (
    <div
      className={`flex items-center border-b border-slate-200 transition-colors ${baseRowBg} ${groupFont} hover:bg-blue-50 ${clipboardClass}`}
      data-side-task={task.is_side_task || undefined}
      style={{ height: rowHeight }}
      onClick={(e) => onRowSelect(task.id, e)}
      onContextMenu={(e) => onContextMenu(e, task.id)}
    >

      <div
        className="flex-shrink-0 flex items-center justify-center border-r border-slate-200 px-1 cursor-pointer hover:bg-indigo-100"
        data-wbs-column
        style={{ width: 'var(--wbs-width, 36px)', height: '100%' }}
        onClick={(e) => {
          e.stopPropagation()
          onWbsClick(task.id, e)
        }}
        onMouseDown={(e) => {
          e.stopPropagation()
          onWbsMouseDown(task.id, e)
        }}
        onMouseEnter={() => onWbsMouseEnter(task.id)}
      >
        <span className="text-xs text-slate-400 select-none whitespace-nowrap tabular-nums">{wbsNumber}</span>
      </div>
      {columns.map((col) => {
        const isEditing = activeCell?.taskId === task.id && activeCell?.col === col
        const textStyle = task.is_side_task ? {} : cellTextStyle(cellTextStyles, { taskId: task.id, col })
        const cellKey = `${task.id}:${col}`
        const isInSelectionRange = selectionRange !== null && selectionRange.has(cellKey)
        const isSelected_ = !isEditing && !isInSelectionRange && selectedCell?.taskId === task.id && selectedCell?.col === col
        const isEditable = !NON_EDITABLE_COLS.has(col) && !(col === 'status' && isPhase) && !(col === 'duration' && isPhase)
        const indentPx = col === 'name' ? task.depth * 16 : 0
        // Vendor column is locked for tasks in vendor-assigned phases
        const isVendorLocked = col === 'vendor' && task.phase_id != null && vendorLockedPhaseIds.has(task.phase_id)

        return (
          <div
            key={col}
            data-gantt-col={col}
            className={[
              'flex-shrink-0 flex items-center border-r border-slate-200 overflow-hidden',
              isEditing
                ? 'ring-2 ring-inset ring-indigo-500 bg-white'
                : isInSelectionRange
                  ? 'ring-2 ring-inset ring-indigo-400 bg-indigo-50'
                  : isSelected_
                    ? 'ring-2 ring-inset ring-indigo-400 bg-indigo-50'
                    : isVendorLocked
                      ? 'cursor-not-allowed'
                      : isEditable
                        ? 'cursor-pointer hover:bg-indigo-50'
                        : '',
            ].join(' ')}
            style={{
              ...(task.is_side_task ? SIDE_TASK_TEXT_STYLE : {
                color: textStyle.color,
                fontWeight: textStyle.bold === undefined ? undefined : textStyle.bold ? 700 : 400,
                textDecoration: textStyle.strike ? 'line-through' : undefined,
              }),
              width: colWidths[col],
              height: '100%',
              // Reserve the same toggle space for phases, leaves, and editing.
              paddingLeft: col === 'name' ? TASK_NAME_INSET + indentPx : 8,
              paddingRight: (col === 'start_date' || col === 'end_date') && isSelected_ ? 22 : 8,
              position: (col === 'name' || col === 'start_date' || col === 'end_date') ? 'relative' : undefined,
            }}
            onMouseDown={(e) => {
              if (col === 'updated_at') return
              if (isEditable) onCellMouseDown(task, col, e)
            }}
            onMouseEnter={() => {
              if (isEditable) onCellMouseEnter(task, col)
            }}
            onClick={(e) => {
              e.stopPropagation()
              if (col === 'updated_at') {
                onRowDetailClick(task.id)
                return
              }
              // Vendor cell is locked for tasks in vendor-assigned phases — ignore the click entirely
              if (isVendorLocked || isEditing) return
              // シングルクリックは行選択＋セル選択のみ（編集開始しない）
              onRowSelect(task.id, e)
              if (isEditable) onCellClick(task, col)
            }}
            onDoubleClick={(e) => {
              e.stopPropagation()
              if (isVendorLocked) return
              if (isEditable) onCellDoubleClick(task, col)
            }}
          >
            {col === 'vendor' ? (
              <TaskResponsibleName task={task} />
            ) : isEditing && col === 'status' ? (
              <select
                autoFocus
                aria-label={t(`${task.name}のステータス`, `Status for ${task.name}`)}
                value={editValue || task.status}
                onChange={(e) => {
                  const next = parseTaskStatus(e.target.value)
                  if (!next) return
                  onEditValueChange(next)
                  onStatusCommit?.(task, next)
                }}
                onBlur={() => onCommitEdit(task)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') { e.preventDefault(); onCancelEdit(); return }
                  onKeyDown(e, task, col)
                }}
                onClick={(e) => e.stopPropagation()}
                className="w-full text-xs bg-transparent border-none outline-none cursor-pointer"
              >
                {TASK_STATUS_ORDER.map(s => (
                  <option key={s} value={s}>{TASK_STATUS_LABELS[s][locale]}</option>
                ))}
              </select>
            ) : isEditing ? (
              <input
                autoFocus
                type={col === 'progress' ? 'number' : 'text'}
                inputMode={col === 'delay_days' || col === 'duration' ? 'text' : undefined}
                title={col === 'delay_days' ? t('＋：遅延／−：前倒し、0：予定どおり、空欄：未報告', '+ late / − early, 0 on schedule, blank unreported') : undefined}
                min={col === 'progress' ? 0 : undefined}
                max={col === 'progress' ? 100 : undefined}
                maxLength={isCustomColKey(col) ? MAX_CUSTOM_FIELD_VALUE_LENGTH : undefined}
                value={editValue}
                onChange={(e) => onEditValueChange(e.target.value)}
                onFocus={(e) => {
                  // printableキー / F2 で開いた場合は全選択せずカーソルを末尾に置く（Excel 同様の追加入力待ち）
                  const input = e.currentTarget
                  if (activeCell?.fromKey) {
                    if (input.type !== 'number') {
                      const len = input.value.length
                      input.setSelectionRange(len, len)
                    }
                    return
                  }
                  input.select()
                }}
                onBlur={() => onCommitEdit(task)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') { e.preventDefault(); onCancelEdit(); return }
                  onKeyDown(e, task, col)
                }}
                placeholder={
                  (col === 'start_date' || col === 'end_date') ? 'yyyymmdd' : undefined
                }
                className="w-full text-xs bg-transparent border-none outline-none"
                onMouseDown={(e) => e.stopPropagation()}
                onDoubleClick={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
              />
            ) : (
              <>
                {col === 'name' && isPhase && <>
                  <button type="button" className="absolute w-5 h-6 inline-flex items-center justify-center text-slate-400 hover:text-indigo-600 hover:bg-indigo-100/60 rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 disabled:opacity-40"
                    style={{ left: 8 + indentPx }}
                    aria-label={collapsed ? t(`${task.name}を展開`, `Expand ${task.name}`) : t(`${task.name}を折りたたむ`, `Collapse ${task.name}`)}
                    aria-expanded={!collapsed} disabled={collapseDisabled || activeCell !== null}
                    onMouseDown={e => e.stopPropagation()}
                    onDoubleClick={e => e.stopPropagation()}
                    onClick={e => { e.stopPropagation(); onToggleCollapse(task.id) }}>
                    <ChevronRight aria-hidden="true" size={12} strokeWidth={1.5}
                      className={`transition-transform duration-150 motion-reduce:transition-none ${collapsed ? '' : 'rotate-90'}`} />
                  </button>
                </>}
                {col === 'name' && <VendorTaskLock task={task} />}
                {/* 表示span（isSelected時は合成テキストを重ねて表示） */}
                {col === 'assignee' ? <PhaseAssigneeCell task={task} emptyLabel={wbsNumber || task.is_side_task ? undefined : ''} />
                  : col === 'status' ? (
                    !wbsNumber && !task.is_side_task ? <span className="text-xs w-full" /> : (
                      <span className={`inline-block truncate rounded px-1.5 py-0.5 text-[11px] font-medium ${TASK_STATUS_BADGE_CLASSES[task.status]}`}>
                        {TASK_STATUS_LABELS[task.status][locale]}
                      </span>
                    )
                  )
                  : col === 'phase_id' ? (
                    <span className="text-xs w-full truncate text-slate-600" title={phaseName}>
                      {!wbsNumber && !task.is_side_task ? '' : phaseName}
                    </span>
                  ) : <span
                  title={col === 'progress' && isPhase && phaseProgress !== null ? t('配下の通常タスクへ期間に応じて上から順に進捗を配分します。', 'Distribute progress to regular subtasks in order, weighted by duration.') : col === 'start_date' || col === 'end_date' ? getDisplayValue(task, col, dateStyle, calendarStyle) : undefined}
                  className={`text-xs w-full ${wrapText ? 'whitespace-normal break-words' : 'truncate'}`}
                  style={{ color: cellCutCols?.has(col) ? '#94a3b8' : undefined }}
                >
                  {col === 'name' && isSelected_ && (confirmedText !== undefined || compositionText !== undefined)
                    ? <>{confirmedText ?? getDisplayValue(task, col, dateStyle, calendarStyle)}<u>{compositionText}</u></>
                    : !wbsNumber && !task.is_side_task ? '' : col === 'delay_days' && isPhase && phaseProgress !== null ? formatDelayDays(phaseDelay) : col === 'progress' && isPhase && phaseProgress !== null ? `${phaseProgress}%` : (col === 'progress' || col === 'delay_days') && isPhase ? '—' : (col === 'progress' || col === 'delay_days') ? <ProgressReviewValue task={task}>{getDisplayValue(task, col, dateStyle, calendarStyle)}</ProgressReviewValue> : getDisplayValue(task, col, dateStyle, calendarStyle)
                  }
                </span>}
                {col === 'name' && <VendorRequestIcon task={task} />}
                {/* 隠しinput（名前列・選択時のみ）: IMEフォーカス管理用 */}
                {col === 'name' && canEdit && isSelected_ && onHiddenInputRef && (
                  <input
                    data-grid-clipboard
                    ref={(el) => onHiddenInputRef(el, task.id, col)}
                    defaultValue=""
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: '100%',
                      height: '100%',
                      opacity: 0,
                      border: 'none',
                      outline: 'none',
                      background: 'transparent',
                      caretColor: 'transparent',
                      cursor: 'default',
                      fontSize: 'inherit',
                      pointerEvents: 'none',
                    }}
                    tabIndex={-1}
                    onCompositionStart={() => onHiddenInputCompositionStart?.(task.id, col)}
                    onCompositionUpdate={(e) => onHiddenInputCompositionUpdate?.(task.id, col, e.data)}
                    onCompositionEnd={(e) => onHiddenInputCompositionEnd?.(task.id, col, e.data)}
                    onChange={(e) => onHiddenInputChange?.(task.id, col, e.target.value)}
                    onKeyDown={(e) => onHiddenInputKeyDown?.(e, task.id, col)}
                    onBlur={() => onHiddenInputBlur?.(task.id, col)}
                  />
                )}
                {/* カレンダーアイコンボタン（日付列・選択時のみ） */}
                {(col === 'start_date' || col === 'end_date') && !isPhase && canEdit && isSelected_ && onDatePickerCommit && (
                  <DatePickerButton
                    currentValue={col === 'start_date' ? task.start_date : task.end_date}
                    onCommit={(dateVal) => onDatePickerCommit(task, col, dateVal)}
                    minDate={col === 'end_date' ? (task.start_date ?? undefined) : undefined}
                    maxDate={col === 'start_date' ? (task.end_date ?? undefined) : undefined}
                  />
                )}
              </>
            )}
          </div>
        )
      })}
    </div>
  )
}

// ─── EmptyRow (Excel-style blank row for new-task entry) ─────────────────────

interface EmptyRowProps {
  rowHeight: number
  columns: GanttColKey[]
  colWidths: Record<string, number>
  rowIndex: number
  isEditing: boolean
  editValue: string
  selectedCol: GanttColKey | null
  onEditValueChange: (v: string) => void
  onCommit: () => void
  onCancel: () => void
  onDoubleClick: () => void
  onCellClick: (col: GanttColKey) => void
  onContextMenu: (e: React.MouseEvent) => void
  onCompositionStart?: () => void
  onCompositionEnd?: () => void
  /** Called when the hidden IME input for a selected empty row fires compositionend */
  onHiddenCompositionEnd?: (text: string) => void
  /** Receives parent's selectedEmptyRow value; every setSelectedEmptyRow(...) creates a new object reference so the focus effect re-fires on every selection update */
  currentSelection?: { rowIndex: number; col: string } | null
}

function EmptyRow({
  rowHeight,
  columns,
  colWidths,
  rowIndex,
  isEditing,
  editValue,
  selectedCol,
  onEditValueChange,
  onCommit,
  onCancel,
  onDoubleClick,
  onCellClick,
  onContextMenu,
  onCompositionStart,
  onCompositionEnd,
  onHiddenCompositionEnd,
  currentSelection,
}: EmptyRowProps) {
  const baseRowBg = rowIndex % 2 === 0 ? 'bg-white' : 'bg-slate-50'
  // Whether this empty row has a selected name cell (and should show the hidden IME input)
  const isNameSelected = !isEditing && selectedCol === 'name'
  const hiddenInputRef = useRef<HTMLInputElement>(null)
  const isHiddenComposing = useRef(false)
  const [isComposing, setIsComposing] = useState(false)
  const [inputResetKey, setInputResetKey] = useState(0)

  // Reset stale isComposing state when this row is deselected.
  // If the user navigated away mid-composition (before compositionEnd fired),
  // isComposing would be stuck true, causing the hidden input to mount visible
  // (opacity: 1, white background) on the next selection.
  useEffect(() => {
    if (!isNameSelected) {
      setIsComposing(false)
    }
  }, [isNameSelected])

  // Focus the hidden input when the name cell becomes selected so IME events are
  // captured before the user presses any key (same mechanism as task row hidden inputs).
  // Depend on currentSelection (the parent's selectedEmptyRow object) — every
  // setSelectedEmptyRow({...}) creates a new reference so the effect re-fires on every
  // selection update (click, keyboard navigation, programmatic post-submit selection).
  useEffect(() => {
    if (isNameSelected) {
      const el = hiddenInputRef.current
      if (el) {
        el.style.pointerEvents = 'auto'
        el.focus({ preventScroll: true })
        el.style.pointerEvents = 'none'
      }
    }
  }, [currentSelection]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div
      className={`flex items-center border-b border-slate-200 ${baseRowBg} hover:bg-blue-50 transition-colors`}
      style={{ height: rowHeight }}
      onDoubleClick={onDoubleClick}
      onContextMenu={onContextMenu}
    >

      <div
        className="flex-shrink-0 flex items-center justify-center border-r border-slate-200"
        data-wbs-column
        style={{ width: 'var(--wbs-width, 36px)', height: '100%' }}
      >
        {/* Empty rows have no WBS number; show nothing in the row number cell */}
      </div>
      {columns.map((col) => {
        const isSelected = !isEditing && selectedCol === col
        const isEditingThisCell = col === 'name' && isEditing
        return (
          <div
            key={col}
            className={[
              'flex-shrink-0 flex items-center border-r border-slate-200 overflow-hidden cursor-default',
              isEditingThisCell
                ? 'ring-2 ring-inset ring-indigo-500 bg-white'
                : isSelected
                  ? 'ring-2 ring-inset ring-indigo-400 bg-indigo-50'
                  : 'hover:bg-indigo-50',
            ].join(' ')}
            style={{
              width: colWidths[col],
              height: '100%',
              paddingLeft: 8,
              paddingRight: 8,
              position: col === 'name' ? 'relative' : undefined,
            }}
            onClick={(e) => {
              e.stopPropagation()
              onCellClick(col)
            }}
          >
            {isEditingThisCell ? (
              <input
                autoFocus
                type="text"
                value={editValue}
                onChange={(e) => onEditValueChange(e.target.value)}
                onBlur={onCommit}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') { e.preventDefault(); onCancel(); return }
                  // IME変換確定直後のEnterはコミットしない（compositionend直後のEnter）
                  if (e.nativeEvent.isComposing) return
                  if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); onCommit(); return }
                }}
                onCompositionStart={onCompositionStart}
                onCompositionEnd={onCompositionEnd}
                className="w-full text-xs bg-transparent border-none outline-none"
                onClick={(e) => e.stopPropagation()}
              />
            ) : col === 'name' && isNameSelected ? (
              // Hidden input present while name cell is selected so IME composition
              // events are captured before the user presses any key.
              // This mirrors the hiddenInputMapRef mechanism used by task rows.
              <input
                data-grid-clipboard
                key={inputResetKey}
                ref={hiddenInputRef}
                defaultValue=""
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: '100%',
                  height: '100%',
                  opacity: isComposing ? 1 : 0,
                  border: 'none',
                  outline: 'none',
                  background: isComposing ? 'white' : 'transparent',
                  color: '#1e293b',
                  caretColor: isComposing ? '#1e293b' : 'transparent',
                  cursor: 'default',
                  fontSize: 'var(--gantt-panel-font-size, 12px)',
                  paddingLeft: isComposing ? '8px' : '0',
                  pointerEvents: 'none',
                }}
                tabIndex={-1}
                onCompositionStart={() => { isHiddenComposing.current = true; setIsComposing(true); onCompositionStart?.() }}
                onCompositionEnd={(e) => {
                  isHiddenComposing.current = false
                  setIsComposing(false)
                  onCompositionEnd?.()
                  if (e.data) onHiddenCompositionEnd?.(e.data)
                }}
                onChange={(e) => {
                  if (isHiddenComposing.current) return
                  // Non-IME direct input (e.g. ASCII): open edit mode with the typed char
                  const val = e.target.value
                  if (val) {
                    onHiddenCompositionEnd?.(val)
                  }
                  setInputResetKey((k) => k + 1)
                }}
                onKeyDown={(e) => {
                  // Prevent printable keys from bubbling to handleGridKeyDown
                  // (onChange already handles opening edit mode for these keys)
                  if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
                    e.stopPropagation()
                  }
                }}
              />
            ) : null}
          </div>
        )
      })}
    </div>
  )
}

// ─── GanttLeftPanel ───────────────────────────────────────────────────────────

// Flat list entry used for rendering: a phase header or a task row
type RowEntry =
  | { kind: 'task'; task: TaskWithBaseline; visualIndex: number; wbsNumber: string }

export function GanttLeftPanel({ scope = 'gantt', preserveRowOrder = false, collapseReadOnly, renderColumnActions, emptyMessage, cellTextStyles, onChangeCellTextStyles, dateStyle = 'yy/MM/dd', calendarStyle = DEFAULT_CALENDAR_STYLE, getDefaultInsertStartDate, collapsedPhaseIds, onTogglePhaseCollapse, appearanceReadOnly, separators, onAddSeparator, onChangeSeparator, onDeleteSeparator, columnMenuDisabled, tasks, rowHeight, columns, customColumns = [], permissions, pushCommand, onEditingChange, onChangeHierarchy, onSelectedRowsChange, containerWidth, onContentWidthLimitChange, members, outerScrollRef, onRowCountChange, timelinePanel, headerHeight = 56, onOpenAppearance }: GanttLeftPanelProps) {
  const locale = useLocale()
  const t = useT()
  const currentUserId = useProjectStore((s) => s.currentUserId)
  const currentProject = useProjectStore((s) => s.currentProject)
  const upsertTask = useTaskStore((s) => s.upsertTask)
  const upsertTasks = useTaskStore(s => s.upsertTasks)
  const removeTask = useTaskStore((s) => s.removeTask)
  const storeTasks = useTaskStore((s) => s.tasks)
  const phaseMap = useMemo(() => new Map(storeTasks.map((p) => [p.id, p.name])), [storeTasks])
  const phases = useTaskStore((s) => s.phases)
  const reorderTasks = useTaskStore((s) => s.reorderTasks)

  const storageKey = scope === 'sheet' ? 'sheet-column-widths' : LOCAL_STORAGE_COL_WIDTHS_KEY
  const collapseDisabled = collapseReadOnly ?? appearanceReadOnly
  // Column widths — loaded from localStorage so they survive page reloads
  const [colWidths, setColWidths, recordColWidths, initializeColWidths] = useProjectViewState<Record<string, number>>(scope === 'sheet' ? 'sheet-column-widths' : 'column-widths', { ...DEFAULT_COL_WIDTHS })
  const [nameWidth, setNameWidth, recordNameWidth, initializeNameWidth] = useProjectViewState<number | null>(scope === 'sheet' ? 'sheet-name-column-width' : 'name-column-width', null)
  const [colWidthsLoaded, setColWidthsLoaded] = useState(false)
  useEffect(() => {
    initializeColWidths(loadColWidths(storageKey))
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || '{}') as { name?: number }
      initializeNameWidth(typeof saved.name === 'number' && Number.isFinite(saved.name) && saved.name >= 40 ? saved.name : null)
    } catch { initializeNameWidth(null) }
    setColWidthsLoaded(true)
  }, [initializeColWidths, initializeNameWidth, storageKey])

  const [activeCell, setActiveCell] = useState<ActiveCell | null>(null)
  const [selectedCell, setSelectedCell] = useState<CellId | null>(null)
  const [editValue, setEditValue] = useState('')

  // Cell drag-selection state
  const [selectionAnchor, setSelectionAnchor] = useState<CellId | null>(null)
  const [selectionHead, setSelectionHead] = useState<CellId | null>(null)
  const isDraggingCellsRef = useRef(false)
  // WBS number column drag-selection (separate from cell drag)
  const isWbsDraggingRef = useRef(false)
  // Set when WBS onMouseDown fires to suppress the subsequent onClick (which would reset the drag selection)
  const suppressNextWbsClickRef = useRef(false)
  // Used for the TaskDetailModal (click on updated_at column)
  const [detailTaskId, setDetailTaskId] = useState<string | null>(null)
  const [pendingDurationConfirm, setPendingDurationConfirm] = useState<PendingDurationModeConfirm | null>(null)
  // Primary selected row (used for keyboard shortcuts when single selection)
  const [selectedRowId, setSelectedRowId] = useState<string | null>(null)
  // Full set of selected row IDs for multi-select
  const [selectedRowIds, setSelectedRowIds] = useState<Set<string>>(new Set())

  // ─── 隠しinput IME対応 ──────────────────────────────────────────────────────
  // IME合成中テキスト（未確定文字）
  const [compositionText, setCompositionText] = useState('')
  // 確定済み編集テキスト（合成中に表示用として追跡）
  const [confirmedText, setConfirmedText] = useState<string | undefined>(undefined)
  // 隠しinputのrefマップ: "taskId:col" → HTMLInputElement
  const hiddenInputMapRef = useRef<Map<string, HTMLInputElement>>(new Map())
  // IME合成中かどうか
  const isComposingRef = useRef(false)

  // Row-level clipboard for Excel-like Ctrl+C/Ctrl+X row copy/cut
  const [rowClipboard, setRowClipboard] = useState<{
    rows: TaskWithBaseline[]
    mode: 'copy' | 'cut'
  } | null>(null)

  // Cell-level deferred cut: source cells are faded until paste completes
  const [cellCutRect, setCellCutRect] = useState<{ rowIds: string[]; cols: GanttColKey[] } | null>(null)
  // Ref mirrors cellCutRect so async callbacks (handleCellPaste) always read the
  // latest value without relying on a potentially-stale useCallback closure.
  const cellCutRectRef = useRef<{ rowIds: string[]; cols: GanttColKey[] } | null>(null)

  // Context menu for task rows
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; taskId: string; insertTaskIds: string[]; insertRows: boolean; rect: { rowIds: string[]; cols: GanttColKey[] } } | null>(null)
  // Context menu for empty rows (shows "タスクを追加" only)
  const [emptyRowContextMenu, setEmptyRowContextMenu] = useState<{ x: number; y: number; rowIndex: number } | null>(null)

  // Phase 行選択
  // フェーズセル選択
  // Phase インライン編集
  // Phase コンテキストメニュー

  // Index of the empty row currently in edit mode (null = none)
  const [editingEmptyRowIndex, setEditingEmptyRowIndex] = useState<number | null>(null)
  const [emptyRowValue, setEmptyRowValue] = useState('')
  // Extra empty rows added by the "+ 10行追加" button
  const [extraEmptyRows, setExtraEmptyRows] = useProjectViewState(scope === 'sheet' ? 'sheet-empty-rows' : 'gantt-empty-rows', 0)
  // Text always wraps (no toggle)
  const wrapText = true
  // Selected empty row cell (single-click selection; paste origin)
  const [selectedEmptyRow, setSelectedEmptyRow] = useState<{ rowIndex: number; col: GanttColKey } | null>(null)
  // Ref so handleGridKeyDown can read the latest empty-row count without stale closures
  const emptyRowCountRef = useRef(0)
  // taskId that should receive name-cell autofocus after insert
  const [focusInsertedTaskId, setFocusInsertedTaskId] = useState<string | null>(null)

  // Ref to the focusable grid container so we can restore focus after cell selection
  const gridRef = useRef<HTMLDivElement>(null)

  const preOrderSnapshot = useRef<string[]>([])
  // Track commit-in-progress to prevent double-fire from blur+Enter
  const committingRef = useRef(false)
  // Refs so that mousedown handlers can read fresh edit state without stale closures
  const activeCellRef = useRef<ActiveCell | null>(null)

  // Notify parent whenever edit mode starts or stops so it can update its isEditing check
  useEffect(() => {
    onEditingChange(activeCell !== null)
  }, [activeCell, onEditingChange])

  // Notify parent whenever the primary selected row changes


  // selectedCellが名前列になったら隠しinputにフォーカスを当てる（IME対応）
  useEffect(() => {
    if (selectedCell && selectedCell.col === 'name' && !activeCell) {
      const key = `${selectedCell.taskId}:${selectedCell.col}`
      const input = hiddenInputMapRef.current.get(key)
      if (input) {
        input.value = ''
        // pointerEventsをnoneにしているのでフォーカスはプログラムから当てる
        input.style.pointerEvents = 'auto'
        input.focus({ preventScroll: true })
        input.style.pointerEvents = 'none'
      }
      // 合成状態をリセット
      setCompositionText('')
      setConfirmedText(undefined)
      isComposingRef.current = false
    }
  }, [selectedCell, activeCell])

  // pushCommand is provided by the parent (GanttChart) which owns the shared undo/redo stack
  const editValueRef = useRef('')
  const tasksRef = useRef<TaskWithBaseline[]>(tasks)

  // Refs for delete-related state so deleteRow always sees the latest values
  // without causing stale closures in the document keydown handler
  const selectedRowIdsRef = useRef<Set<string>>(new Set())
  const selectedRowIdRef = useRef<string | null>(null)
  const selectionRangeRef = useRef<Set<string> | null>(null)
  // Ref for displayedTaskIds so handleCellKeyDown can access it without ordering issues
  const displayedTaskIdsRef = useRef<string[]>([])

  // ─── Vendor column locking ────────────────────────────────────────────────────

  // Collect all phase IDs that have been assigned to at least one vendor member.
  // The vendor column cell for tasks in these phases is locked (non-clickable) for owner/editor roles.
  const vendorLockedPhaseIds = useMemo<Set<string>>(() => {
    if (!members) return new Set()
    const ids = new Set<string>()
    for (const m of members) {
      if (m.role === 'vendor' && m.vendor_phase_ids) {
        for (const phaseId of m.vendor_phase_ids) {
          ids.add(phaseId)
        }
      }
    }
    return ids
  }, [members])

  // ─── Phase grouping ──────────────────────────────────────────────────────────

  // Build a flat list of rows: phase headers interleaved with task rows.
  // Tasks with no phase go into an "未分類" group at the end.
  // Each entry carries a WBS number reflecting the phase/task hierarchy.
  const numberingTasks = useVisibleTasks(true)
  const rows: RowEntry[] = useMemo(() => {
    const wbs = buildTaskPanelWbs(numberingTasks)
    const ordered = preserveRowOrder ? tasks : collapsedRows(tasks, collapsedPhaseIds).map(row => row.task)
    return ordered.map((task, visualIndex) => ({
      kind: 'task' as const, task, visualIndex, wbsNumber: wbs.get(task.id) ?? '',
    }))
  }, [tasks, collapsedPhaseIds, numberingTasks, preserveRowOrder])
  const visibleRows = rows
  const renderedRows = useMemo(() => interleaveGanttSeparators(visibleRows, separators), [visibleRows, separators])
  const emptyCount = permissions?.role === 'owner' || permissions?.role === 'editor'
    ? Math.max((scope === 'sheet' ? 20 : MIN_GANTT_ROWS) - visibleRows.length, 0) + extraEmptyRows : 0
  useEffect(() => { onRowCountChange?.(renderedRows.length + emptyCount) }, [onRowCountChange, renderedRows.length, emptyCount])

  const handleToggleCollapse = (id: string) => {
    if (activeCell || collapseDisabled) return
    setSelectedCell(null)
    setSelectedRowId(id)
    setSelectedRowIds(new Set([id]))
    setSelectionAnchor(null)
    setSelectionHead(null)
    onTogglePhaseCollapse(id)
  }

  const detailTask = detailTaskId != null
    ? storeTasks.find((t) => t.id === detailTaskId) ?? null
    : null

  const showWbs = useUiStore(s => scope === 'sheet' ? s.showSheetWbs : s.showGanttWbs)
  const columnDrag = useRef<{ col: GanttColKey; startX: number; moved: boolean; target: GanttColKey | null } | null>(null)
  const suppressColumnClick = useRef(false)
  const [columnGhost, setColumnGhost] = useState<{ col: GanttColKey; x: number; y: number; line: { x: number; y: number; height: number } | null } | null>(null)
  useEffect(() => {
    const move = (event: MouseEvent) => {
      const drag = columnDrag.current
      if (!drag) return
      if (Math.abs(event.clientX - drag.startX) < 5 && !drag.moved) return
      drag.moved = true
      const header = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-gantt-header-col]')
      const target = columns.find(key => key === header?.dataset.ganttHeaderCol)
      drag.target = target && target !== 'name' && target !== drag.col ? target : null
      const rect = drag.target ? header?.getBoundingClientRect() : null
      setColumnGhost({ col: drag.col, x: toLayoutPixels(event.clientX + 14), y: toLayoutPixels(event.clientY + 14),
        line: rect ? { x: toLayoutPixels(columns.indexOf(drag.col) < columns.indexOf(drag.target!) ? rect.right : rect.left), y: toLayoutPixels(rect.top), height: toLayoutPixels(rect.height) } : null })
    }
    const finish = () => {
      const drag = columnDrag.current
      columnDrag.current = null
      setColumnGhost(null)
      if (!drag?.moved) return
      suppressColumnClick.current = true
      if (!drag.target || columnMenuDisabled) return
      const next = columns.filter(key => key !== drag.col)
      const destination = columns.indexOf(drag.target)
      next.splice(destination, 0, drag.col)
      if (scope === 'sheet') useUiStore.getState().setSheetColumns(next)
      else useUiStore.getState().setGanttColumns(next)
    }
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', finish)
    return () => {
      window.removeEventListener('mousemove', move)
      window.removeEventListener('mouseup', finish)
    }
  }, [columns, columnMenuDisabled, scope])
  const { width: wbsWidth, probe: wbsProbe, probeText: wbsProbeText } = useWbsColumnWidth(rows.map(row => row.wbsNumber))
  const ROW_NUM_WIDTH = showWbs ? wbsWidth : 0
  const MIN_NAME_WIDTH = 180

  // Dynamically compute name column width so the panel fills exactly `containerWidth`
  // (the drag-divider position). Other fixed columns keep their stored widths.
  const effectiveColWidths = useMemo<Record<string, number>>(() => {
    // A newly added column may be absent from persisted widths or live state
    // retained by Fast Refresh. Never let undefined/NaN reach layout arithmetic.
    const widths: Record<string, number> = { ...DEFAULT_COL_WIDTHS }
    for (const [key, saved] of Object.entries(colWidths)) {
      if ((key in DEFAULT_COL_WIDTHS || isCustomColKey(key)) && typeof saved === 'number' && Number.isFinite(saved) && saved >= 40) {
        widths[key] = saved
      }
    }
    for (const col of columns) {
      if (!(col in widths)) widths[col] = DEFAULT_CUSTOM_COL_WIDTH
      widths[col] = Math.max(widths[col], minimumColumnWidth(scope, col))
    }
    const otherWidth = columns
      .filter((c) => c !== 'name')
      .reduce((sum, c) => sum + (widths[c] ?? DEFAULT_CUSTOM_COL_WIDTH), 0)
    const available = containerWidth - ROW_NUM_WIDTH - otherWidth
    const dynamicNameWidth = Math.max(available, MIN_NAME_WIDTH)
    return { ...widths, name: nameWidth ?? dynamicNameWidth }
  }, [containerWidth, columns, colWidths, ROW_NUM_WIDTH, nameWidth, scope])

  const nameIndex = columns.indexOf('name')
  const nameInset = ROW_NUM_WIDTH + TASK_NAME_INSET + columns.slice(0, Math.max(0, nameIndex))
    .reduce((sum, key) => sum + (effectiveColWidths[key] ?? DEFAULT_CUSTOM_COL_WIDTH), 0)
  const totalWidth = ROW_NUM_WIDTH + columns.reduce((sum, key) => sum + (effectiveColWidths[key] ?? DEFAULT_CUSTOM_COL_WIDTH), 0)
  useLayoutEffect(() => {
    onContentWidthLimitChange?.(nameWidth === null && columns.includes('name') ? null : totalWidth)
  }, [nameWidth, columns, totalWidth, onContentWidthLimitChange])

  // Persist column widths to localStorage whenever they change.
  // The name column fills the panel until the user explicitly sizes it.
  useEffect(() => {
    if (!colWidthsLoaded) return
    const persisted: Record<string, number> = {}
    for (const key of Object.keys(colWidths)) {
      if (key !== 'name') persisted[key] = colWidths[key]
    }
    if (nameWidth !== null) persisted.name = nameWidth
    localStorage.setItem(storageKey, JSON.stringify(persisted))
  }, [colWidths, colWidthsLoaded, nameWidth, storageKey])

  // Column resize drag state
  const colResizingRef = useRef<{ col: GanttColKey; startX: number; startWidth: number; before: Record<string, number>; beforeName: number | null; moved: boolean } | null>(null)

  const handleColResizeMouseDown = useCallback((col: GanttColKey, e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (e.button !== 0 || e.detail > 1) return
    colResizingRef.current = { col, startX: e.clientX, startWidth: effectiveColWidths[col], before: colWidths, beforeName: nameWidth, moved: false }
  }, [effectiveColWidths, colWidths, nameWidth])

  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (!colResizingRef.current) return
      const { col, startX, startWidth } = colResizingRef.current
      const delta = toLayoutPixels(e.clientX - startX)
      if (!colResizingRef.current.moved && Math.abs(delta) < 3) return
      colResizingRef.current.moved = true
      const newWidth = Math.max(minimumColumnWidth(scope, col), startWidth + delta)
      if (col === 'name') setNameWidth(newWidth, false)
      else setColWidths((prev) => ({ ...prev, [col]: newWidth }), false)
    }
    const onMouseUp = () => {
      if (colResizingRef.current?.moved && colResizingRef.current.col === 'name') recordNameWidth(colResizingRef.current.beforeName, nameWidth)
      else if (colResizingRef.current?.moved) recordColWidths(colResizingRef.current.before, colWidths)
      colResizingRef.current = null
    }
    window.addEventListener('mousemove', onMouseMove)
    window.addEventListener('mouseup', onMouseUp)
    return () => {
      window.removeEventListener('mousemove', onMouseMove)
      window.removeEventListener('mouseup', onMouseUp)
    }
  }, [colWidths, recordColWidths, setColWidths, nameWidth, setNameWidth, recordNameWidth, scope])

  const canEditTask = useCallback((task: TaskWithBaseline): boolean => {
    if (!permissions) return false
    return canEditAssignedTask(permissions.role, currentUserId, task, storeTasks)
  }, [permissions, currentUserId, storeTasks])

  const selectCell = useCallback((task: TaskWithBaseline, col: GanttColKey) => {
    if (NON_EDITABLE_COLS.has(col)) return
    setSelectedCell({ taskId: task.id, col })
    // Keyboard events reach handleGridKeyDown only while the grid div has focus.
    // Restore focus here because onMouseDown called e.preventDefault(), which
    // suppressed the browser's default focus-transfer to the grid container.
    gridRef.current?.focus()
  }, [])

  // openCell: 編集モードを開始する（ダブルクリック / F2 / printable key 入力で呼ぶ）
  // fromKey=true のとき input の onFocus で全選択をスキップしてカーソルを末尾に置く
  const openCell = useCallback((task: TaskWithBaseline, col: GanttColKey, initialValue?: string, options?: { cursorAtEnd?: boolean }) => {
    if (!canEditTask(task) || NON_EDITABLE_COLS.has(col)) return
    const phaseValue = (col === 'progress' || col === 'delay_days') && task.children.length && collapsedPhaseIds.has(task.id) ? phaseProgressValue(storeTasks, task.id) : null
    if ((col === 'status' || col === 'start_date' || col === 'end_date' || col === 'duration' || col === 'progress' || col === 'delay_days') && task.children.length) {
      if ((col !== 'progress' && col !== 'delay_days') || phaseValue === null || !permissions || !phaseProgressTasks(storeTasks, task.id).every(row => canEditAssignedTask(permissions.role, currentUserId, row.task, storeTasks))) return
    }
    const fromKey = initialValue !== undefined || options?.cursorAtEnd === true
    setSelectedCell(null)
    setSelectionAnchor(null)
    setSelectionHead(null)
    setActiveCell({ taskId: task.id, col, fromKey })
    setEditValue(initialValue !== undefined ? initialValue : phaseValue !== null ? col === 'delay_days' ? String(phaseDelayValue(storeTasks, task.id) ?? '') : String(phaseValue) : getRawValue(task, col, calendarStyle))
  }, [canEditTask, collapsedPhaseIds, storeTasks, permissions, currentUserId, calendarStyle])

  // ─── 隠しinput ハンドラ（名前列IME対応）────────────────────────────────────

  const handleHiddenInputRef = useCallback((el: HTMLInputElement | null, taskId: string, col: GanttColKey) => {
    const key = `${taskId}:${col}`
    if (el) {
      hiddenInputMapRef.current.set(key, el)
    } else {
      hiddenInputMapRef.current.delete(key)
    }
  }, [])

  const handleHiddenInputCompositionStart = useCallback((_taskId: string, _col: GanttColKey) => {
    isComposingRef.current = true
    // 合成開始: 上書きモードのため confirmedText を空にリセット
    setConfirmedText('')
  }, [])

  const handleHiddenInputCompositionUpdate = useCallback((_taskId: string, _col: GanttColKey, text: string) => {
    setCompositionText(text)
  }, [])

  const handleHiddenInputCompositionEnd = useCallback((taskId: string, col: GanttColKey, text: string) => {
    isComposingRef.current = false
    setCompositionText('')
    if (!text) return
    // 合成が確定したら編集モードを開始し、確定テキストのみで上書きする
    const task = tasksRef.current.find((t) => t.id === taskId)
    if (!task || !canEditTask(task)) return
    const newValue = text
    // 隠しinputの値をリセット
    const key = `${taskId}:${col}`
    const input = hiddenInputMapRef.current.get(key)
    if (input) input.value = ''
    setConfirmedText(undefined)
    openCell(task, col, newValue)
  }, [canEditTask, openCell])

  const handleHiddenInputChange = useCallback((taskId: string, col: GanttColKey, value: string) => {
    // IME合成中でない場合（英数字直接入力）: 編集モードを開始
    if (isComposingRef.current) return
    if (!value) return
    const task = tasksRef.current.find((t) => t.id === taskId)
    if (!task || !canEditTask(task)) return
    // 隠しinputの値をリセット
    const key = `${taskId}:${col}`
    const input = hiddenInputMapRef.current.get(key)
    if (input) input.value = ''
    openCell(task, col, value)
  }, [canEditTask, openCell])

  const handleHiddenInputKeyDown = useCallback((e: React.KeyboardEvent<HTMLInputElement>, _taskId: string, _col: GanttColKey) => {
    // IME合成中は何もしない（合成イベントで処理）
    if (e.nativeEvent.isComposing || isComposingRef.current) {
      e.stopPropagation()
      return
    }

    const isMod = e.ctrlKey || e.metaKey

    // 印字可能文字（修飾なし）: handleGridKeyDownが処理するようにバブルさせる
    // ただし、バブルするとhandleGridKeyDownのprintableキー処理で openCell が呼ばれる
    // → ここでは何もしない（stopPropagationしない）
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      // バブルをストップして自分でopenCellを呼ぶ（onChange経由で処理される）
      // onChangeがfireするので、ここでは特に何もしない
      // ただしgridKeyDownへのバブルは防ぐ
      e.stopPropagation()
      return
    }

    // Preserve native clipboard events and let shared history handle Undo/Redo
    // while this invisible input owns the selected cell's focus.
    if (isMod && ['c', 'x', 'v', 'z', 'y'].includes(e.key.toLowerCase())) return

    // 矢印/Tab/Enter/Escape/Delete等はgridへ委譲
    const delegateKeys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'Enter', 'Escape', 'Delete', 'Backspace', 'F2', 'PageUp', 'PageDown']
    if (delegateKeys.includes(e.key) || (isMod && (e.key === 'c' || e.key === 'x' || e.key === 'v'))) {
      // バブルをストップしてからgridElに直接ディスパッチ（二重発火を防ぐ）
      e.stopPropagation()
      e.preventDefault()
      const gridEl = gridRef.current
      if (gridEl) {
        gridEl.focus({ preventScroll: true })
        const syntheticEvent = new KeyboardEvent('keydown', {
          key: e.key,
          ctrlKey: e.ctrlKey,
          metaKey: e.metaKey,
          shiftKey: e.shiftKey,
          altKey: e.altKey,
          bubbles: true,
          cancelable: true,
        })
        gridEl.dispatchEvent(syntheticEvent)
      }
      return
    }

    // その他のキーはバブルを止めるだけ
    e.stopPropagation()
  }, [])

  const handleHiddenInputBlur = useCallback((_taskId: string, _col: GanttColKey) => {
    // 合成中のblurは無視（IMEウィンドウが原因）
    if (isComposingRef.current) return
    // blurしてもselectedCellは維持（grid focusが移っただけ）
    setCompositionText('')
    setConfirmedText(undefined)
  }, [])

  // commitEditWithValues: core save logic that reads cell + value from explicit arguments
  // so it can be called from both the state-based commitEdit and the ref-based path.
  const commitEditWithValues = useCallback(async (
    cell: ActiveCell,
    currentValue: string,
    task: TaskWithBaseline,
  ) => {
    const latestRows = useTaskStore.getState().tasks
    if ((cell.col === 'progress' || cell.col === 'delay_days') && latestRows.some(row => row.parent_task_id === task.id)) {
      if (committingRef.current) return
      committingRef.current = true
      setActiveCell(null)
      onEditingChange(false)
      try {
        const state = useProjectStore.getState()
        const permissions = state.permissions
        const parent = latestRows.find(row => row.id === task.id)
        const rows = phaseProgressTasks(latestRows, task.id)
        if (!collapsedPhaseIds.has(task.id) || !permissions || !parent || !rows.length) throw new Error('配下の通常タスクすべての期間と編集権限を確認してください。')
        if (![parent, ...rows.map(row => row.task)].every(row => canEditAssignedTask(permissions.role, state.currentUserId, row, latestRows))) throw new Error('配下の通常タスクすべての編集権限が必要です。')
        if (cell.col === 'delay_days') {
          const delay = parseDelayDays(currentValue)
          if (delay === undefined) throw new Error('遅延日数は整数で入力してください。')
          await patchTasks(planPhaseDelay(latestRows, task.id, delay))
        } else {
          if (!currentValue.trim()) return
          await patchTasks(planPhaseProgress(latestRows, task.id, Number(currentValue)))
        }
      } catch (error) { window.alert(error instanceof Error ? error.message : '進捗を更新できませんでした。') }
      finally { committingRef.current = false }
      return
    }
    if ((cell.col === 'status' || cell.col === 'start_date' || cell.col === 'end_date' || cell.col === 'duration' || cell.col === 'progress' || cell.col === 'delay_days') && useTaskStore.getState().tasks.some(t => t.parent_task_id === task.id)) return
    const latestTask = useTaskStore.getState().tasks.find(t => t.id === task.id)
    const projectState = useProjectStore.getState()
    if (!latestTask || !projectState.permissions || !canEditAssignedTask(
      projectState.permissions.role, projectState.currentUserId, latestTask, useTaskStore.getState().tasks,
    )) {
      setActiveCell(null)
      onEditingChange(false)
      return
    }
    if (committingRef.current) return
    committingRef.current = true

    const { taskId, col: field } = cell
    setActiveCell(null)
    onEditingChange(false)  // Synchronous notification, don't wait for useEffect

    type PatchPayload = {
      id: string
      version: number
      name?: string
      is_side_task?: boolean
      status?: TaskStatus
      start_date?: string | null
      end_date?: string | null
      duration_mode?: DurationMode
      delay_days?: number | null
      progress?: number
      custom_fields?: Record<string, string>
    }
    const persistTaskPatch = async (
      targetTask: TaskWithBaseline,
      patch: PatchPayload,
      undoField: GanttColKey,
      undoBefore: string | number | null,
      undoAfter: string | number | null,
    ) => {
      pushCommand({ taskId: targetTask.id, field: undoField, before: undoBefore, after: undoAfter })
      upsertTask({ ...targetTask, ...patch } as Task)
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
          upsertTask(targetTask as Task)
          console.error('Failed to save task')
        }
      } catch (err) {
        upsertTask(targetTask as Task)
        console.error('Failed to save task:', err)
      }
    }
    const payload: PatchPayload = { id: taskId, version: task.version }
    let beforeValue: string | number | null = null
    let afterValue: string | number | null = null

    if (field === 'name') {
      const trimmed = currentValue.trim()
      if (trimmed) {
        beforeValue = task.name
        afterValue = trimmed
        try { Object.assign(payload, sideTaskInput({ name: trimmed })) }
        catch (error) { committingRef.current = false; window.alert(error instanceof Error ? error.message : '入力内容を確認してください。'); return }
      }
    } else if (field === 'status') {
      const parsed = parseTaskStatus(currentValue)
      if (parsed && parsed !== task.status) {
        beforeValue = task.status
        afterValue = parsed
        payload.status = parsed
      }
    } else if (field === 'start_date') {
      const normalized = currentValue ? normalizeDateInput(currentValue) : ''
      // Reject if start_date would be after task's existing end_date
      if (normalized && task.end_date && normalized > task.end_date) {
        committingRef.current = false
        return
      }
      const nextStart = normalized || null
      if (nextStart === task.start_date) {
        committingRef.current = false
        return
      }
      if (resolvedDurationMode(task) === 'working' && nextStart && task.end_date) {
        const origW = Math.max(1, computeWorkingDuration(task.start_date, task.end_date, calendarStyle) ?? 1)
        const nextCalendarDays = computeCalendarDuration(nextStart, task.end_date) ?? 1
        const nextWorkingDays = Math.max(1, computeWorkingDuration(nextStart, task.end_date, calendarStyle) ?? 1)
        const snappedStart = nextWorkingDayOnOrAfter(nextStart, calendarStyle)
        const adjustedEnd = endDateForWorkingDuration(snappedStart, origW, calendarStyle)
        committingRef.current = false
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
            void persistTaskPatch(task, { id: taskId, version: task.version, start_date: nextStart, duration_mode: 'calendar' }, 'start_date', task.start_date, nextStart)
          },
          onChooseWorkingNew: () => {
            setPendingDurationConfirm(null)
            void persistTaskPatch(task, { id: taskId, version: task.version, start_date: nextStart, duration_mode: 'working' }, 'start_date', task.start_date, nextStart)
          },
          ...(adjustedEnd !== task.end_date ? {
            onChooseWorkingKeepEnd: () => {
              setPendingDurationConfirm(null)
              void persistTaskPatch(task, { id: taskId, version: task.version, start_date: snappedStart, end_date: adjustedEnd, duration_mode: 'working' }, 'start_date', task.start_date, snappedStart)
            },
          } : {}),
          onCancel: () => setPendingDurationConfirm(null),
        })
        return
      }
      beforeValue = task.start_date
      afterValue = nextStart
      payload.start_date = nextStart
    } else if (field === 'end_date') {
      const normalized = currentValue ? normalizeDateInput(currentValue) : ''
      // Reject if end_date would be before task's existing start_date
      if (normalized && task.start_date && normalized < task.start_date) {
        committingRef.current = false
        return
      }
      const nextEnd = normalized || null
      if (nextEnd === task.end_date) {
        committingRef.current = false
        return
      }
      if (resolvedDurationMode(task) === 'working' && task.start_date && nextEnd) {
        const origW = Math.max(1, computeWorkingDuration(task.start_date, task.end_date, calendarStyle) ?? 1)
        const nextCalendarDays = computeCalendarDuration(task.start_date, nextEnd) ?? 1
        const nextWorkingDays = Math.max(1, computeWorkingDuration(task.start_date, nextEnd, calendarStyle) ?? 1)
        committingRef.current = false
        setPendingDurationConfirm({
          taskName: task.name,
          originalWorkingDays: origW,
          nextStart: task.start_date,
          nextEnd,
          nextCalendarDays,
          nextWorkingDays,
          onChooseCalendar: () => {
            setPendingDurationConfirm(null)
            void persistTaskPatch(task, { id: taskId, version: task.version, end_date: nextEnd, duration_mode: 'calendar' }, 'end_date', task.end_date, nextEnd)
          },
          onChooseWorkingNew: () => {
            setPendingDurationConfirm(null)
            void persistTaskPatch(task, { id: taskId, version: task.version, end_date: nextEnd, duration_mode: 'working' }, 'end_date', task.end_date, nextEnd)
          },
          onCancel: () => setPendingDurationConfirm(null),
        })
        return
      }
      beforeValue = task.end_date
      afterValue = nextEnd
      payload.end_date = nextEnd
    } else if (field === 'duration') {
      const parsed = parseDurationExpression(currentValue)
      if (parsed !== null) {
        const resolved = resolveDurationEditDates({
          kind: parsed.mode === 'working' ? 'w' : 'c',
          days: parsed.days,
          currentStart: task.start_date,
          currentEnd: task.end_date,
          defaultAnchorDate: getDefaultInsertStartDate?.() ?? tokyoTodayIso(),
          calendarStyle,
        })
        if (
          resolved.start_date !== task.start_date
          || resolved.end_date !== task.end_date
          || parsed.mode !== resolvedDurationMode(task)
        ) {
          beforeValue = getRawValue(task, field, calendarStyle)
          afterValue = parsed.mode === 'working' ? `${parsed.days}wd` : String(parsed.days)
          payload.start_date = resolved.start_date
          payload.end_date = resolved.end_date
          payload.duration_mode = parsed.mode
        }
      }
    } else if (field === 'delay_days') {
      const value = parseDelayDays(currentValue)
      if (value !== undefined) {
        beforeValue = task.delay_days ?? null
        afterValue = value
        payload.delay_days = value
      }
    } else if (field === 'progress') {
      const n = parseInt(currentValue, 10)
      if (!isNaN(n)) {
        beforeValue = task.progress
        afterValue = Math.min(100, Math.max(0, n))
        payload.progress = afterValue
      }
    } else if (isCustomColKey(field)) {
      const normalized = currentValue.slice(0, MAX_CUSTOM_FIELD_VALUE_LENGTH)
      const current = getRawValue(task, field)
      if (normalized !== current) {
        beforeValue = current
        afterValue = normalized
        payload.custom_fields = updateTaskCustomField(task.custom_fields, field, normalized)
      }
    }

    if (Object.keys(payload).length <= 2) {
      committingRef.current = false
      return
    }

    try {
      await persistTaskPatch(task, payload, field, beforeValue, afterValue)
    } finally {
      committingRef.current = false
    }
  }, [upsertTask, pushCommand, onEditingChange, collapsedPhaseIds, calendarStyle, getDefaultInsertStartDate])

  const commitEdit = useCallback((task: TaskWithBaseline): Promise<void> => {
    if (!activeCell) return Promise.resolve()
    return commitEditWithValues(activeCell, editValue, task)
  }, [activeCell, editValue, commitEditWithValues])

  // Called when the user picks a date via the calendar icon on a selected date cell
  const handleDatePickerCommit = useCallback((task: TaskWithBaseline, col: 'start_date' | 'end_date', dateVal: string) => {
    const fakeCell: ActiveCell = { taskId: task.id, col, fromKey: false }
    void commitEditWithValues(fakeCell, dateVal, task)
  }, [commitEditWithValues])

  const handleStatusCommit = useCallback((task: TaskWithBaseline, status: TaskStatus) => {
    const fakeCell: ActiveCell = { taskId: task.id, col: 'status', fromKey: false }
    void commitEditWithValues(fakeCell, status, task)
  }, [commitEditWithValues])

  const cancelEdit = useCallback(() => {
    // 編集キャンセル後は選択状態（ハイライト）に戻す
    if (activeCell) setSelectedCell(activeCell)
    setActiveCell(null)
    onEditingChange(false)
    setEditValue('')
    committingRef.current = false
  }, [activeCell, onEditingChange])

  // Navigate to adjacent cell on Tab/Enter
  const handleCellKeyDown = useCallback((
    e: React.KeyboardEvent,
    task: TaskWithBaseline,
    col: GanttColKey,
  ) => {
    if (e.key !== 'Tab' && e.key !== 'Enter') return

    // IMEの変換確定（compositionend直後のEnter）はセル移動しない
    if (e.key === 'Enter' && e.nativeEvent.isComposing) return

    e.preventDefault()

    if (e.key === 'Tab') {
      // e.preventDefault() でフォーカス移動を止めているため blur は発火しない。
      // Enter と同様に明示的にコミットしてから移動する（保存を待たずに即移動）。
      // これをしないと openCell で別セルを開いた瞬間に入力値が保存されず消える。
      void commitEdit(task)
      const editableCols = columns.filter((c) => !NON_EDITABLE_COLS.has(c))
      const colIdx = editableCols.indexOf(col)
      const backward = e.shiftKey

      if (backward) {
        if (colIdx > 0) {
          const nextCol = editableCols[colIdx - 1]
          // Delay so blur fires first
          setTimeout(() => openCell(task, nextCol), 0)
        } else {
          const orderedIds = displayedTaskIdsRef.current
          const taskIdx = orderedIds.indexOf(task.id)
          if (taskIdx > 0) {
            const prevTaskId = orderedIds[taskIdx - 1]
            const prevTask = tasks.find((t) => t.id === prevTaskId)
            const lastCol = editableCols[editableCols.length - 1]
            if (prevTask) setTimeout(() => openCell(prevTask, lastCol), 0)
          }
        }
      } else {
        if (colIdx < editableCols.length - 1) {
          const nextCol = editableCols[colIdx + 1]
          setTimeout(() => openCell(task, nextCol), 0)
        } else {
          const orderedIds = displayedTaskIdsRef.current
          const taskIdx = orderedIds.indexOf(task.id)
          if (taskIdx < orderedIds.length - 1) {
            const nextTaskId = orderedIds[taskIdx + 1]
            const nextTask = tasks.find((t) => t.id === nextTaskId)
            if (nextTask) setTimeout(() => openCell(nextTask, editableCols[0]), 0)
          } else {
            // Move to the first empty row and open it for editing
            setTimeout(() => {
              setEditingEmptyRowIndex(0)
              setEmptyRowValue('')
            }, 0)
          }
        }
      }
    } else {
      // Enter: commit then move to same column next row (選択状態のみ・編集モードには入らない)
      // 保存（fetch）の完了は待たず、オプティミスティック更新済みのUIに対して即座にフォーカス移動する。
      void commitEdit(task)
      const orderedIds = displayedTaskIdsRef.current
      const taskIdx = orderedIds.indexOf(task.id)
      if (taskIdx < orderedIds.length - 1) {
        const nextTaskId = orderedIds[taskIdx + 1]
        const nextTask = tasks.find((t) => t.id === nextTaskId)
        if (nextTask) {
          setSelectedCell({ taskId: nextTask.id, col })
          setSelectedRowId(nextTask.id)
          setSelectedRowIds(new Set([nextTask.id]))
          gridRef.current?.focus()
        }
      } else {
        // Last task: move to first empty row in selected state (not edit mode),
        // mirroring the behavior of Enter from a selected (non-editing) task.
        const editableCols = columns.filter((c) => !NON_EDITABLE_COLS.has(c))
        setSelectedCell(null)
        setSelectedRowId(null)
        setSelectedRowIds(new Set())
        setSelectedEmptyRow({ rowIndex: 0, col: NON_EDITABLE_COLS.has(col) ? (editableCols[0] ?? 'name') : col })
        gridRef.current?.focus()
      }
    }
  }, [columns, tasks, openCell, commitEdit])

  const submitEmptyRow = useCallback(async () => {
    if (committingRef.current) return
    committingRef.current = true

    let draft: { name: string; is_side_task?: boolean }
    try { draft = sideTaskInput({ name: emptyRowValue.trim() }) }
    catch (error) { committingRef.current = false; window.alert(error instanceof Error ? error.message : '入力内容を確認してください。'); return }
    const trimmed = draft.name
    setEditingEmptyRowIndex(null)
    setEmptyRowValue('')
    // Clear immediately to prevent ghost hidden input during the async fetch
    setSelectedEmptyRow(null)

    if (!trimmed || !currentProject) {
      committingRef.current = false
      return
    }

    const lastPhase = phases.length > 0
      ? [...phases].sort((a, b) => a.display_order - b.display_order).at(-1)
      : null
    const lastPhaseId = lastPhase?.id ?? null

    // Optimistic update: add a temporary task immediately so the UI responds without waiting for the API
    const tempId = crypto.randomUUID()
    const now = new Date().toISOString()
    const tempTask: Task = {
      id: tempId,
      project_id: currentProject.id,
      phase_id: lastPhaseId,
      parent_task_id: null,
      ...draft,
      description: null,
      assignee_id: null,
      vendor_id: null,
      start_date: null,
      end_date: null,
      progress: 0,
      status: 'not_started',
      display_order: storeTasks.length,
      dependencies: [],
      version: 1,
      updated_by: null,
      created_at: now,
      updated_at: now,
    }
    upsertTask(tempTask)
    // Move selection to the next empty row immediately (optimistic navigation),
    // before the API call completes.
    setSelectedEmptyRow({ rowIndex: 0, col: 'name' })
    setExtraEmptyRows((n) => n + 1)
    gridRef.current?.focus()

    try {
      const res = await taskRequest('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: tempId,
          project_id: currentProject.id,
          phase_id: lastPhaseId,
          ...draft,
          status: 'not_started',
          progress: 0,
          display_order: storeTasks.length,
        }),
      })

      if (!res.ok) {
        const json = await res.json() as { error?: string }
        console.error('Failed to create task:', json.error)
        removeTask(tempId)
        committingRef.current = false
        return
      }

      const json = await res.json() as { data: Task }
      // Replace the temp task with the real one from the server
      const realId = json.data.id
      if (realId !== tempId) removeTask(tempId)
      upsertTask(json.data)
      // Migrate any selection that still references the optimistic temp id to the
      // real server id. Otherwise, once the temp row is removed above, the selected
      // cell (selectedCell.taskId === tempId) no longer matches any rendered row,
      // so the selection frame (isSelected_ in TaskRow) silently disappears — even
      // though the cell content the user just cleared with Delete looks correct.
      // This is why the frame vanishes after Delete on a freshly-created task while
      // the create request is still in flight (i.e. before the id swap completes).
      if (realId !== tempId) {
        setSelectedCell((prev) => (prev?.taskId === tempId ? { ...prev, taskId: realId } : prev))
        setSelectedRowId((prev) => (prev === tempId ? realId : prev))
        setSelectedRowIds((prev) =>
          prev.has(tempId)
            ? new Set([...prev].map((id) => (id === tempId ? realId : id)))
            : prev,
        )
        setSelectionAnchor((prev) => (prev?.taskId === tempId ? { ...prev, taskId: realId } : prev))
        setSelectionHead((prev) => (prev?.taskId === tempId ? { ...prev, taskId: realId } : prev))
      }
      committingRef.current = false
    } catch (err) {
      console.error('Failed to create task:', err)
      removeTask(tempId)
      committingRef.current = false
    }
  }, [emptyRowValue, currentProject, phases, storeTasks.length, upsertTask, removeTask, editingEmptyRowIndex])

  const cancelEmptyRow = useCallback(() => {
    setEditingEmptyRowIndex(null)
    setEmptyRowValue('')
    committingRef.current = false
  }, [])

  // ─── Row selection ───────────────────────────────────────────────────────────

  // Ordered list of task IDs as displayed (for shift-range selection)
  const displayedTaskIds = useMemo(
    () =>
      rows
        .filter((r): r is Extract<RowEntry, { kind: 'task' }> => r.kind === 'task')
        .map((r) => r.task.id),
    [rows]
  )
  const sheetRowKey = scope === 'sheet' ? displayedTaskIds.join(',') : ''
  const [previousSheetRowKey, setPreviousSheetRowKey] = useState(sheetRowKey)
  if (sheetRowKey !== previousSheetRowKey) {
    setPreviousSheetRowKey(sheetRowKey)
    const shown = new Set(displayedTaskIds)
    if ((selectedCell && !shown.has(selectedCell.taskId)) ||
      (selectedRowId && !shown.has(selectedRowId)) ||
      [...selectedRowIds].some(id => !shown.has(id)) ||
      (selectionAnchor && selectionHead)) {
      setSelectedCell(null)
      setSelectedRowId(null)
      setSelectedRowIds(new Set())
      setSelectionAnchor(null)
      setSelectionHead(null)
    }
  }
  // Keep ref in sync so handleCellKeyDown always reads the latest displayed order
  displayedTaskIdsRef.current = displayedTaskIds

  const handleRowSelect = useCallback((taskId: string, e: React.MouseEvent) => {
    const isMod = e.ctrlKey || e.metaKey

    // Clicking any task row clears phase cell selection and the empty-row highlight
    setSelectedEmptyRow(null)

    if (e.shiftKey && selectedRowId) {
      // Range selection: select all tasks between anchor and current
      const anchorIdx = displayedTaskIds.indexOf(selectedRowId)
      const currentIdx = displayedTaskIds.indexOf(taskId)
      if (anchorIdx !== -1 && currentIdx !== -1) {
        const lo = Math.min(anchorIdx, currentIdx)
        const hi = Math.max(anchorIdx, currentIdx)
        const rangeIds = displayedTaskIds.slice(lo, hi + 1)
        setSelectedRowIds(new Set(rangeIds))
        // Keep anchor as primary selected row
        // Focus the grid so keyboard shortcuts (e.g. Cmd+Delete) work immediately
        gridRef.current?.focus()
        return
      }
    }

    if (isMod) {
      // Toggle the clicked task in the selection set
      setSelectedRowIds((prev) => {
        const next = new Set(prev)
        if (next.has(taskId)) {
          next.delete(taskId)
        } else {
          next.add(taskId)
        }
        return next
      })
      setSelectedRowId(taskId)
      // Focus the grid so keyboard shortcuts (e.g. Cmd+Delete) work immediately
      gridRef.current?.focus()
      return
    }

    // Plain click: single selection
    setSelectedRowId(taskId)
    setSelectedRowIds(new Set([taskId]))
    gridRef.current?.focus()
  }, [selectedRowId, displayedTaskIds])

  // ─── WBS number click: select entire row(s) ─────────────────────────────────

  // Click on a task's WBS number cell → select the full row (anchor=first col, head=last col).
  // Shift+click extends the row range. Cmd+click extends range to include the clicked row.
  // Note: onMouseDown on the WBS cell sets suppressNextWbsClickRef to prevent this from
  // running after a drag (where the drag selection should be preserved).
  const handleTaskWbsClick = useCallback((taskId: string, e: React.MouseEvent) => {
    if (suppressNextWbsClickRef.current) {
      suppressNextWbsClickRef.current = false
      return
    }
    const editableCols_ = columns.filter((c) => !NON_EDITABLE_COLS.has(c))
    if (editableCols_.length === 0) return

    const firstCol = editableCols_[0]
    const lastCol = editableCols_[editableCols_.length - 1]
    const isMod = e.ctrlKey || e.metaKey

    setSelectedEmptyRow(null)
    setActiveCell(null)

    if (e.shiftKey && selectedRowId) {
      // Extend row range selection (keep anchor row, update head row)
      const anchorIdx = displayedTaskIds.indexOf(selectedRowId)
      const currentIdx = displayedTaskIds.indexOf(taskId)
      if (anchorIdx !== -1 && currentIdx !== -1) {
        const lo = Math.min(anchorIdx, currentIdx)
        const hi = Math.max(anchorIdx, currentIdx)
        const rangeIds = displayedTaskIds.slice(lo, hi + 1)
        setSelectedRowIds(new Set(rangeIds))
        // Also set cell-level selection range so Cmd+C/X works on the full rows
        setSelectionAnchor({ taskId: displayedTaskIds[lo], col: firstCol })
        setSelectionHead({ taskId: displayedTaskIds[hi], col: lastCol })
        setSelectedCell(null)
        gridRef.current?.focus()
        return
      }
    }

    if (isMod) {
      // Toggle individual row in selectedRowIds (flyover multi-select)
      setSelectedRowIds((prev) => {
        const next = new Set(prev)
        if (next.has(taskId)) {
          next.delete(taskId)
        } else {
          next.add(taskId)
        }
        return next
      })
      setSelectedRowId(taskId)
      setSelectionAnchor(null)
      setSelectionHead(null)
      setSelectedCell(null)
      gridRef.current?.focus()
      return
    }

    // Plain click: select this single row in full (cell range = all editable cols)
    setSelectedRowId(taskId)
    setSelectedRowIds(new Set([taskId]))
    setSelectionAnchor({ taskId, col: firstCol })
    setSelectionHead({ taskId, col: lastCol })
    setSelectedCell(null)
    gridRef.current?.focus()
  }, [columns, selectedRowId, displayedTaskIds])

  // Click on a phase's WBS number cell → select all tasks in that phase.
  // ─── WBS drag-selection ──────────────────────────────────────────────────────

  const handleWbsMouseDown = useCallback((taskId: string, e: React.MouseEvent) => {
    if (e.button !== 0) return
    e.preventDefault()
    // Suppress the onClick that fires after mousedown on the same element
    suppressNextWbsClickRef.current = true
    const editableCols_ = columns.filter((c) => !NON_EDITABLE_COLS.has(c))
    if (editableCols_.length === 0) return
    const firstCol = editableCols_[0]
    const lastCol = editableCols_[editableCols_.length - 1]
    const isMod = e.ctrlKey || e.metaKey

    setSelectedEmptyRow(null)
    setActiveCell(null)
    setSelectedCell(null)

    if (e.shiftKey) {
      // Shift+mousedown: extend selection from the current anchor row
      const currentAnchorId = selectionAnchorRef.current?.taskId ?? selectedRowIdRef.current
      if (currentAnchorId) {
        const anchorIdx = displayedTaskIds.indexOf(currentAnchorId)
        const currentIdx = displayedTaskIds.indexOf(taskId)
        if (anchorIdx !== -1 && currentIdx !== -1) {
          const lo = Math.min(anchorIdx, currentIdx)
          const hi = Math.max(anchorIdx, currentIdx)
          setSelectedRowIds(new Set(displayedTaskIds.slice(lo, hi + 1)))
          setSelectionHead({ taskId: displayedTaskIds[hi], col: lastCol })
          gridRef.current?.focus()
          return
        }
      }
    }

    if (isMod) {
      // Cmd+mousedown: extend range from existing anchor to this row
      const currentAnchorId = selectionAnchorRef.current?.taskId ?? selectedRowIdRef.current
      if (currentAnchorId) {
        const anchorIdx = displayedTaskIds.indexOf(currentAnchorId)
        const currentIdx = displayedTaskIds.indexOf(taskId)
        if (anchorIdx !== -1 && currentIdx !== -1) {
          const lo = Math.min(anchorIdx, currentIdx)
          const hi = Math.max(anchorIdx, currentIdx)
          setSelectedRowIds(new Set(displayedTaskIds.slice(lo, hi + 1)))
          setSelectionAnchor({ taskId: displayedTaskIds[lo], col: firstCol })
          setSelectionHead({ taskId: displayedTaskIds[hi], col: lastCol })
          gridRef.current?.focus()
          return
        }
      }
    }

    // Plain mousedown: start drag from this row
    isWbsDraggingRef.current = true
    setSelectedRowId(taskId)
    setSelectedRowIds(new Set([taskId]))
    setSelectionAnchor({ taskId, col: firstCol })
    setSelectionHead({ taskId, col: lastCol })
    gridRef.current?.focus()
  }, [columns, displayedTaskIds])

  const handleWbsMouseEnter = useCallback((taskId: string) => {
    if (!isWbsDraggingRef.current) return
    const editableCols_ = columns.filter((c) => !NON_EDITABLE_COLS.has(c))
    if (editableCols_.length === 0) return
    const lastCol = editableCols_[editableCols_.length - 1]
    setSelectionHead({ taskId, col: lastCol })

    // Extend row-level highlight as the drag passes through rows
    const idx = displayedTaskIds.indexOf(taskId)
    if (idx === -1) return
    const anchorId = selectionAnchorRef.current?.taskId
    const anchorIdx = anchorId ? displayedTaskIds.indexOf(anchorId) : -1
    if (anchorIdx === -1) return
    const lo = Math.min(anchorIdx, idx)
    const hi = Math.max(anchorIdx, idx)
    setSelectedRowIds(new Set(displayedTaskIds.slice(lo, hi + 1)))
  }, [columns, displayedTaskIds])

  // ─── Cell drag-selection ─────────────────────────────────────────────────────

  // Ordered list of editable columns as displayed
  const editableCols = useMemo(
    () => columns.filter((c) => !NON_EDITABLE_COLS.has(c)),
    [columns]
  )

  // Compute the set of cell keys covered by the current anchor↔head rectangle
  const selectionRange: Set<string> | null = useMemo(() => {
    if (!selectionAnchor || !selectionHead) return null
    const taskIds = displayedTaskIds
    const anchorRowIdx = taskIds.indexOf(selectionAnchor.taskId)
    const headRowIdx = taskIds.indexOf(selectionHead.taskId)
    const anchorColIdx = editableCols.indexOf(selectionAnchor.col)
    const headColIdx = editableCols.indexOf(selectionHead.col)
    if (anchorRowIdx === -1 || headRowIdx === -1 || anchorColIdx === -1 || headColIdx === -1) return null

    const rowLo = Math.min(anchorRowIdx, headRowIdx)
    const rowHi = Math.max(anchorRowIdx, headRowIdx)
    const colLo = Math.min(anchorColIdx, headColIdx)
    const colHi = Math.max(anchorColIdx, headColIdx)

    const set = new Set<string>()
    for (let r = rowLo; r <= rowHi; r++) {
      for (let c = colLo; c <= colHi; c++) {
        set.add(`${taskIds[r]}:${editableCols[c]}`)
      }
    }
    return set
  }, [selectionAnchor, selectionHead, displayedTaskIds, editableCols])
  // Sync to ref so deleteRow always reads the latest range without stale closures
  selectionRangeRef.current = selectionRange

  // Unified selected-task IDs: merges both selection systems (row-click and cell-drag).
  // When rows were selected via row/WBS clicks, selectedRowIds has the IDs.
  // When rows were selected via cell-drag, selectionAnchor/selectionHead define the range
  // but selectedRowIds was cleared to an empty Set. This memo combines both.
  const effectiveSelectedIds = useMemo(() => {
    if (selectedRowIds.size > 1) return selectedRowIds
    if (selectionAnchor && selectionHead) {
      const anchorRowIdx = displayedTaskIds.indexOf(selectionAnchor.taskId)
      const headRowIdx = displayedTaskIds.indexOf(selectionHead.taskId)
      if (anchorRowIdx !== -1 && headRowIdx !== -1) {
        const rowLo = Math.min(anchorRowIdx, headRowIdx)
        const rowHi = Math.max(anchorRowIdx, headRowIdx)
        if (rowHi > rowLo) {
          return new Set(displayedTaskIds.slice(rowLo, rowHi + 1))
        }
      }
    }
    return selectedRowIds
  }, [selectedRowIds, selectionAnchor, selectionHead, displayedTaskIds])

  useEffect(() => {
    const ids = effectiveSelectedIds.size ? [...effectiveSelectedIds]
      : selectedCell ? [selectedCell.taskId] : selectedRowId ? [selectedRowId] : []
    onSelectedRowsChange?.(ids)
  }, [effectiveSelectedIds, selectedCell, selectedRowId, onSelectedRowsChange])



  const handleCellMouseDown = useCallback((task: TaskWithBaseline, col: GanttColKey, e: React.MouseEvent) => {
    if (e.button !== 0 || e.ctrlKey || e.metaKey) return

    // Clicking a task cell clears phase cell selection

    // Shift+Click: expand the selection range without moving selectedCell
    if (e.shiftKey) {
      e.preventDefault()
      const anchor = selectionAnchorRef.current ?? (selectedCell ? { taskId: selectedCell.taskId, col: selectedCell.col } : null)
      if (!anchor) return
      setSelectionAnchor(anchor)
      setSelectionHead({ taskId: task.id, col })
      gridRef.current?.focus()
      return
    }

    // e.preventDefault() suppresses the browser's default focus-transfer, which
    // means the editing input never receives a blur event. Commit the active edit
    // explicitly here using refs so the closure always sees the latest values.
    const cell = activeCellRef.current
    if (cell) {
      if (cell.taskId === task.id && cell.col === col) return
      const editingTask = tasksRef.current.find((t) => t.id === cell.taskId)
      if (editingTask) void commitEditWithValues(cell, editValueRef.current, editingTask)
    }

    // Prevent browser text selection during drag (must come after the commit above)
    e.preventDefault()
    isDraggingCellsRef.current = true
    setSelectionAnchor({ taskId: task.id, col })
    setSelectionHead({ taskId: task.id, col })
    setSelectedCell(null)
    setSelectedEmptyRow(null)
    setSelectedRowId(null)
    setSelectedRowIds(new Set())
  }, [commitEditWithValues, selectedCell])

  const handleCellMouseEnter = useCallback((task: TaskWithBaseline, col: GanttColKey) => {
    if (!isDraggingCellsRef.current) return
    setSelectionHead({ taskId: task.id, col })
  }, [])

  // Keep latest anchor/head in refs so the mouseup handler can read them without stale closures
  const selectionAnchorRef = useRef<CellId | null>(null)
  const selectionHeadRef = useRef<CellId | null>(null)
  selectionAnchorRef.current = selectionAnchor
  selectionHeadRef.current = selectionHead
  // Keep edit state in refs so mousedown handlers can read fresh values without stale closures
  activeCellRef.current = activeCell
  editValueRef.current = editValue
  tasksRef.current = tasks
  cellCutRectRef.current = cellCutRect
  // Keep delete-related state in refs so the document keydown handler always
  // reads the latest values without going stale between renders
  selectedRowIdsRef.current = selectedRowIds
  selectedRowIdRef.current = selectedRowId
  // selectionRangeRef is updated after selectionRange is computed (see below)

  // End cell drag (and WBS drag) on mouseup anywhere in the document
  useEffect(() => {
    const onMouseUp = () => {
      // Reset WBS drag flag regardless of cell drag state
      isWbsDraggingRef.current = false

      if (!isDraggingCellsRef.current) return
      isDraggingCellsRef.current = false
      // The previous hidden input may unmount during a drag, leaving clipboard shortcuts on body.
      gridRef.current?.focus({ preventScroll: true })
      const anchor = selectionAnchorRef.current
      const head = selectionHeadRef.current
      // If anchor === head (no drag distance), treat as single-cell selection
      if (
        anchor && head &&
        anchor.taskId === head.taskId && anchor.col === head.col
      ) {
        setSelectedCell(anchor)
        setSelectionAnchor(null)
        setSelectionHead(null)
      }
    }
    document.addEventListener('mouseup', onMouseUp)
    return () => document.removeEventListener('mouseup', onMouseUp)
  }, [])

  // ═══════════════════════════════════════════════════════
  // SYSTEM B: Row-level copy / cut / paste
  // Operates on selectedRowIds (WBS-click or row-click selected rows).
  // Uses React state: rowClipboard.
  // ═══════════════════════════════════════════════════════

  const savePastedTasks = useCallback(async (rows: Task[]): Promise<Task[]> => {
    const res = await taskRequest('/api/tasks', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tasks: rows }),
    })
    const json = await res.json() as { data: Task[]; error?: string }
    if (!res.ok) throw new Error(json.error ?? t('貼り付けを保存できませんでした。', 'Failed to save pasted rows.'))
    return json.data
  }, [t])

  const rollbackPastedTasks = useCallback((ids: string[]) => {
    const removed = new Set(ids)
    useTaskStore.setState(state => ({ tasks: state.tasks.filter(task => !removed.has(task.id)) }))
  }, [])

  const addChildTask = useCallback(async (parentId: string) => {
    const state = useProjectStore.getState()
    const latest = useTaskStore.getState().tasks
    const parent = latest.find(task => task.id === parentId)
    if (!parent || !state.currentUserRole || !canCreateAssignedTask(state.currentUserRole, state.currentUserId, parent, latest)) return
    if (!await confirmParentDates(latest, [parentId])) return
    try {
      if (collapsedPhaseIds.has(parentId) && !collapseDisabled) onTogglePhaseCollapse(parentId)
      const rows = await pasteTasksOptimistically([{
        project_id: parent.project_id, phase_id: parent.phase_id, parent_task_id: parent.id,
        name: t('新しいサブタスク', 'New subtask'), display_order: latest.length,
      }], { apply: upsertTasks, save: savePastedTasks, rollback: rollbackPastedTasks })
      if (rows[0]) setFocusInsertedTaskId(rows[0].id)
    } catch (error) {
      window.alert(error instanceof Error ? error.message : t('追加に失敗しました。', 'Failed to add.'))
    }
  }, [collapsedPhaseIds, collapseDisabled, onTogglePhaseCollapse, upsertTasks, savePastedTasks, rollbackPastedTasks, t])

  const pasteRows = useCallback(async (targetTaskId: string, position: 'above' | 'below') => {
    if (!rowClipboard || !currentProject) return
    const { rows: srcRows, mode } = rowClipboard

    // Only task rows can be pasted; skip phase rows
    const taskRows = srcRows.filter((r) => r.id !== undefined) as TaskWithBaseline[]
    if (taskRows.length === 0) return

    const targetTask = tasks.find((t) => t.id === targetTaskId)
    if (!targetTask) return
    const targetPhaseId = targetTask.phase_id

    // Include filtered-out rows so insertion cannot drop them or reuse their order.
    const { orderedIds: visualIds, index: insertAt } = taskInsertionOrder(
      useTaskStore.getState().tasks.filter(task => task.project_id === currentProject.id), targetTaskId, position,
    )

    if (mode === 'copy') {
      let pastedIds: string[] = []
      let orderedIds: string[] = []
      try {
        await pasteTasksOptimistically(taskRows.map((task, index) => ({
          project_id: currentProject.id, phase_id: targetPhaseId,
          is_side_task: task.is_side_task, name: t(`${task.name} のコピー`, `${task.name} (Copy)`), status: task.status,
          start_date: task.start_date, end_date: task.end_date, progress: task.progress, delay_days: task.delay_days,
          display_order: visualIds.length + index, dependencies: [],
        })), {
          apply: rows => {
            if (!pastedIds.length) pastedIds = rows.map(task => task.id)
            orderedIds = [...visualIds]
            orderedIds.splice(insertAt, 0, ...pastedIds)
            flushSync(() => {
              upsertTasks(rows)
              reorderTasks(orderedIds)
            })
          },
          save: savePastedTasks,
          rollback: rollbackPastedTasks,
        })
        const response = await taskRequest('/api/tasks/reorder', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ projectId: currentProject.id, items: orderedIds.map((id, display_order) => ({ id, display_order })) }),
        })
        if (!response.ok) throw new Error(t('貼り付けた行の並び順を保存できませんでした。', 'Failed to save order of pasted rows.'))
        setRowClipboard(null)
      } catch (err) {
        window.alert(err instanceof Error ? err.message : t('貼り付けを保存できませんでした。', 'Failed to save pasted rows.'))
      }
    } else {
      // Cut mode: move tasks by updating phase_id and display_order
      const srcIds = taskRows.map((t) => t.id)

      // Use the visual display order for cut-paste too so Gantt rows stay aligned
      const baseIds = [...visualIds].filter((id) => !srcIds.includes(id))
      const targetIdxInBase = baseIds.findIndex((id) => id === targetTaskId)
      const splicePos = position === 'above'
        ? (targetIdxInBase >= 0 ? targetIdxInBase : 0)
        : (targetIdxInBase >= 0 ? targetIdxInBase + 1 : baseIds.length)
      baseIds.splice(splicePos, 0, ...srcIds)
      const items = baseIds.map((id, index) => ({ id, display_order: index }))

      // Optimistic: update phase_id of moved tasks
      for (const srcTask of taskRows) {
        upsertTask({ ...srcTask, phase_id: targetPhaseId } as Task)
      }
      reorderTasks(baseIds)

      // PATCH phase_id only for tasks changing phase (same-phase moves only need reorder)
      const tasksChangingPhase = taskRows.filter((t) => t.phase_id !== targetPhaseId)
      if (tasksChangingPhase.length > 0) {
        const patchResults = await Promise.all(tasksChangingPhase.map((srcTask) =>
          taskRequest('/api/tasks', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: srcTask.id, version: srcTask.version, phase_id: targetPhaseId }),
          })
        ))

        if (patchResults.some((r) => !r.ok)) {
          for (const srcTask of taskRows) {
            upsertTask(srcTask as Task)
          }
          reorderTasks(visualIds)
          return
        }

        for (let i = 0; i < patchResults.length; i++) {
          const r = patchResults[i]
          if (r.ok) {
            const json = await r.json() as { data: Task }
            upsertTask(json.data)
          }
        }
      }

      // Persist new order
      try {
        await taskRequest('/api/tasks/reorder', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ projectId: currentProject.id, items }),
        })
      } catch (err) {
        console.error('Failed to reorder after cut-paste:', err)
      }

      // Clear row clipboard after cut-paste
      setRowClipboard(null)
      setSelectedRowIds(new Set(srcIds))
      setSelectedRowId(srcIds[0] ?? null)
    }
  }, [rowClipboard, currentProject, tasks, upsertTask, upsertTasks, reorderTasks, savePastedTasks, rollbackPastedTasks, t])

  const deleteSingleRow = useCallback(async (taskId: string): Promise<boolean> => {
    const task = storeTasks.find((t) => t.id === taskId)
    if (!task) return false
    if (!permissions || !canEditAssignedTask(permissions.role, currentUserId, task, storeTasks)) return false
    // 楽観更新: fetch を待たずにクリア後の値を即時反映する
    const isPhase = storeTasks.some(child => child.parent_task_id === taskId)
    const clearedTask = { ...task, name: '', start_date: null, end_date: null, ...(!isPhase ? { progress: 0, delay_days: null } : {}) } as Task
    upsertTask(clearedTask)
    try {
      const res = await taskRequest('/api/tasks', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: taskId,
          version: task.version,
          name: '',
          start_date: null,
          end_date: null,
          ...(!isPhase ? { progress: 0, delay_days: null } : {}),
        }),
      })
      if (res.ok) {
        const json = await res.json() as { data: Task }
        upsertTask(json.data)
        return true
      }
      // 失敗時ロールバック: 元の task に戻す
      upsertTask(task as Task)
      const json = await res.json() as { error?: string }
      console.error('Failed to clear task:', json.error)
      return false
    } catch (err) {
      // 例外時ロールバック: 元の task に戻す
      upsertTask(task as Task)
      console.error('Failed to clear task:', err)
      return false
    }
  }, [storeTasks, upsertTask, permissions, currentUserId])

  const deleteRow = useCallback(async (taskId: string) => {
    // Read latest values from refs to avoid stale closures when called from the
    // document keydown handler, which captures deleteRow at registration time.
    const currentSelectionRange = selectionRangeRef.current
    const currentSelectedRowIds = selectedRowIdsRef.current
    const currentSelectedRowId = selectedRowIdRef.current

    // Derive the set of rows to delete:
    // 1. If a cell-drag range is active, collect the unique row IDs from that range.
    // 2. Otherwise fall back to the row-click selection set (selectedRowIds > 1).
    // 3. Default to the single taskId passed by the caller.
    let idsToDelete: string[]
    if (currentSelectionRange && currentSelectionRange.size > 0) {
      const rangeRowIds = new Set<string>()
      for (const key of currentSelectionRange) {
        const colonIdx = key.indexOf(':')
        if (colonIdx !== -1) rangeRowIds.add(key.slice(0, colonIdx))
      }
      idsToDelete = [...rangeRowIds]
    } else if (currentSelectedRowIds.size > 1) {
      idsToDelete = [...currentSelectedRowIds]
    } else {
      idsToDelete = [taskId]
    }

    const pending = Promise.all(idsToDelete.map((id) => deleteSingleRow(id)))

    if (idsToDelete.includes(currentSelectedRowId ?? '')) {
      setSelectedRowId(null)
    }
    setSelectedRowIds((prev) => {
      const next = new Set(prev)
      for (const id of idsToDelete) next.delete(id)
      return next
    })
    setSelectionAnchor(null)
    setSelectionHead(null)
    await pending
  }, [deleteSingleRow])

  const deleteRowWithReorder = useCallback(async (taskId: string) => {
    if (!currentProject) return

    const before = useTaskStore.getState().tasks
    const foundTask = tasks.find(task => task.id === taskId)
    if (!foundTask || !before.some(task => task.id === taskId) || !canEditTask(foundTask)) return
    removeTask(taskId)
    const remainingIds = orderHierarchy(useTaskStore.getState().tasks).map(t => t.id)
    const removed = before.filter(task => !remainingIds.includes(task.id))
    const admin = permissions?.role === 'owner' || permissions?.role === 'editor'
    if (admin) reorderTasks(remainingIds)
    if (taskId === selectedRowIdRef.current) setSelectedRowId(null)
    setSelectedRowIds(prev => new Set([...prev].filter(id => !removed.some(task => task.id === id))))
    setSelectionAnchor(null)
    setSelectionHead(null)
    try {
      const res = await taskRequest(`/api/tasks?id=${encodeURIComponent(taskId)}`, { method: 'DELETE' })
      if (!res.ok) throw new Error(t('タスクを削除できませんでした。', 'Failed to delete task.'))
    } catch (error) {
      upsertTasks(removed)
      window.alert(error instanceof Error ? error.message : t('削除に失敗しました。', 'Failed to delete.'))
      return
    }
    pushCommand({ type: 'delete_task', task: foundTask })
    if (admin) try {
      const res = await taskRequest('/api/tasks/reorder', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId: currentProject.id,
          items: orderHierarchy(useTaskStore.getState().tasks).map((task, display_order) => ({ id: task.id, display_order })) }),
      })
      if (!res.ok) throw new Error(t('並び順を保存できませんでした。', 'Failed to save order.'))
    } catch (error) { window.alert(error instanceof Error ? error.message : t('並び順の保存に失敗しました。', 'Failed to save order.')) }
  }, [currentProject, tasks, removeTask, upsertTasks, reorderTasks, pushCommand, canEditTask, permissions, t])

  const insertRow = useCallback(async (selectedIds: string[], position: 'above' | 'below') => {
    if (!currentProject) return
    const { orderedIds, index, relativeId, count } = taskSelectionInsertionOrder(
      useTaskStore.getState().tasks.filter(task => task.project_id === currentProject.id), selectedIds, position,
    )
    const relativeTask = tasks.find(task => task.id === relativeId)
    if (!relativeTask || !canEditTask(relativeTask)) return
    if (count > 500) { window.alert(t('一度に挿入できるのは500行までです。', 'Insert up to 500 rows at a time.')); return }
    let insertedId: string | undefined
    const history = projectHistory(currentProject.id)
    history.beginGesture()
    try {
      await pasteTasksOptimistically(Array.from({ length: count }, (_, offset) => ({
        project_id: currentProject.id, phase_id: relativeTask.phase_id,
        parent_task_id: relativeTask.parent_task_id, name: '', display_order: index + offset,
      })), {
        apply: rows => {
          upsertTasks(rows)
          if (!insertedId) {
            insertedId = rows[0].id
            orderedIds.splice(index, 0, ...rows.map(row => row.id))
            reorderTasks(orderedIds)
            setSelectedRowId(insertedId)
            setSelectedRowIds(new Set(rows.map(row => row.id)))
            setSelectionAnchor(null)
            setSelectionHead(null)
            if (count === 1) setFocusInsertedTaskId(insertedId)
            else setSelectedCell(null)
          }
        },
        save: savePastedTasks,
        rollback: rollbackPastedTasks,
      })
      if (permissions?.role === 'owner' || permissions?.role === 'editor') {
        const res = await taskRequest('/api/tasks/reorder', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ projectId: currentProject.id,
            items: orderedIds.map((id, display_order) => ({ id, display_order })) }),
        })
        if (!res.ok) throw new Error(t('並び順を保存できませんでした。', 'Failed to save order.'))
      }
    } catch (error) { window.alert(error instanceof Error ? error.message : t('行を挿入できませんでした。', 'Failed to insert row.')) }
    finally { history.endGesture() }
  }, [currentProject, tasks, upsertTasks, reorderTasks, canEditTask, permissions, savePastedTasks, rollbackPastedTasks, t])

  // Open the name cell for autofocus after an insert
  useEffect(() => {
    if (!focusInsertedTaskId) return
    const task = tasks.find((t) => t.id === focusInsertedTaskId)
    if (!task) return
    setFocusInsertedTaskId(null)
    setTimeout(() => openCell(task as TaskWithBaseline, 'name'), 0)
  }, [focusInsertedTaskId, tasks, openCell])

  // ═══════════════════════════════════════════════════════
  // SYSTEM A: Cell-level copy / cut / paste
  // Operates on selectionRange (drag-selected cells).
  // Uses OS clipboard (navigator.clipboard).
  // ═══════════════════════════════════════════════════════

  // Resolve the rectangular selection as ordered (rowIds × cols).
  // Reads anchor/head/range from refs so the closure never goes stale between renders
  // (e.g. immediately after a mouse-drag selection that hasn't re-rendered yet).
  const resolveSelectionRect = useCallback((): { rowIds: string[]; cols: GanttColKey[] } | null => {
    const currentRange = selectionRangeRef.current
    const currentAnchor = selectionAnchorRef.current
    const currentHead = selectionHeadRef.current
    if (currentRange && currentAnchor && currentHead) {
      const taskIds = displayedTaskIds
      const anchorRowIdx = taskIds.indexOf(currentAnchor.taskId)
      const headRowIdx = taskIds.indexOf(currentHead.taskId)
      const anchorColIdx = editableCols.indexOf(currentAnchor.col)
      const headColIdx = editableCols.indexOf(currentHead.col)
      if (anchorRowIdx === -1 || headRowIdx === -1 || anchorColIdx === -1 || headColIdx === -1) return null
      const rowLo = Math.min(anchorRowIdx, headRowIdx)
      const rowHi = Math.max(anchorRowIdx, headRowIdx)
      const colLo = Math.min(anchorColIdx, headColIdx)
      const colHi = Math.max(anchorColIdx, headColIdx)
      return {
        rowIds: taskIds.slice(rowLo, rowHi + 1),
        cols: editableCols.slice(colLo, colHi + 1),
      }
    }
    if (selectedCell) {
      return { rowIds: [selectedCell.taskId], cols: [selectedCell.col] }
    }
    return null
  }, [selectedCell, displayedTaskIds, editableCols])

  const localCellClipboard = useRef<string | null>(null)
  useEffect(() => {
    const clear = () => { localCellClipboard.current = null }
    const onVisibility = () => { if (document.hidden) clear() }
    const onExternalCopy = (event: ClipboardEvent) => {
      if (event.target instanceof Node && !gridRef.current?.contains(event.target)) clear()
    }
    window.addEventListener('blur', clear)
    document.addEventListener('visibilitychange', onVisibility)
    document.addEventListener('copy', onExternalCopy)
    return () => {
      window.removeEventListener('blur', clear)
      document.removeEventListener('visibilitychange', onVisibility)
      document.removeEventListener('copy', onExternalCopy)
    }
  }, [])
  const copyCellsToClipboard = useCallback(async (rect: { rowIds: string[]; cols: GanttColKey[] }, clipboardData?: DataTransfer) => {
    // Read from tasksRef so that the latest task state (e.g. after a name edit) is always used,
    // even when this callback was created before the most recent render.
    const latestTasks = tasksRef.current
    const lines = rect.rowIds.map((rowId) => {
      const task = latestTasks.find((t) => t.id === rowId)
      if (!task) return rect.cols.map(() => '').join('\t')
      return rect.cols.map((col) => col === 'name' && task.is_side_task ? `!!${task.name}` : getRawValue(task, col, calendarStyle)).join('\t')
    })
    const text = lines.join('\n')
    localCellClipboard.current = text
    if (clipboardData) {
      clipboardData.setData('text/plain', text)
      return
    }
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      // navigator.clipboard is unavailable (non-secure context) — use execCommand fallback
      const ta = document.createElement('textarea')
      ta.value = text
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      document.execCommand('copy')
      document.body.removeChild(ta)
    }
  }, [calendarStyle])

  const handleCellCopy = useCallback(async (clipboardData?: DataTransfer) => {
    const rect = resolveSelectionRect()
    if (!rect) return
    await copyCellsToClipboard(rect, clipboardData)
    setCellCutRect(null)
    cellCutRectRef.current = null
  }, [resolveSelectionRect, copyCellsToClipboard])

  const handleCellCut = useCallback(async (clipboardData?: DataTransfer) => {
    console.log('[cut] start, rect=', resolveSelectionRect())
    const rect = resolveSelectionRect()
    if (!rect || !permissions?.canEdit) return
    await copyCellsToClipboard(rect, clipboardData)
    // Deferred cut: mark source cells as pending (faded) — actual clearing happens on paste
    setCellCutRect({ rowIds: rect.rowIds, cols: rect.cols })
    console.log('[cut] cellCutRect set:', { rowIds: rect.rowIds, cols: rect.cols }, 'ref:', cellCutRectRef.current)
  }, [resolveSelectionRect, copyCellsToClipboard, permissions])

  const handleCellPaste = useCallback(async (pastedText?: string) => {
    console.log('[paste] start, cellCutRectRef.current=', cellCutRectRef.current, 'permissions=', permissions?.canEdit)
    if (!permissions?.canEdit) {
      console.log('[paste] early return: no canEdit permission')
      return
    }
    // Origin cell: top-left of selection range, or selectedCell.
    // Read anchor/head from refs so we always see the latest selection
    // even if this callback was captured before the most recent state update.
    let originTaskId: string | null = null
    let originCol: GanttColKey | null = null

    const currentRange = selectionRangeRef.current
    const currentAnchor = selectionAnchorRef.current
    const currentHead = selectionHeadRef.current
    if (currentRange && currentAnchor && currentHead) {
      const taskIds = displayedTaskIds
      const anchorRowIdx = taskIds.indexOf(currentAnchor.taskId)
      const headRowIdx = taskIds.indexOf(currentHead.taskId)
      const anchorColIdx = editableCols.indexOf(currentAnchor.col)
      const headColIdx = editableCols.indexOf(currentHead.col)
      originTaskId = taskIds[Math.min(anchorRowIdx, headRowIdx)]
      originCol = editableCols[Math.min(anchorColIdx, headColIdx)]
    } else if (selectedCell) {
      originTaskId = selectedCell.taskId
      originCol = selectedCell.col
    }

    if (!originTaskId || !originCol) {
      console.log('[paste] early return: no originTaskId or originCol', { originTaskId, originCol })
      return
    }

    let text: string
    try {
      text = localCellClipboard.current ?? pastedText ?? await navigator.clipboard.readText()
    } catch {
      // navigator.clipboard.readText is unavailable (non-secure context or permission denied)
      if (localCellClipboard.current === null) {
        window.alert(t('クリップボードを読み取れません。セルを選択して Ctrl+V（Macは⌘V）で貼り付けてください。', 'Cannot read clipboard. Select a cell and press Ctrl+V (⌘V on Mac) to paste.'))
        return
      }
      text = localCellClipboard.current
    }

    const cellPasteRows = text.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n').map((line) => line.split('\t'))
    const originRowIdx = displayedTaskIds.indexOf(originTaskId)
    const originColIdx = editableCols.indexOf(originCol)
    if (originRowIdx === -1 || originColIdx === -1) {
      console.log('[paste] early return: originRowIdx or originColIdx not found', { originRowIdx, originColIdx })
      return
    }

    const patches: { task: TaskWithBaseline; beforeValues: Record<string, string | number | null>; payload: Record<string, string | number | Record<string, string> | null> }[] = []

    for (let r = 0; r < cellPasteRows.length; r++) {
      const targetRowIdx = originRowIdx + r
      if (targetRowIdx >= displayedTaskIds.length) break
      const targetTaskId = displayedTaskIds[targetRowIdx]
      const task = tasks.find((t) => t.id === targetTaskId)
      if (!task || !canEditTask(task)) continue

      const payload: Record<string, string | number | Record<string, string> | null> = {}
      const beforeValues: Record<string, string | number | null> = {}
      for (let c = 0; c < cellPasteRows[r].length; c++) {
        const targetColIdx = originColIdx + c
        if (targetColIdx >= editableCols.length) break
        const col = editableCols[targetColIdx]
        if ((col === 'status' || col === 'start_date' || col === 'end_date' || col === 'duration' || col === 'progress' || col === 'delay_days') && task.children.length) continue
        if (NON_EDITABLE_COLS.has(col)) continue
        const rawVal = cellPasteRows[r][c] ?? ''
        if (col === 'name') {
          // Skip empty values for name (RBAC guard + required field)
          if (!rawVal.trim()) continue
          beforeValues[col] = task.name
          payload[col] = rawVal.trim()
        } else if (col === 'status') {
          const parsed = parseTaskStatus(rawVal)
          if (!parsed) continue
          beforeValues[col] = task.status
          payload[col] = parsed
        } else if (col === 'delay_days') {
          const value = parseDelayDays(rawVal)
          if (value === undefined) continue
          beforeValues[col] = task.delay_days ?? null
          payload[col] = value
        } else if (col === 'progress') {
          const n = parseInt(rawVal, 10)
          const clamped = isNaN(n) ? 0 : Math.min(100, Math.max(0, n))
          beforeValues[col] = task.progress
          payload[col] = clamped
        } else if (col === 'start_date' || col === 'end_date') {
          beforeValues[col] = task[col]
          payload[col] = rawVal || null
        } else if (col === 'duration') {
          const parsed = parseDurationExpression(rawVal)
          if (!parsed) continue
          const resolved = resolveDurationEditDates({
            kind: parsed.mode === 'working' ? 'w' : 'c',
            days: parsed.days,
            currentStart: (payload.start_date as string | null | undefined) ?? task.start_date,
            currentEnd: (payload.end_date as string | null | undefined) ?? task.end_date,
            defaultAnchorDate: getDefaultInsertStartDate?.() ?? tokyoTodayIso(),
            calendarStyle,
          })
          beforeValues[col] = getRawValue(task, col, calendarStyle)
          payload.start_date = resolved.start_date
          payload.end_date = resolved.end_date
          payload.duration_mode = parsed.mode
        } else if (isCustomColKey(col)) {
          const normalized = rawVal.slice(0, MAX_CUSTOM_FIELD_VALUE_LENGTH)
          const baseFields = (payload.custom_fields && typeof payload.custom_fields === 'object'
            ? payload.custom_fields
            : readTaskCustomFields(task.custom_fields)) as Record<string, string>
          beforeValues[col] = getRawValue(task, col)
          payload.custom_fields = updateTaskCustomField(baseFields, col, normalized)
        } else {
          beforeValues[col] = getRawValue(task, col)
          payload[col] = rawVal
        }
      }
      if (Object.keys(payload).length > 0) patches.push({ task, beforeValues, payload })
    }

    let pasteSucceeded = patches.length > 0
    for (const { task, beforeValues, payload } of patches) {
      // Record each changed cell in the undo stack
      for (const col of Object.keys(beforeValues) as GanttColKey[]) {
        const afterVal = isCustomColKey(col)
          ? ((payload.custom_fields as Record<string, string> | undefined)?.[col] ?? '')
          : (payload[col] as string | number | null)
        pushCommand({ taskId: task.id, field: col, before: beforeValues[col], after: afterVal })
      }
    }
    flushSync(() => upsertTasks(patches.map(({ task, payload }) => ({ ...task, ...payload } as Task))))
    // Clear source and destination together; persistence still saves the destination first.
    const liveCutRect = cellCutRectRef.current
    const cutPatches: { task: TaskWithBaseline; payload: Record<string, string | number | Record<string, string> | null> }[] = []
    if (liveCutRect) {
      for (const rowId of liveCutRect.rowIds) {
        // tasksRef may be stale; get the latest version from the live store
        const liveVersion = useTaskStore.getState().tasks.find((t) => t.id === rowId)?.version
        const baseTask = tasksRef.current.find((t) => t.id === rowId)
        if (!baseTask || !canEditTask(baseTask)) continue
        const task: TaskWithBaseline = liveVersion !== undefined
          ? { ...baseTask, version: liveVersion }
          : baseTask
        const destPatch = patches.find(patch => patch.task.id === rowId)
        const payload: Record<string, string | number | Record<string, string> | null> = {}
        for (const col of liveCutRect.cols) {
          if ((col === 'status' || col === 'start_date' || col === 'end_date' || col === 'duration' || col === 'progress' || col === 'delay_days') && task.children.length) continue
          // Preserve destination cells when source and destination overlap.
          if (patches.some(patch => patch.task.id === rowId && (col in patch.payload || col in patch.beforeValues))) continue
          const defaultVal = getDefaultRawValue(col)
          if (col === 'name') {
            pushCommand({ taskId: task.id, field: 'name', before: task.name, after: '' })
            payload[col] = ''
          } else if (col === 'status') {
            pushCommand({ taskId: task.id, field: 'status', before: task.status, after: 'not_started' })
            payload[col] = 'not_started'
          } else if (col === 'delay_days') {
            pushCommand({ taskId: task.id, field: col, before: task.delay_days ?? null, after: null })
            payload[col] = null
          } else if (col === 'progress') {
            pushCommand({ taskId: task.id, field: 'progress', before: task.progress, after: 0 })
            payload[col] = parseInt(defaultVal, 10)
          } else if (col === 'start_date') {
            pushCommand({ taskId: task.id, field: 'start_date', before: task.start_date, after: null })
            payload[col] = null
          } else if (col === 'end_date') {
            pushCommand({ taskId: task.id, field: 'end_date', before: task.end_date, after: null })
            payload[col] = null
          } else if (col === 'duration') {
            if (!destPatch || (!('start_date' in destPatch.payload) && !('end_date' in destPatch.payload))) {
              pushCommand({ taskId: task.id, field: col, before: getRawValue(task, col, calendarStyle), after: '' })
              payload.start_date = null
              payload.end_date = null
              payload.duration_mode = 'calendar'
            }
          } else if (isCustomColKey(col)) {
            const baseFields = (payload.custom_fields && typeof payload.custom_fields === 'object'
              ? payload.custom_fields
              : (destPatch?.payload.custom_fields as Record<string, string> | undefined) ?? readTaskCustomFields(task.custom_fields)) as Record<string, string>
            const updated = updateTaskCustomField(baseFields, col, '')
            pushCommand({ taskId: task.id, field: col, before: getRawValue(task, col), after: '' })
            payload.custom_fields = updated
          } else {
            payload[col] = defaultVal || null
          }
        }
        if (Object.keys(payload).length > 0) cutPatches.push({ task, payload })
      }
    }
    for (const { task, payload } of cutPatches) upsertTask({ ...task, ...payload } as Task)
    await Promise.all(patches.map(async ({ task, payload }) => {
      try {
        const res = await taskRequest('/api/tasks', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: task.id, version: task.version, ...payload }),
        })
        if (res.ok) {
          const json = await res.json() as { data: Task }
          const source = cutPatches.find(patch => patch.task.id === task.id)
          upsertTask({ ...json.data, ...source?.payload })
        } else {
          pasteSucceeded = false
          upsertTask(task as Task)
        }
      } catch {
        pasteSucceeded = false
        upsertTask(task as Task)
      }
    }))

    if (!pasteSucceeded) {
      for (const { task, payload } of cutPatches) {
        const current = useTaskStore.getState().tasks.find(row => row.id === task.id)
        if (current) upsertTask({ ...current, ...Object.fromEntries(Object.keys(payload).map(key => [key, task[key as keyof Task]])) })
      }
      window.alert(t('貼り付けを保存できませんでした。編集権限や入力内容を確認してください。', 'Failed to save pasted cells. Check edit permissions and values.'))
      return
    }
    if (liveCutRect) {
      for (const { task, payload } of cutPatches) {
        try {
          const res = await taskRequest('/api/tasks', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: task.id, version: useTaskStore.getState().tasks.find(row => row.id === task.id)?.version ?? task.version, ...payload }),
          })
          if (res.ok) {
            const json = await res.json() as { data: Task }
            upsertTask(json.data)
          } else {
            const errJson = await res.json().catch(() => ({})) as { error?: string }
            console.error('[cut-clear] PATCH failed:', res.status, errJson.error, { taskId: task.id, version: task.version, payload })
            upsertTask(task as Task)
          }
        } catch (err) {
          console.error('[cut-clear] PATCH threw:', err, { taskId: task.id, version: task.version, payload })
          upsertTask(task as Task)
        }
      }
      setCellCutRect(null)
      cellCutRectRef.current = null
    }
  }, [
    permissions,
    selectedCell,
    displayedTaskIds,
    editableCols,
    tasks,
    canEditTask,
    upsertTask,
    upsertTasks,
    pushCommand,
    calendarStyle,
    getDefaultInsertStartDate,
    t,
  ])

  // Clear the selected cell range (Delete/Backspace key, no modifier)
  const handleCellDelete = useCallback(async (target?: { rowIds: string[]; cols: GanttColKey[] }) => {
    if (!permissions?.canEdit) return
    const rect = target ?? resolveSelectionRect()
    if (!rect) return

    type ClearPayload = {
      id: string
      version: number
      name?: string
      status?: TaskStatus
      start_date?: null
      end_date?: null
      duration_mode?: DurationMode
      delay_days?: number | null
      progress?: number
      custom_fields?: Record<string, string>
    }

    const patches: { task: TaskWithBaseline; payload: ClearPayload }[] = []
    for (const rowId of rect.rowIds) {
      const task = tasks.find((t) => t.id === rowId)
      if (!task || !canEditTask(task)) continue
      const payload: ClearPayload = { id: task.id, version: task.version }
      for (const col of rect.cols) {
        if ((col === 'status' || col === 'start_date' || col === 'end_date' || col === 'duration' || col === 'progress' || col === 'delay_days') && task.children.length) continue
        if (col === 'name') {
          pushCommand({ taskId: task.id, field: 'name', before: task.name, after: '' })
          payload.name = ''
        } else if (col === 'status') {
          pushCommand({ taskId: task.id, field: 'status', before: task.status, after: 'not_started' })
          payload.status = 'not_started'
        } else if (col === 'start_date') {
          // Record one undo command per cell cleared
          pushCommand({ taskId: task.id, field: 'start_date', before: task.start_date, after: null })
          payload.start_date = null
        } else if (col === 'end_date') {
          pushCommand({ taskId: task.id, field: 'end_date', before: task.end_date, after: null })
          payload.end_date = null
        } else if (col === 'duration') {
          if (task.start_date !== null || task.end_date !== null || resolvedDurationMode(task) === 'working') {
            pushCommand({ taskId: task.id, field: col, before: getRawValue(task, col, calendarStyle), after: '' })
            payload.start_date = null
            payload.end_date = null
            payload.duration_mode = 'calendar'
          }
        } else if (col === 'delay_days') {
          pushCommand({ taskId: task.id, field: col, before: task.delay_days ?? null, after: null })
          payload.delay_days = null
        } else if (col === 'progress') {
          pushCommand({ taskId: task.id, field: 'progress', before: task.progress, after: 0 })
          payload.progress = 0
        } else if (isCustomColKey(col)) {
          const current = getRawValue(task, col)
          if (current !== '') {
            pushCommand({ taskId: task.id, field: col, before: current, after: '' })
            payload.custom_fields = updateTaskCustomField(payload.custom_fields ?? task.custom_fields, col, '')
          }
        }
      }
      // Only patch if there's something beyond id+version
      if (Object.keys(payload).length > 2) patches.push({ task, payload })
    }

    const failures = await clearCellsOptimistically(patches.map(({ task, payload }) => ({ task, changes: {
      ...('name' in payload ? { name: payload.name } : {}),
      ...('status' in payload ? { status: payload.status } : {}),
      ...('start_date' in payload ? { start_date: payload.start_date } : {}),
      ...('end_date' in payload ? { end_date: payload.end_date } : {}),
      ...('duration_mode' in payload ? { duration_mode: payload.duration_mode } : {}),
      ...('delay_days' in payload ? { delay_days: payload.delay_days } : {}),
      ...('progress' in payload ? { progress: payload.progress } : {}),
      ...('custom_fields' in payload ? { custom_fields: payload.custom_fields } : {}),
    } })), {
      apply: rows => flushSync(() => upsertTasks(rows)),
      save: async ({ task, changes }) => {
        const res = await taskRequest('/api/tasks', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: task.id, version: task.version, ...changes }),
        })
        if (!res.ok) throw new Error(t('保存に失敗しました。', 'Failed to save.'))
        const json = await res.json() as { data: Task }
        return json.data
      },
      settle: (patch, saved) => {
        const current = useTaskStore.getState().tasks.find(task => task.id === patch.task.id)
        if (current) upsertTask(settleCellClear(current, patch, saved))
      },
    })
    if (failures) window.alert(t(`${failures}行の削除を保存できませんでした。保存できなかったセルを元に戻しました。`, `Failed to save clearing ${failures} ${failures === 1 ? 'row' : 'rows'}. Unsaved cells have been reverted.`))
  }, [permissions, resolveSelectionRect, tasks, canEditTask, upsertTask, upsertTasks, pushCommand, t])

  // Paste TSV text into empty rows starting at emptyRowIndex.
  // Used by both the keyboard shortcut (Cmd+V on empty row) and the empty-row context menu.
  const doPasteIntoEmpty = useCallback(async (text: string, rowIndex: number) => {
    if (!currentProject) return
    const lastPhase = phases.length > 0
      ? [...phases].sort((a, b) => a.display_order - b.display_order).at(-1)
      : null
    const rows = buildEmptyTaskPaste(text, currentProject.id, lastPhase?.id ?? null, storeTasks.length + rowIndex, editableCols)
    if (!rows.length) return
    setSelectedEmptyRow(null)
    try {
      await pasteTasksOptimistically(rows, {
        apply: rows => flushSync(() => upsertTasks(rows)), save: savePastedTasks, rollback: rollbackPastedTasks,
      })
    } catch (err) {
      window.alert(err instanceof Error ? err.message : t('貼り付けを保存できませんでした。', 'Failed to save pasted rows.'))
    }
  }, [currentProject, phases, storeTasks.length, upsertTasks, editableCols, savePastedTasks, rollbackPastedTasks, t])

  // ─── Keyboard shortcuts ──────────────────────────────────────────────────────

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.defaultPrevented || activeCellRef.current || editingEmptyRowIndex !== null || detailTaskId !== null || contextMenu !== null || emptyRowContextMenu !== null) return
      if (!isGanttShortcutTarget(e.target)) return

      // When the grid div has focus, handleGridKeyDown already handles grid shortcuts.
      // Firing here too would trigger a second action on the same keystroke.
      if (gridRef.current && gridRef.current.contains(e.target as Node)) return

      const shortcut = resolveGanttShortcutAction(e)
      if (shortcut === 'insert-above' || shortcut === 'insert-below') {
        const targetIds = effectiveSelectedIds.size > 0
          ? [...effectiveSelectedIds]
          : selectedCell
            ? [selectedCell.taskId]
            : selectedRowIdRef.current
              ? [selectedRowIdRef.current]
              : []
        if (targetIds.length > 0 && permissions?.canEdit) {
          e.preventDefault()
          void insertRow(targetIds, shortcut === 'insert-above' ? 'above' : 'below')
        }
        return
      }

      const isMod = e.ctrlKey || e.metaKey
      // Read the latest selectedRowId from ref to avoid stale closure
      const currentSelectedRowId = selectedRowIdRef.current
      if (!currentSelectedRowId || !permissions?.canEdit) return

      // Cmd+Delete (or Cmd+Backspace): delete selected task row(s) without confirmation
      if (isMod && (e.key === 'Delete' || e.key === 'Backspace')) {
        e.preventDefault()
        void deleteRow(currentSelectedRowId)
      }
    }

    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [permissions, deleteRow, insertRow, editingEmptyRowIndex, detailTaskId, contextMenu, emptyRowContextMenu, effectiveSelectedIds, selectedCell])

  // ─── Context menu ────────────────────────────────────────────────────────────

  const handleContextMenu = useCallback((e: React.MouseEvent, taskId: string) => {
    e.preventDefault()
    const insertTaskIds = effectiveSelectedIds.has(taskId) ? [...effectiveSelectedIds] : [taskId]
    const preserveRows = insertTaskIds.length > 1
    // If right-clicking a task not in the current selection, collapse selection to just that task.
    // effectiveSelectedIds covers both row-click (selectedRowIds) and cell-drag selections.
    if (!effectiveSelectedIds.has(taskId)) {
      setSelectedRowId(taskId)
      setSelectedRowIds(new Set([taskId]))
      // Clear any cell drag-selection so deleteRow uses the right-clicked task
      setSelectionAnchor(null)
      setSelectionHead(null)
    }
    const cell = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-gantt-col]') : null
    const col = columns.find(col => col === cell?.dataset.ganttCol)
    const selected = resolveSelectionRect()
    if (col && !preserveRows && !(selected?.rowIds.includes(taskId) && selected.cols.includes(col))) {
      setSelectedCell({ taskId, col })
      setSelectedRowId(taskId)
      setSelectedRowIds(new Set([taskId]))
      setSelectionAnchor(null)
      setSelectionHead(null)
    }
    const rect = col
      ? selected?.rowIds.includes(taskId) && selected.cols.includes(col)
        ? selected
        : { rowIds: [taskId], cols: [col] }
      : { rowIds: effectiveSelectedIds.has(taskId) ? [...effectiveSelectedIds] : [taskId], cols: editableCols }
    setContextMenu({ x: e.clientX, y: e.clientY, taskId, rect, insertTaskIds, insertRows: !(/Mac|iPhone|iPad/.test(navigator.platform) ? e.metaKey : e.ctrlKey) })
  }, [effectiveSelectedIds, columns, resolveSelectionRect, editableCols])

  const closeContextMenu = useCallback(() => setContextMenu(null), [])
  const closeEmptyRowContextMenu = useCallback(() => setEmptyRowContextMenu(null), [])

  // Close context menus when clicking anywhere outside
  useEffect(() => {
    if (!contextMenu) return
    const handler = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest('[data-task-context-menu]')) return
      closeContextMenu()
    }
    document.addEventListener('click', handler)
    return () => document.removeEventListener('click', handler)
  }, [contextMenu, closeContextMenu])

  useEffect(() => {
    if (!emptyRowContextMenu) return
    const handler = () => closeEmptyRowContextMenu()
    document.addEventListener('click', handler)
    return () => document.removeEventListener('click', handler)
  }, [emptyRowContextMenu, closeEmptyRowContextMenu])


  // Reset committingRef whenever activeCell becomes null externally
  useEffect(() => {
    if (!activeCell) committingRef.current = false
  }, [activeCell])

  // ─── グリッドコンテナのキーボード操作（選択中セルへの操作）────────────────────

  const handleGridKeyDown = useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    // 入力中（編集モード）は input 内の onKeyDown が担当するのでここでは処理しない
    if (activeCell || editingEmptyRowIndex !== null || detailTaskId !== null || contextMenu !== null || emptyRowContextMenu !== null) return

    const shortcut = resolveGanttShortcutAction(e)
    if (shortcut === 'insert-above' || shortcut === 'insert-below') {
      const targetIds = effectiveSelectedIds.size > 0
        ? [...effectiveSelectedIds]
        : selectedCell
          ? [selectedCell.taskId]
          : selectedRowId
            ? [selectedRowId]
            : []
      if (targetIds.length > 0 && permissions?.canEdit) {
        e.preventDefault()
        e.stopPropagation()
        void insertRow(targetIds, shortcut === 'insert-above' ? 'above' : 'below')
      }
      return
    }
    if (shortcut === 'indent' || shortcut === 'outdent') {
      e.preventDefault()
      e.stopPropagation()
      onChangeHierarchy?.(shortcut)
      return
    }

    const isMod = e.ctrlKey || e.metaKey

    // Let browser clipboard events supply data without readText permission.
    if (isMod && (selectedCell || selectionRange || selectedEmptyRow)
      && ['c', 'x', 'v'].includes(e.key.toLowerCase())) return

    // System B: Row-level (only when NO cell/range selection)
    if (isMod && !selectedCell && !selectionRange && selectedRowIds.size > 0) {
      if (e.key === 'c') {
        e.preventDefault()
        const rowsToClip = tasks.filter((t) => selectedRowIds.has(t.id))
        if (rowsToClip.length > 0) {
          setRowClipboard({ rows: rowsToClip as TaskWithBaseline[], mode: 'copy' })
        }
        return
      }
      if (e.key === 'x') {
        e.preventDefault()
        if (!permissions?.canEdit) return
        const rowsToClip = tasks.filter((t) => selectedRowIds.has(t.id))
        if (rowsToClip.length > 0) {
          setRowClipboard({ rows: rowsToClip as TaskWithBaseline[], mode: 'cut' })
        }
        return
      }
    }

    // Cmd+V fallback: paste even when no explicit cell/range selection
    if (isMod && e.key === 'v') {
      e.preventDefault()
      if (rowClipboard && selectedRowId) {
        void pasteRows(selectedRowId, 'below')
        return
      }
      console.log('[kbd] Cmd+V → handleCellPaste (fallback, no cell/range selection)')
      void handleCellPaste()
      return
    }

    // ─── Escape: 行クリップボードをクリア（セル選択クリアは後続ロジックで行う）──
    if (e.key === 'Escape') {
      setRowClipboard(null)
      setCellCutRect(null)
      // Fall through so the normal Escape path (clear selectedCell) also runs
    }

    const editableCols_ = columns.filter((c) => !NON_EDITABLE_COLS.has(c))

    // ─── 空白行が選択中のキーボード操作 ─────────────────────────────────────
    if (!selectedCell && selectedEmptyRow) {
      const { rowIndex, col } = selectedEmptyRow
      const colIdx = editableCols_.indexOf(col)

      if (isMod && e.key === 'v') {
        e.preventDefault()
        navigator.clipboard.readText().then((t) => void doPasteIntoEmpty(t, rowIndex)).catch(() => {
          // Cannot read clipboard; open edit mode so user can type
          setEditingEmptyRowIndex(rowIndex)
          setEmptyRowValue('')
        })
        return
      }

      if (e.key === 'ArrowUp') {
        e.preventDefault()
        if (rowIndex > 0) {
          setSelectedEmptyRow({ rowIndex: rowIndex - 1, col })
        } else if (tasks.length > 0) {
          const lastTask = tasks[tasks.length - 1]
          setSelectedEmptyRow(null)
          setSelectedCell({ taskId: lastTask.id, col: NON_EDITABLE_COLS.has(col) ? editableCols_[0] : col })
          setSelectedRowId(lastTask.id)
          setSelectedRowIds(new Set([lastTask.id]))
        }
        return
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        if (rowIndex < emptyRowCountRef.current - 1) {
          setSelectedEmptyRow({ rowIndex: rowIndex + 1, col })
        }
        return
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault()
        if (colIdx > 0) setSelectedEmptyRow({ rowIndex, col: editableCols_[colIdx - 1] })
        return
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault()
        if (colIdx < editableCols_.length - 1) setSelectedEmptyRow({ rowIndex, col: editableCols_[colIdx + 1] })
        return
      }
      if (e.key === 'Enter' || e.key === 'F2') {
        e.preventDefault()
        setEditingEmptyRowIndex(rowIndex)
        setEmptyRowValue('')
        return
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        setSelectedEmptyRow(null)
        return
      }
      // Printable key → open edit mode on the empty row
      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        // IME入力（isComposing または 'Process' キー）の場合は preventDefault しない
        // そうしないとIMEが最初の文字を受け取れず、変換が壊れる
        if (e.nativeEvent.isComposing || e.key === 'Process') {
          setEditingEmptyRowIndex(rowIndex)
          setEmptyRowValue('')
          return
        }
        e.preventDefault()
        setEditingEmptyRowIndex(rowIndex)
        setEmptyRowValue(e.key)
        return
      }
      return
    }

    if (selectionRange && !isMod && (e.key === 'Delete' || e.key === 'Backspace')) {
      e.preventDefault()
      void handleCellDelete()
      gridRef.current?.focus({ preventScroll: true })
      return
    }

    // Ctrl+Home / Ctrl+End when no task cell is selected (e.g. empty row selected or nothing)
    if (!selectedCell) {
      // Cmd+Delete: delete selected rows even when no individual cell is focused.
      // deleteRow reads selectionRangeRef / selectedRowIdsRef internally, so passing
      // any row ID from the current selection is sufficient to trigger the right path.
      if (isMod && (e.key === 'Delete' || e.key === 'Backspace') && permissions?.canEdit) {
        const anchor = selectionAnchorRef.current
        const fallbackId = anchor?.taskId ?? selectedRowIdRef.current
        if (fallbackId) {
          e.preventDefault()
          void deleteRow(fallbackId)
        }
        return
      }

      if (isMod && e.key === 'Home' && tasks.length > 0 && editableCols_.length > 0) {
        e.preventDefault()
        const firstTask = tasks[0]
        setSelectedCell({ taskId: firstTask.id, col: editableCols_[0] })
        setSelectedRowId(firstTask.id)
        setSelectedRowIds(new Set([firstTask.id]))
        setSelectedEmptyRow(null)
        setSelectionAnchor(null)
        setSelectionHead(null)
        return
      }
      if (isMod && e.key === 'End' && tasks.length > 0 && editableCols_.length > 0) {
        e.preventDefault()
        const lastTask = tasks[tasks.length - 1]
        setSelectedCell({ taskId: lastTask.id, col: editableCols_[editableCols_.length - 1] })
        setSelectedRowId(lastTask.id)
        setSelectedRowIds(new Set([lastTask.id]))
        setSelectedEmptyRow(null)
        setSelectionAnchor(null)
        setSelectionHead(null)
        return
      }
      // 選択行があれば最初の編集可能列を選択（F2はそのまま末尾カーソルで編集開始）
      if (selectedRowId) {
        const task = tasks.find((t) => t.id === selectedRowId)
        if (task && editableCols_.length > 0 && (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'F2' || e.key === 'Enter')) {
          e.preventDefault()
          if (e.key === 'F2') {
            openCell(task as TaskWithBaseline, editableCols_[0], undefined, { cursorAtEnd: true })
          } else {
            setSelectedCell({ taskId: task.id, col: editableCols_[0] })
          }
        }
      }
      return
    }

    const orderedIds = displayedTaskIdsRef.current
    const taskIdx = orderedIds.indexOf(selectedCell.taskId)
    const task = tasks.find((t) => t.id === selectedCell.taskId)
    if (!task) return

    const colIdx = editableCols_.indexOf(selectedCell.col)

    // printable文字キー（修飾キーなし）→ 編集開始
    // IME入力中（e.isComposing または e.key === 'Process'）の場合はセル内容をクリアせず
    // フォーカスのみ当てて IME が正常に動作するようにする
    if (
      e.key.length === 1 &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey
    ) {
      if (e.nativeEvent.isComposing || e.key === 'Process') {
        // IME composition: open edit preserving existing content so IME can compose normally
        openCell(task as TaskWithBaseline, selectedCell.col)
      } else {
        e.preventDefault()
        const isDateCol = selectedCell.col === 'start_date' || selectedCell.col === 'end_date'
        if (isDateCol) {
          // For date columns: only accept digit keys (half-width or full-width)
          const halfWidth = e.key.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
          if (/^\d$/.test(halfWidth)) {
            openCell(task as TaskWithBaseline, selectedCell.col, halfWidth)
          }
          // Non-digit keys on date cells are silently ignored in key-press path
        } else if (selectedCell.col === 'status') {
          openCell(task as TaskWithBaseline, selectedCell.col)
        } else {
          openCell(task as TaskWithBaseline, selectedCell.col, e.key)
        }
      }
      return
    }

    // Ctrl+Home: jump to first task row, first editable column
    if (isMod && e.key === 'Home') {
      e.preventDefault()
      if (orderedIds.length > 0 && editableCols_.length > 0) {
        const firstId = orderedIds[0]
        const firstTask = tasks.find((t) => t.id === firstId)
        if (firstTask) {
          setSelectedCell({ taskId: firstTask.id, col: editableCols_[0] })
          setSelectedRowId(firstTask.id)
          setSelectedRowIds(new Set([firstTask.id]))
          setSelectionAnchor(null)
          setSelectionHead(null)
        }
      }
      return
    }

    // Ctrl+End: jump to last task row, last editable column
    if (isMod && e.key === 'End') {
      e.preventDefault()
      if (orderedIds.length > 0 && editableCols_.length > 0) {
        const lastId = orderedIds[orderedIds.length - 1]
        const lastTask = tasks.find((t) => t.id === lastId)
        if (lastTask) {
          setSelectedCell({ taskId: lastTask.id, col: editableCols_[editableCols_.length - 1] })
          setSelectedRowId(lastTask.id)
          setSelectedRowIds(new Set([lastTask.id]))
          setSelectionAnchor(null)
          setSelectionHead(null)
        }
      }
      return
    }

    switch (e.key) {
      case 'F2': {
        // 内容保持＋カーソル末尾で編集開始（Excel 同様）
        e.preventDefault()
        openCell(task as TaskWithBaseline, selectedCell.col, undefined, { cursorAtEnd: true })
        return
      }
      case 'Enter': {
        // Excelと同様：1行下のセルに移動（編集モードには入らない）
        e.preventDefault()
        setSelectionAnchor(null)
        setSelectionHead(null)
        if (taskIdx < orderedIds.length - 1) {
          const nextTaskId = orderedIds[taskIdx + 1]
          const nextTask = tasks.find((t) => t.id === nextTaskId)
          if (nextTask) {
            setSelectedCell({ taskId: nextTask.id, col: selectedCell.col })
            setSelectedRowId(nextTask.id)
            setSelectedRowIds(new Set([nextTask.id]))
          }
        } else if (emptyRowCountRef.current > 0) {
          // 最終タスク行 → 最初の空白行へ
          setSelectedCell(null)
          setSelectedRowId(null)
          setSelectedRowIds(new Set())
          setSelectedEmptyRow({ rowIndex: 0, col: NON_EDITABLE_COLS.has(selectedCell.col) ? editableCols_[0] : selectedCell.col })
        }
        return
      }
      case 'ArrowUp': {
        e.preventDefault()
        if (!isMod && !e.altKey && e.shiftKey) {
          // Shift+Arrow: expand range selection without moving selectedCell
          const anchor = selectionAnchor ?? selectedCell
          const currentHead = selectionHead ?? selectedCell
          const headTaskIdx = orderedIds.indexOf(currentHead.taskId)
          const newHeadTaskIdx = Math.max(0, headTaskIdx - 1)
          setSelectionAnchor(anchor)
          setSelectionHead({ taskId: orderedIds[newHeadTaskIdx], col: currentHead.col })
          return
        }
        setSelectionAnchor(null)
        setSelectionHead(null)
        if (taskIdx > 0) {
          const prevTaskId = orderedIds[taskIdx - 1]
          const prevTask = tasks.find((t) => t.id === prevTaskId)
          if (prevTask) {
            setSelectedCell({ taskId: prevTask.id, col: selectedCell.col })
            setSelectedRowId(prevTask.id)
            setSelectedRowIds(new Set([prevTask.id]))
          }
        }
        return
      }
      case 'ArrowDown': {
        e.preventDefault()
        if (!isMod && !e.altKey && e.shiftKey) {
          const anchor = selectionAnchor ?? selectedCell
          const currentHead = selectionHead ?? selectedCell
          const headTaskIdx = orderedIds.indexOf(currentHead.taskId)
          const newHeadTaskIdx = Math.min(orderedIds.length - 1, headTaskIdx + 1)
          setSelectionAnchor(anchor)
          setSelectionHead({ taskId: orderedIds[newHeadTaskIdx], col: currentHead.col })
          return
        }
        setSelectionAnchor(null)
        setSelectionHead(null)
        if (taskIdx < orderedIds.length - 1) {
          const nextTaskId = orderedIds[taskIdx + 1]
          const nextTask = tasks.find((t) => t.id === nextTaskId)
          if (nextTask) {
            setSelectedCell({ taskId: nextTask.id, col: selectedCell.col })
            setSelectedRowId(nextTask.id)
            setSelectedRowIds(new Set([nextTask.id]))
          }
        } else if (emptyRowCountRef.current > 0) {
          // Move from the last task row into the first empty row; clear task selection highlight
          setSelectedCell(null)
          setSelectedRowId(null)
          setSelectedRowIds(new Set())
          setSelectedEmptyRow({ rowIndex: 0, col: NON_EDITABLE_COLS.has(selectedCell.col) ? editableCols_[0] : selectedCell.col })
        }
        return
      }
      case 'ArrowLeft': {
        e.preventDefault()
        if (!isMod && !e.altKey && e.shiftKey) {
          const anchor = selectionAnchor ?? selectedCell
          const currentHead = selectionHead ?? selectedCell
          const headColIdx = editableCols_.indexOf(currentHead.col)
          const newHeadColIdx = Math.max(0, headColIdx - 1)
          setSelectionAnchor(anchor)
          setSelectionHead({ taskId: currentHead.taskId, col: editableCols_[newHeadColIdx] })
          return
        }
        setSelectionAnchor(null)
        setSelectionHead(null)
        if (colIdx > 0) {
          setSelectedCell({ taskId: selectedCell.taskId, col: editableCols_[colIdx - 1] })
        }
        return
      }
      case 'ArrowRight': {
        e.preventDefault()
        if (!isMod && !e.altKey && e.shiftKey) {
          const anchor = selectionAnchor ?? selectedCell
          const currentHead = selectionHead ?? selectedCell
          const headColIdx = editableCols_.indexOf(currentHead.col)
          const newHeadColIdx = Math.min(editableCols_.length - 1, headColIdx + 1)
          setSelectionAnchor(anchor)
          setSelectionHead({ taskId: currentHead.taskId, col: editableCols_[newHeadColIdx] })
          return
        }
        setSelectionAnchor(null)
        setSelectionHead(null)
        if (colIdx < editableCols_.length - 1) {
          setSelectedCell({ taskId: selectedCell.taskId, col: editableCols_[colIdx + 1] })
        }
        return
      }
      case 'PageUp':
      case 'PageDown': {
        e.preventDefault()
        const scrollEl = gridRef.current
        if (!scrollEl) return
        const delta = e.key === 'PageUp' ? -scrollEl.clientHeight : scrollEl.clientHeight
        scrollEl.scrollBy({ top: delta, behavior: 'smooth' })
        // Also scroll the outer panel container so the timeline stays in sync
        const outerEl = scrollEl.parentElement?.parentElement
        if (outerEl && outerEl.scrollHeight > outerEl.clientHeight) {
          outerEl.scrollBy({ top: delta, behavior: 'smooth' })
        }
        return
      }
      case 'Tab': {
        e.preventDefault()
        if (e.shiftKey) {
          if (colIdx > 0) {
            setSelectedCell({ taskId: selectedCell.taskId, col: editableCols_[colIdx - 1] })
          } else if (taskIdx > 0) {
            const prevTask = tasks[taskIdx - 1]
            setSelectedCell({ taskId: prevTask.id, col: editableCols_[editableCols_.length - 1] })
            setSelectedRowId(prevTask.id)
            setSelectedRowIds(new Set([prevTask.id]))
          }
        } else {
          if (colIdx < editableCols_.length - 1) {
            setSelectedCell({ taskId: selectedCell.taskId, col: editableCols_[colIdx + 1] })
          } else if (taskIdx < tasks.length - 1) {
            const nextTask = tasks[taskIdx + 1]
            setSelectedCell({ taskId: nextTask.id, col: editableCols_[0] })
            setSelectedRowId(nextTask.id)
            setSelectedRowIds(new Set([nextTask.id]))
          }
        }
        return
      }
      case 'Escape': {
        e.preventDefault()
        setSelectedCell(null)
        setSelectionAnchor(null)
        setSelectionHead(null)
        return
      }
      case 'Delete':
      case 'Backspace': {
        // Cmd+Delete: delete selected task row(s) without confirmation
        if (isMod) {
          e.preventDefault()
          if (permissions?.canEdit) {
            // deleteRow respects selectedRowIds for multi-row deletion
            void deleteRow(selectedCell.taskId)
            // deleteSingleRow は行を削除せず内容をクリアして同じ位置に残すため、
            // 選択セルはクリアせず保持する。楽観更新の再レンダリングでグリッドが
            // フォーカスを失うので、同じセル選択のままフォーカスを戻す。
            gridRef.current?.focus()
            requestAnimationFrame(() => gridRef.current?.focus())
          }
          return
        }
        // Delete/Backspace alone with multiple rows selected (no cell range):
        // delete all selected rows instead of clearing cell content.
        if (selectedRowIds.size > 1 && !selectionRange && permissions?.canEdit) {
          e.preventDefault()
          const idsToDelete = [...selectedRowIds]
          setSelectedRowIds(new Set())
          setSelectedRowId(null)
          setSelectedCell(null)
          setSelectionAnchor(null)
          setSelectionHead(null)
          void Promise.all(idsToDelete.map(id => deleteRowWithReorder(id)))
          return
        }
        // Delete/Backspace alone: clear the selected cell(s)
        e.preventDefault()
        void handleCellDelete()
        // handleCellDelete は selectedCell / selectedRowId(s) を変更しないため選択自体は保持されるが、
        // 楽観更新(upsertTask)による再レンダリングでグリッド div がキーボードフォーカスを失う。
        // 移動はせず同じセル選択を保ったまま、グリッドへフォーカスを戻す。
        gridRef.current?.focus()
        requestAnimationFrame(() => gridRef.current?.focus())
        return
      }
    }
  }, [
    activeCell,
    editingEmptyRowIndex,
    detailTaskId,
    contextMenu,
    emptyRowContextMenu,
    selectedCell,
    selectedEmptyRow,
    selectionRange,
    selectionAnchor,
    selectionHead,
    selectedRowId,
    selectedRowIds,
    effectiveSelectedIds,
    tasks,
    columns,
    openCell,
    handleCellCopy,
    handleCellCut,
    handleCellPaste,
    handleCellDelete,
    submitEmptyRow,
    permissions,
    deleteRow,
    insertRow,
    onChangeHierarchy,
    doPasteIntoEmpty,
    rowClipboard,
    pasteRows,
    cellCutRect,
  ])

  return (
    <>
      {columnGhost && createPortal(<div className="pointer-events-none fixed inset-0 z-[100]" aria-hidden="true" data-column-drag-ghost>
        <div className="absolute flex items-center gap-2 rounded border-2 border-indigo-500 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-900 shadow-lg"
          style={{ left: columnGhost.x, top: columnGhost.y }}>
          <span>↔</span>{getColumnLabel(columnGhost.col, locale, customColumns)}
        </div>
        {columnGhost.line && <div className="absolute w-1 rounded bg-indigo-500 shadow-sm" data-column-drop-indicator
          style={{ left: columnGhost.line.x - 2, top: columnGhost.line.y, height: columnGhost.line.height }} />}
      </div>, document.body)}
      <style>{`
        @keyframes rowBlink {
          0%, 100% { outline-color: transparent; }
          50% { outline-color: #6366f1; }
        }
        @keyframes rowBlinkCut {
          0%, 100% { outline-color: transparent; }
          50% { outline-color: #f59e0b; }
        }
        .row-clipboard-copy {
          outline: 2px solid #6366f1;
          outline-offset: -2px;
          animation: rowBlink 1s step-start infinite;
        }
        .row-clipboard-cut {
          opacity: 0.45;
        }
      `}</style>
      <div className={`flex flex-col h-full overflow-hidden ${showWbs ? '' : '[&_[data-wbs-column]]:hidden'}`} style={{ width: totalWidth, '--wbs-width': `${wbsWidth}px` } as React.CSSProperties}>
        <span ref={wbsProbe} aria-hidden="true" className="pointer-events-none invisible absolute whitespace-nowrap text-xs tabular-nums">{wbsProbeText}</span>
        {/* Header */}
        <GanttColumnMenu scope={scope} disabled={columnMenuDisabled}>
        <div
          className="flex items-center border-b border-slate-200 bg-slate-50 flex-shrink-0 sticky top-0 z-10"
          style={{ height: headerHeight }}
        >
          {/* Row number header */}
          <div
            className="flex-shrink-0 flex items-center justify-center border-r border-slate-200 text-xs font-medium text-slate-400"
            data-wbs-column
        style={{ width: 'var(--wbs-width, 36px)', height: '100%' }}
          >
            #
          </div>
          {columns.map((col) => {
            const isEditable = !NON_EDITABLE_COLS.has(col)
            const linkedProgress = col === 'progress' || col === 'delay_days'
            const linkIndicator = linkedProgress && <Tooltip>
              <TooltipTrigger render={<span tabIndex={0} className="inline-flex shrink-0 items-center text-indigo-600 dark:text-indigo-300"
                aria-label={t('進捗率と遅延日数の自動計算', 'Automatic calculation of progress and delay')} />}>
                <ArrowLeftRight aria-hidden="true" className="size-3.5" />
              </TooltipTrigger>
              <TooltipContent side="bottom">{t('開始日・終了日が設定されている場合、進捗率または遅延日数のどちらかを入力すると、もう一方が自動計算されます。', 'When start and end dates are set, editing progress or delay automatically calculates the other value.')}</TooltipContent>
            </Tooltip>
            return (
              <div
                key={col}
                data-gantt-header-col={col}
                title={col !== 'name' ? t('ドラッグで列を移動', 'Drag to reorder column') : undefined}
                onMouseDown={event => {
                  suppressColumnClick.current = false
                  if (event.button !== 0 || col === 'name' || columnMenuDisabled) return
                  columnDrag.current = { col, startX: event.clientX, moved: false, target: null }
                }}
                className={[
                  'flex-shrink-0 relative flex items-center justify-center border-r border-slate-200 text-xs font-medium text-slate-500 select-none overflow-hidden',
                  isEditable ? (columnGhost ? 'cursor-pointer' : 'cursor-pointer hover:bg-indigo-100') : '',
                  col !== 'name' && !columnMenuDisabled ? 'cursor-grab active:cursor-grabbing' : '',
                  columnGhost?.col === col ? 'opacity-40' : '',
                ].join(' ')}
                style={{ width: effectiveColWidths[col], height: '100%', paddingLeft: 8, paddingRight: 8 }}
                onClick={() => {
                  if (suppressColumnClick.current) { suppressColumnClick.current = false; return }
                  if (!isEditable || tasks.length === 0) return
                  // Select entire column: anchor = first task row, head = last task row
                  setSelectionAnchor({ taskId: tasks[0].id, col })
                  setSelectionHead({ taskId: tasks[tasks.length - 1].id, col })
                  setSelectedCell(null)
                  setSelectedRowId(null)
                  setSelectedRowIds(new Set())
                  gridRef.current?.focus()
                }}
              >
                <span className="flex min-w-0 max-w-full items-center gap-1">
                  {col === 'delay_days' && linkIndicator}
                  <span className="truncate" title={col === 'delay_days' ? t('＋：遅延／−：前倒し、0：予定どおり、空欄：未報告', '+ late / − early, 0 on schedule, blank unreported') : col === 'duration' ? t('数値のみ：日数固定（例 5、1w＝7日）／数値+wd：稼働日数固定（例 5wd）', 'Number only: fixed calendar days (e.g. 5, 1w=7d). Number+wd: fixed working days (e.g. 5wd).') : undefined}>{getColumnLabel(col, locale, customColumns)}</span>
                  {col === 'progress' && linkIndicator}
                </span>
                {renderColumnActions && <div className="ml-auto flex shrink-0 items-center gap-0.5">{renderColumnActions(col)}</div>}
                {/* Drag handle for column resize */}
                <div
                  role="separator" aria-orientation="vertical" aria-label={t(`${getColumnLabel(col, 'ja', customColumns)}の列幅を調整`, `Resize ${getColumnLabel(col, 'en', customColumns)} column`)}
                  title={t('ドラッグで列幅変更・ダブルクリックで内容に合わせる', 'Drag to resize; double-click to fit contents')}
                  className={`absolute right-0 top-0 bottom-0 w-1.5 cursor-col-resize z-10 ${columnGhost ? '' : 'hover:bg-indigo-300'}`}
                  onMouseDown={(e) => handleColResizeMouseDown(col, e)}
                  onClick={(e) => e.stopPropagation()}
                  onDoubleClick={event => {
                    event.preventDefault()
                    event.stopPropagation()
                    colResizingRef.current = null
                    const header = event.currentTarget.parentElement
                    if (!header) return
                    const cells = Array.from(gridRef.current?.querySelectorAll<HTMLElement>(`[data-gantt-col="${col}"]`) ?? [])
                    const width = Math.max(minimumColumnWidth(scope, col), columnContentWidth([header, ...cells]))
                    if (col === 'name') setNameWidth(width)
                    else setColWidths(previous => ({ ...previous, [col]: width }))
                  }}
                />
              </div>
            )
          })}
        </div>

        </GanttColumnMenu>

        {/* Rows */}
        {/* tabIndex={0} でフォーカス可能にし、選択中セルへのキーボード操作を受け取る */}
        <div
          ref={(el) => {
            (gridRef as React.MutableRefObject<HTMLDivElement | null>).current = el
            if (outerScrollRef) (outerScrollRef as React.MutableRefObject<HTMLDivElement | null>).current = el
          }}
          className="flex-1 overflow-y-auto overflow-x-hidden outline-none"
          style={{ scrollbarWidth: scope === 'sheet' ? 'auto' : 'none' }}
          tabIndex={0}
          onKeyDown={handleGridKeyDown}
          onCopy={(e) => {
            if (activeCell || editingEmptyRowIndex !== null || !resolveSelectionRect()) return
            e.preventDefault()
            void handleCellCopy(e.clipboardData)
          }}
          onCut={(e) => {
            if (activeCell || editingEmptyRowIndex !== null || !resolveSelectionRect()) return
            e.preventDefault()
            void handleCellCut(e.clipboardData)
          }}
          onPaste={(e) => {
            if (activeCell || editingEmptyRowIndex !== null) return
            if (!selectedCell && !selectionRange && !selectedEmptyRow) return
            e.preventDefault()
            const text = localCellClipboard.current ?? e.clipboardData.getData('text/plain')
            if (selectedEmptyRow && !selectedCell && !selectionRange) {
              if (permissions?.canEdit) void doPasteIntoEmpty(text, selectedEmptyRow.rowIndex)
            } else {
              void handleCellPaste(text)
            }
          }}
          onMouseDown={(e) => {
            // Commit any active edit when the user clicks anywhere in the grid
            // that is not the editing input itself (e.g. phase rows).
            // Cell clicks are handled more precisely in handleCellMouseDown; this
            // covers the remaining areas where blur is suppressed by preventDefault.
            const cell = activeCellRef.current
            if (!cell) return
            if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return
            const editingTask = tasksRef.current.find((t) => t.id === cell.taskId)
            if (editingTask) void commitEditWithValues(cell, editValueRef.current, editingTask)
          }}
        >
          {timelinePanel?.(nameInset)}
          {visibleRows.length === 0 && emptyMessage && <div className="border-b border-border p-3 text-center text-sm text-muted-foreground">{emptyMessage}</div>}
          {renderedRows.map((entry, visualIndex) => {
            if (entry.kind === 'separator') return <GanttSeparatorRow key={`separator-${entry.separator.id}`} separator={entry.separator}
              height={rowHeight} readOnly={appearanceReadOnly} onChange={onChangeSeparator} onDelete={() => onDeleteSeparator(entry.separator.id)} />
            const { task, wbsNumber } = entry.row

            const cutCols = cellCutRect && cellCutRect.rowIds.includes(task.id)
              ? new Set(cellCutRect.cols)
              : null
            return (
              <TaskRow
                phaseName={task.parent_task_id ? (phaseMap.get(task.parent_task_id) ?? '—') : '—'}
                phaseDelay={collapsedPhaseIds.has(task.id) && task.children.length ? phaseDelayValue(storeTasks, task.id) : null}
                phaseProgress={collapsedPhaseIds.has(task.id) && task.children.length ? phaseProgressValue(storeTasks, task.id) : null}
                cellTextStyles={cellTextStyles}
                dateStyle={dateStyle}
                calendarStyle={calendarStyle}
                key={task.id}
                collapsed={collapsedPhaseIds.has(task.id)}
                collapseDisabled={collapseDisabled}
                onToggleCollapse={handleToggleCollapse}
                task={task}
                rowHeight={rowHeight}
                columns={columns}
                colWidths={effectiveColWidths}
                rowIndex={visualIndex}
                wbsNumber={wbsNumber}
                canEdit={canEditTask(task)}
                activeCell={activeCell}
                selectedCell={selectedCell}
                editValue={editValue}
                isSelected={selectedRowIds.has(task.id)}
                selectionRange={selectionRange}
                wrapText={wrapText}
                isInRowClipboard={rowClipboard !== null && rowClipboard.rows.some((r) => r.id === task.id)}
                rowClipboardMode={rowClipboard?.mode ?? null}
                cellCutCols={cutCols}
                vendorLockedPhaseIds={vendorLockedPhaseIds}
                onEditValueChange={setEditValue}
                onCellClick={selectCell}
                onCellDoubleClick={openCell}
                onCommitEdit={commitEdit}
                onCancelEdit={cancelEdit}
                onKeyDown={handleCellKeyDown}
                onRowDetailClick={(id) => setDetailTaskId(id)}
                onRowSelect={handleRowSelect}
                onContextMenu={handleContextMenu}
                onCellMouseDown={handleCellMouseDown}
                onCellMouseEnter={handleCellMouseEnter}
                onWbsClick={handleTaskWbsClick}
                onWbsMouseDown={handleWbsMouseDown}
                onWbsMouseEnter={handleWbsMouseEnter}
                onHiddenInputRef={handleHiddenInputRef}
                compositionText={selectedCell?.taskId === task.id && selectedCell?.col === 'name' ? compositionText : undefined}
                confirmedText={selectedCell?.taskId === task.id && selectedCell?.col === 'name' ? confirmedText : undefined}
                onHiddenInputCompositionStart={handleHiddenInputCompositionStart}
                onHiddenInputCompositionUpdate={handleHiddenInputCompositionUpdate}
                onHiddenInputCompositionEnd={handleHiddenInputCompositionEnd}
                onHiddenInputChange={handleHiddenInputChange}
                onHiddenInputKeyDown={handleHiddenInputKeyDown}
                onHiddenInputBlur={handleHiddenInputBlur}
                onDatePickerCommit={handleDatePickerCommit}
                onStatusCommit={handleStatusCommit}
              />
            )
          })}

          {(permissions?.role === 'owner' || permissions?.role === 'editor') && (() => {
            const MIN_TOTAL_ROWS = MIN_GANTT_ROWS
            const visibleTaskCount = visibleRows.filter((r) => r.kind === 'task').length
            const emptyRowCount = Math.max(MIN_TOTAL_ROWS - visibleTaskCount, 0) + extraEmptyRows
            // Keep ref in sync so handleGridKeyDown can read the latest count without stale closures
            emptyRowCountRef.current = emptyRowCount
            return Array.from({ length: emptyRowCount }).map((_, i) => (
              <EmptyRow
                key={`empty-${i}`}
                rowHeight={rowHeight}
                columns={columns}
                colWidths={effectiveColWidths}
                rowIndex={renderedRows.length + i}
                isEditing={editingEmptyRowIndex === i}
                editValue={emptyRowValue}
                selectedCol={selectedEmptyRow?.rowIndex === i ? selectedEmptyRow.col : null}
                onEditValueChange={setEmptyRowValue}
                onCommit={() => { void submitEmptyRow() }}
                onCancel={cancelEmptyRow}
                onDoubleClick={() => {
                  setEditingEmptyRowIndex(i)
                  setEmptyRowValue('')
                  setSelectedEmptyRow(null)
                }}
                onCellClick={(col) => {
                  setSelectedEmptyRow({ rowIndex: i, col })
                  setSelectedCell(null)
                  setSelectionAnchor(null)
                  setSelectionHead(null)
                  // Clear row-level selection so previous task highlights are removed
                  setSelectedRowId(null)
                  setSelectedRowIds(new Set())
                  gridRef.current?.focus()
                }}
                onContextMenu={(e) => {
                  e.preventDefault()
                  setEmptyRowContextMenu({ x: e.clientX, y: e.clientY, rowIndex: i })
                }}
                onCompositionStart={() => { isComposingRef.current = true }}
                onCompositionEnd={() => { isComposingRef.current = false }}
                onHiddenCompositionEnd={(text) => {
                  // IME composition completed on the hidden input while the empty row
                  // was selected. Open edit mode and seed it with the confirmed text.
                  isComposingRef.current = false
                  setEditingEmptyRowIndex(i)
                  setEmptyRowValue(text)
                }}
                currentSelection={selectedEmptyRow}
              />
            ))
          })()}
        </div>

        <div className="flex items-center gap-4 px-2 py-1 flex-shrink-0">
          {(permissions?.role === 'owner' || permissions?.role === 'editor') && (
            <button
              type="button"
              className="text-slate-400 hover:text-slate-600 text-sm"
              onClick={() => setExtraEmptyRows((n) => n + 10)}
            >
              {t('+ 10行追加', '+ Add 10 rows')}
            </button>
          )}
        </div>
      </div>

      {detailTask != null && (
        <TaskDetailModal
          task={detailTask}
          open={true}
          onClose={() => setDetailTaskId(null)}
        />
      )}

      {contextMenu != null && (() => {
        const appearanceTargetIds = effectiveSelectedIds.has(contextMenu.taskId) && effectiveSelectedIds.size > 1
          ? [...effectiveSelectedIds]
          : [contextMenu.taskId]
        return (
        <ContextMenu
          key={`${contextMenu.x}:${contextMenu.y}:${contextMenu.insertRows}`}
          insertRows={contextMenu.insertRows}
          allowSeparators={scope === 'gantt'}
          onClose={closeContextMenu}
          sideTask={tasks.find(task => task.id === contextMenu.taskId)?.is_side_task === true}
          onAddChild={scope === 'sheet' && permissions && tasks.some(task => task.id === contextMenu.taskId &&
            canCreateAssignedTask(permissions.role, currentUserId, task, storeTasks)) ? () => {
              closeContextMenu()
              void addChildTask(contextMenu.taskId)
            } : undefined}
          onOpenTaskReview={currentProject && ['owner', 'editor', 'viewer'].includes(permissions?.role ?? '') &&
            tasks.some(task => task.id === contextMenu.taskId && task.name.trim()) ? () => {
              closeContextMenu()
              useUiStore.getState().openTaskReview(currentProject.id, contextMenu.taskId)
            } : undefined}
          onOpenMaterials={currentProject ? () => {
            closeContextMenu()
            useUiStore.getState().setDriveMaterialsTarget({ projectId: currentProject.id, taskId: contextMenu.taskId })
          } : undefined}
          onToggleSideTask={() => {
            const task = useTaskStore.getState().tasks.find(task => task.id === contextMenu.taskId)
            closeContextMenu()
            if (!task || !tasks.some(row => row.id === task.id && canEditTask(row))) return
            void taskRequest('/api/tasks', { method: 'PATCH', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: task.id, version: task.version, is_side_task: !task.is_side_task }),
            }).then(async response => {
              const result = await response.json() as { data?: Task; error?: string }
              if (!response.ok || !result.data) throw new Error(result.error ?? '保存に失敗しました。')
              upsertTask(result.data)
            }).catch(error => window.alert(error instanceof Error ? error.message : '保存に失敗しました。'))
          }}
          cellFormatting={!appearanceReadOnly && !activeCell && onChangeCellTextStyles && contextMenu.rect.rowIds.some(taskId => !storeTasks.find(task => task.id === taskId)?.is_side_task) ? <CellTextMenu key={`${contextMenu.x}:${contextMenu.y}`}
            cells={contextMenu.rect.rowIds.filter(taskId => !storeTasks.find(task => task.id === taskId)?.is_side_task).flatMap(taskId => contextMenu.rect.cols.map(col => ({ taskId, col })))} styles={cellTextStyles}
            onChange={patch => {
              onChangeCellTextStyles(contextMenu.rect.rowIds.filter(taskId => !storeTasks.find(task => task.id === taskId)?.is_side_task).flatMap(taskId => contextMenu.rect.cols.map(col => ({ taskId, col }))), patch)
              closeContextMenu()
            }} /> : undefined}
          onOpenAppearance={scope === 'gantt' && !appearanceReadOnly && onOpenAppearance
            ? () => {
              const anchor = { left: contextMenu.x, top: contextMenu.y, right: contextMenu.x, bottom: contextMenu.y }
              closeContextMenu()
              onOpenAppearance(appearanceTargetIds, anchor)
            } : undefined}
          appearanceTargetCount={appearanceTargetIds.length}
          onInsertSeparatorAbove={scope === 'gantt' && !appearanceReadOnly && !separators.some(separator => separator.taskId === contextMenu.taskId && separator.position === 'before')
            ? () => { closeContextMenu(); onAddSeparator(contextMenu.taskId, 'before') } : undefined}
          onInsertSeparatorBelow={scope === 'gantt' && !appearanceReadOnly && !separators.some(separator => separator.taskId === contextMenu.taskId && separator.position === 'after')
            ? () => { closeContextMenu(); onAddSeparator(contextMenu.taskId, 'after') } : undefined}
          x={contextMenu.x}
          y={contextMenu.y}
          canEdit={tasks.some(t => t.id === contextMenu.taskId && canEditTask(t))}
          hasRowClipboard={rowClipboard !== null}
          rowClipboardMode={rowClipboard?.mode ?? null}
          onInsertAbove={() => {
            closeContextMenu()
            void insertRow(contextMenu.insertTaskIds, 'above')
          }}
          onInsertBelow={() => {
            closeContextMenu()
            void insertRow(contextMenu.insertTaskIds, 'below')
          }}
          onCopy={() => {
            closeContextMenu()
            // System A: cell selection active → copy cells to OS clipboard
            // System B: row selection → copy rows to rowClipboard (blink highlight)
            if (selectionRange || selectedCell) {
              void handleCellCopy()
            } else {
              const rowsToClip = selectedRowIds.has(contextMenu.taskId)
                ? tasks.filter((t) => selectedRowIds.has(t.id)) as TaskWithBaseline[]
                : tasks.filter((t) => t.id === contextMenu.taskId) as TaskWithBaseline[]
              if (rowsToClip.length > 0) setRowClipboard({ rows: rowsToClip, mode: 'copy' })
            }
          }}
          onCut={() => {
            closeContextMenu()
            // System A: cell selection active → deferred cell cut (faded text)
            // System B: row selection → cut rows to rowClipboard (dim)
            if (selectionRange || selectedCell) {
              void handleCellCut()
            } else {
              const rowsToClip = selectedRowIds.has(contextMenu.taskId)
                ? tasks.filter((t) => selectedRowIds.has(t.id)) as TaskWithBaseline[]
                : tasks.filter((t) => t.id === contextMenu.taskId) as TaskWithBaseline[]
              if (rowsToClip.length > 0) setRowClipboard({ rows: rowsToClip, mode: 'cut' })
            }
          }}
          onPaste={() => {
            const taskId = contextMenu.taskId
            closeContextMenu()
            if (rowClipboard) {
              void pasteRows(taskId, 'below')
            } else {
              void handleCellPaste()
            }
          }}
          onPasteAbove={() => {
            closeContextMenu()
            void pasteRows(contextMenu.taskId, 'above')
          }}
          onPasteBelow={() => {
            closeContextMenu()
            void pasteRows(contextMenu.taskId, 'below')
          }}
          onDelete={() => {
            const rect = contextMenu.rect
            closeContextMenu()
            void handleCellDelete(rect)
          }}
          onDeleteRow={() => {
            const taskId = contextMenu.taskId
            closeContextMenu()
            // If the right-clicked task is part of a multi-selection, delete all selected rows.
            // effectiveSelectedIds covers both row-click and cell-drag selections.
            // Otherwise delete just the right-clicked task.
            if (effectiveSelectedIds.has(taskId) && effectiveSelectedIds.size > 1) {
              const idsToDelete = [...effectiveSelectedIds].filter(id => tasks.some(t => t.id === id && canEditTask(t)))
              // Optimistically remove all tasks from store immediately
              setSelectedRowIds(new Set())
              setSelectedRowId(null)
              setSelectionAnchor(null)
              setSelectionHead(null)
              // Fire API deletes in parallel (removeTask calls inside deleteRowWithReorder are idempotent)
              void Promise.all(idsToDelete.map(id => deleteRowWithReorder(id)))
            } else {
              void deleteRowWithReorder(taskId)
            }
          }}
        />
        )
      })()}

      {emptyRowContextMenu != null && (
        <EmptyRowContextMenu
          x={emptyRowContextMenu.x}
          y={emptyRowContextMenu.y}
          rowIndex={emptyRowContextMenu.rowIndex}
          onAddTask={(rowIndex) => {
            closeEmptyRowContextMenu()
            setEditingEmptyRowIndex(rowIndex)
            setEmptyRowValue('')
            setSelectedEmptyRow(null)
          }}
          onPaste={(rowIndex) => {
            closeEmptyRowContextMenu()
            navigator.clipboard.readText().then((t) => void doPasteIntoEmpty(t, rowIndex)).catch(() => {
              // Cannot read OS clipboard; silently ignore
            })
          }}
        />
      )}
      <DurationModeConfirmDialog pending={pendingDurationConfirm} />
    </>
  )
}
