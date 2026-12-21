'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { ChevronDown, ChevronUp, ChevronsUpDown, IndentDecrease, IndentIncrease, Search, X } from 'lucide-react'
import { createColumnHelper, getCoreRowModel, getSortedRowModel, useReactTable, type SortingState } from '@tanstack/react-table'
import { ProjectDisplayControls } from '@/components/project/ProjectDisplayControls'
import { ProjectTaskVisibilityMenu } from '@/components/project/TaskVisibilityMenu'
import { GanttLeftPanel } from '@/components/gantt/GanttLeftPanel'
import { useBaselineOverlay } from '@/components/gantt/hooks/useBaselineOverlay'
import { useGanttTextSettings } from '@/components/gantt/GanttTextSettings'
import { UndoRedoButtons } from '@/components/shared/UndoRedoButtons'
import { Button } from '@/components/ui/button'
import { SheetColumnFilterPopover } from './SheetColumnFilterPopover'
import { useLocale, useT } from '@/components/i18n/LocaleController'
import { usePermissions } from '@/hooks/usePermissions'
import { useProjectViewState } from '@/hooks/useProjectViewState'
import { useUndoRedo } from '@/hooks/useUndoRedo'
import { useVisibleTasks } from '@/hooks/useVisibleTasks'
import { useTaskStore } from '@/store/taskStore'
import { useProjectStore } from '@/store/projectStore'
import { useUiStore } from '@/store/uiStore'
import { useBarAppearanceStore } from '@/store/barAppearanceStore'
import { DEFAULT_BAR_PREFERENCES } from '@/lib/utils/barAppearance'
import type { GanttSeparator } from '@/lib/utils/ganttSeparators'
import type { CustomColumnDefinition } from '@/lib/utils/customColumns'
import { DEFAULT_CALENDAR_STYLE } from '@/lib/utils/calendarStyle'
import { TASK_PANEL_FONT_FAMILIES } from '@/lib/utils/ganttTextSettings'
import { updateCellTextStyles } from '@/lib/utils/cellTextStyle'
import { getColumnLabel } from '@/lib/utils/customColumns'
import { formatTaskDuration, parseDurationInput } from '@/lib/utils/taskDuration'
import { canMoveVendorHierarchy } from '@/lib/utils/taskResponsibility'
import { planHierarchy, type HierarchyDirection } from '@/lib/utils/taskHierarchy'
import { saveHierarchy } from '@/lib/taskHierarchyClient'
import { confirmParentDates } from '@/lib/confirmParentDates'
import { isGanttShortcutTarget, resolveGanttShortcutAction } from '@/lib/utils/ganttKeyboardShortcuts'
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
import type { GanttColKey, TaskWithBaseline } from '@/types'

const columnHelper = createColumnHelper<TaskWithBaseline>()
const EMPTY_COLLAPSED = new Set<string>()
const NO_SEPARATORS: GanttSeparator[] = []
const NO_CUSTOM_COLUMNS: CustomColumnDefinition[] = []
const noop = () => {}

export function TaskSheet() {
  const t = useT()
  const locale = useLocale()
  const textSettings = useGanttTextSettings()
  const storeTasks = useTaskStore(state => state.tasks)
  const permissions = usePermissions()
  const projectId = useProjectStore(state => state.currentProject?.id ?? '')
  const currentUserId = useProjectStore(state => state.currentUserId)
  const members = useProjectStore(state => state.members)
  const vendorCompanies = useProjectStore(state => state.vendorCompanies)
  const sheetColumns = useUiStore(state => state.sheetColumns)
  const preferences = useBarAppearanceStore(state => state.preferences[projectId] ?? DEFAULT_BAR_PREFERENCES)
  const appearanceStatus = useBarAppearanceStore(state => state.status[projectId])
  const loadAppearance = useBarAppearanceStore(state => state.load)
  const saveAppearance = useBarAppearanceStore(state => state.save)
  const canManageAppearance = permissions.role === 'owner' || permissions.role === 'editor'
  const canEditAppearance = !!projectId && !!appearanceStatus && !appearanceStatus.loading && !appearanceStatus.error && canManageAppearance
  const calendarStyle = preferences.calendarStyle ?? DEFAULT_CALENDAR_STYLE
  const customColumns = preferences.customColumns ?? NO_CUSTOM_COLUMNS
  useEffect(() => {
    if (projectId) void loadAppearance(projectId)
  }, [projectId, loadAppearance])

  const visibleTasks = useVisibleTasks()
  const allRows = useBaselineOverlay()
  const baseTasks = useMemo(() => {
    const ids = new Set(visibleTasks.map(task => task.id))
    return allRows.filter(task => ids.has(task.id))
  }, [visibleTasks, allRows])
  const [sheetFilter, setSheetFilter] = useState<SheetFilterState>(() => loadSheetFilters(projectId))
  const [filterProject, setFilterProject] = useState(projectId)
  if (filterProject !== projectId) {
    setFilterProject(projectId)
    setSheetFilter(loadSheetFilters(projectId))
  }
  useEffect(() => {
    if (filterProject === projectId) saveSheetFilters(projectId, sheetFilter)
  }, [projectId, filterProject, sheetFilter])

  const filterContext = useMemo(() => createSheetFilterContext({
    allTasks: storeTasks, vendorCompanies, members, calendarStyle, locale,
  }), [storeTasks, vendorCompanies, members, calendarStyle, locale])
  const tasks = useMemo(() => applySheetFilters(baseTasks, sheetFilter, filterContext, sheetColumns),
    [baseTasks, sheetFilter, filterContext, sheetColumns])
  const filtersActive = hasActiveSheetFilters(sheetFilter, sheetColumns)
  const filterOptions = useMemo(() => new Map(sheetColumns.map(col => [
    col, getSheetColumnFilterOptions(baseTasks, col, sheetFilter, filterContext, sheetColumns),
  ])), [baseTasks, sheetColumns, sheetFilter, filterContext])

  const [sorting, setSorting] = useProjectViewState<SortingState>('sheet-sorting', [])
  const activeSorting = useMemo(() => sorting.filter(item => sheetColumns.includes(item.id as GanttColKey)), [sorting, sheetColumns])
  const sortingColumns = useMemo(() => [
    columnHelper.accessor('name', { id: 'name' }),
    columnHelper.accessor('status', { id: 'status' }),
    columnHelper.accessor('start_date', { id: 'start_date' }),
    columnHelper.accessor('end_date', { id: 'end_date' }),
    columnHelper.accessor(task => formatTaskDuration(task, calendarStyle, { isPhase: task.children.length > 0 }), {
      id: 'duration', sortingFn: (a, b) => (parseDurationInput(String(a.getValue('duration') ?? '')) ?? -1)
        - (parseDurationInput(String(b.getValue('duration') ?? '')) ?? -1),
    }),
    columnHelper.accessor('progress', { id: 'progress' }),
    columnHelper.accessor('delay_days', { id: 'delay_days' }),
    columnHelper.accessor('updated_at', { id: 'updated_at' }),
    ...customColumns.map(col => columnHelper.accessor(task => task.custom_fields?.[col.key] ?? '', { id: col.key })),
  ], [calendarStyle, customColumns])
  const table = useReactTable({
    data: tasks, columns: sortingColumns, state: { sorting: activeSorting }, onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(), getSortedRowModel: getSortedRowModel(), getRowId: task => task.id,
  })
  const sortedRows = table.getRowModel().rows
  const sortedTasks = useMemo(() => sortedRows.map(row => row.original), [sortedRows])
  const [collapsed, setCollapsed] = useProjectViewState<string[]>('sheet-collapsed-tasks', [])
  const collapsedPhaseIds = useMemo(() => activeSorting.length ? EMPTY_COLLAPSED : new Set(collapsed), [collapsed, activeSorting.length])
  const toggleCollapse = useCallback((id: string) => setCollapsed(previous =>
    previous.includes(id) ? previous.filter(item => item !== id) : [...previous, id]), [setCollapsed])

  const [selectedTaskIds, setSelectedTaskIds] = useState<string[]>([])
  const [cellEditing, setCellEditing] = useState(false)
  const [hierarchyBusy, setHierarchyBusy] = useState(false)
  const [hierarchyError, setHierarchyError] = useState('')
  const editingRef = useRef(false)
  const hierarchyBusyRef = useRef(false)
  const onEditingChange = useCallback((editing: boolean) => {
    editingRef.current = editing
    setCellEditing(editing)
  }, [])
  const { pushCommand, undo, redo, canUndo, canRedo } = useUndoRedo(() => editingRef.current || hierarchyBusyRef.current)
  const canEditHierarchy = ['owner', 'editor', 'vendor'].includes(permissions.role)
  const hierarchyPlans = useMemo(() => {
    const plans: Partial<Record<HierarchyDirection, ReturnType<typeof planHierarchy>>> = {}
    if (!canEditHierarchy || activeSorting.length) return plans
    for (const direction of ['indent', 'outdent'] as const) {
      try {
        const positions = planHierarchy(storeTasks, selectedTaskIds, direction)
        if (permissions.role !== 'vendor' || canMoveVendorHierarchy(currentUserId, storeTasks, positions)) plans[direction] = positions
      } catch { /* unavailable operation */ }
    }
    return plans
  }, [storeTasks, selectedTaskIds, permissions.role, currentUserId, canEditHierarchy, activeSorting.length])
  const changeHierarchy = useCallback(async (direction: HierarchyDirection) => {
    if (!projectId || editingRef.current || hierarchyBusyRef.current) return
    const positions = hierarchyPlans[direction]
    if (!positions) return
    hierarchyBusyRef.current = true
    setHierarchyBusy(true)
    setHierarchyError('')
    try {
      if (!await confirmParentDates(storeTasks, positions.flatMap(position => position.parent_task_id ? [position.parent_task_id] : []))) return
      const before = storeTasks.map(({ id, parent_task_id, display_order }) => ({ id, parent_task_id, display_order }))
      await saveHierarchy(projectId, positions, before)
      pushCommand({ type: 'hierarchy', projectId, before, after: positions })
    } catch (error) {
      setHierarchyError(error instanceof Error ? error.message : t('階層を変更できませんでした。', 'Failed to change hierarchy.'))
    } finally {
      hierarchyBusyRef.current = false
      setHierarchyBusy(false)
    }
  }, [projectId, hierarchyPlans, storeTasks, pushCommand, t])
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.defaultPrevented || editingRef.current || hierarchyBusyRef.current || !isGanttShortcutTarget(event.target)) return
      const action = resolveGanttShortcutAction(event)
      if ((action === 'indent' || action === 'outdent') && hierarchyPlans[action]) {
        event.preventDefault()
        void changeHierarchy(action)
      }
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [hierarchyPlans, changeHierarchy])

  const panelRef = useRef<HTMLDivElement>(null)
  const [panelWidth, setPanelWidth] = useState(0)
  useEffect(() => {
    const panel = panelRef.current
    if (!panel) return
    const measure = () => setPanelWidth(panel.clientWidth)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(panel)
    return () => observer.disconnect()
  }, [])

  const renderColumnActions = (col: GanttColKey) => {
    const column = table.getAllLeafColumns().find(item => item.id === col)
    const sorted = column?.getIsSorted()
    const SortIcon = sorted === 'asc' ? ChevronUp : sorted === 'desc' ? ChevronDown : ChevronsUpDown
    const name = getColumnLabel(col, locale, customColumns)
    return <>
      {column?.getCanSort() && <button type="button" aria-label={t(`${name}を並べ替え`, `Sort by ${name}`)}
        title={t('並べ替え', 'Sort')} className="inline-flex size-5 shrink-0 items-center justify-center rounded hover:bg-muted"
        onMouseDown={event => event.stopPropagation()} onClick={event => { event.stopPropagation(); column.getToggleSortingHandler()?.(event) }}>
        <SortIcon className={'size-3 ' + (sorted ? 'text-indigo-600' : 'text-muted-foreground')} />
      </button>}
      <SheetColumnFilterPopover columnLabel={name} options={filterOptions.get(col) ?? []}
        selectedValues={sheetFilter.columns[col]} onChange={next => setSheetFilter(previous => {
          const columns = { ...previous.columns }
          if (next === undefined) delete columns[col]
          else columns[col] = next
          return { ...previous, columns }
        })} />
    </>
  }

  return <div className="flex h-full min-h-0 flex-col" style={{
    '--gantt-panel-font-size': `${textSettings.panel}px`,
    '--gantt-panel-font-family': TASK_PANEL_FONT_FAMILIES[textSettings.panelFont ?? 'system'],
  } as CSSProperties}>
    <div className="workspace-toolbar flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <UndoRedoButtons canUndo={canUndo} canRedo={canRedo} onUndo={undo} onRedo={redo} />
        <ProjectDisplayControls />
        <ProjectTaskVisibilityMenu />
        {canEditHierarchy && <>
          <Button variant="outline" size="icon-sm" aria-label={t('階層を上げる', 'Outdent')}
            title={t('階層を上げる (Option+Shift+←)', 'Outdent (Option+Shift+Left)')}
            disabled={cellEditing || hierarchyBusy || !hierarchyPlans.outdent} onMouseDown={event => event.preventDefault()}
            onClick={() => void changeHierarchy('outdent')}><IndentDecrease className="size-4" aria-hidden="true" /></Button>
          <Button variant="outline" size="icon-sm" aria-label={t('階層を下げる', 'Indent')}
            title={t('階層を下げる (Option+Shift+→)', 'Indent (Option+Shift+Right)')}
            disabled={cellEditing || hierarchyBusy || !hierarchyPlans.indent} onMouseDown={event => event.preventDefault()}
            onClick={() => void changeHierarchy('indent')}><IndentIncrease className="size-4" aria-hidden="true" /></Button>
        </>}
        <span className="workspace-border mx-0.5 h-5 border-l" aria-hidden="true" />
        <div className="relative flex items-center">
          <Search className="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground" aria-hidden="true" />
          <input type="text" value={sheetFilter.query} onChange={event => setSheetFilter(previous => ({ ...previous, query: event.target.value }))}
            onKeyDown={event => {
              if (event.key === 'Escape' && sheetFilter.query) {
                event.stopPropagation()
                setSheetFilter(previous => ({ ...previous, query: '' }))
              }
            }} placeholder={t('シートを絞り込み...', 'Filter sheet...')} aria-label={t('シートをキーワードで絞り込み', 'Filter sheet by keyword')}
            className="h-8 w-44 rounded-md border border-border bg-background pl-8 pr-7 text-xs sm:w-52" />
          {sheetFilter.query && <button type="button" aria-label={t('検索条件をクリア', 'Clear keyword filter')} className="absolute right-2 text-muted-foreground"
            onClick={() => setSheetFilter(previous => ({ ...previous, query: '' }))}><X className="size-3.5" /></button>}
        </div>
        {filtersActive && <>
          <span className="inline-flex h-8 items-center rounded-md border border-indigo-200 bg-indigo-50 px-2.5 text-xs font-medium text-indigo-700 tabular-nums">{t(`${tasks.length} / ${baseTasks.length} 件`, `${tasks.length} / ${baseTasks.length}`)}</span>
          <Button variant="outline" size="sm" onClick={() => setSheetFilter(EMPTY_SHEET_FILTER_STATE)}><X className="size-3.5" />{t('フィルター解除', 'Clear filters')}</Button>
        </>}
        {activeSorting.length > 0 && <Button variant="outline" size="sm" onClick={() => setSorting([])}>{t('並べ替えを解除', 'Clear sort')}</Button>}
      </div>
    </div>
    {hierarchyError && <p role="alert" className="border-b px-3 py-2 text-sm text-red-600">{hierarchyError}</p>}
    <div ref={panelRef} className="gantt-task-panel min-h-0 flex-1 overflow-x-auto overflow-y-hidden bg-white">
      <GanttLeftPanel scope="sheet" preserveRowOrder={activeSorting.length > 0} renderColumnActions={renderColumnActions}
        emptyMessage={filtersActive ? t('フィルター条件に一致するタスクがありません', 'No tasks match the active filters') : t('タスクがありません', 'No tasks')}
        cellTextStyles={preferences.cellTextStyles}
        onChangeCellTextStyles={(cells, patch) => {
          if (!canEditAppearance) return
          const latest = useBarAppearanceStore.getState().preferences[projectId] ?? DEFAULT_BAR_PREFERENCES
          void saveAppearance(projectId, { ...latest, cellTextStyles: updateCellTextStyles(latest.cellTextStyles, cells, patch) })
        }}
        dateStyle={textSettings.panelDateStyle} calendarStyle={calendarStyle} collapsedPhaseIds={collapsedPhaseIds}
        collapseReadOnly={activeSorting.length > 0} onTogglePhaseCollapse={toggleCollapse}
        separators={NO_SEPARATORS} onAddSeparator={noop} onChangeSeparator={noop} onDeleteSeparator={noop}
        appearanceReadOnly={!canEditAppearance} columnMenuDisabled={cellEditing || hierarchyBusy}
        tasks={sortedTasks} rowHeight={32} headerHeight={40} columns={sheetColumns} customColumns={customColumns}
        permissions={permissions} pushCommand={pushCommand} onEditingChange={onEditingChange} onChangeHierarchy={changeHierarchy}
        onSelectedRowsChange={setSelectedTaskIds} containerWidth={panelWidth} members={members} />
    </div>
  </div>
}
