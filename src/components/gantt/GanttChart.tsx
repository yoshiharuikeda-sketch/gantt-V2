'use client'

import { ProjectDisplayControls } from '@/components/project/ProjectDisplayControls'
import { ProjectTaskVisibilityMenu } from '@/components/project/TaskVisibilityMenu'
import { UndoRedoButtons } from '@/components/shared/UndoRedoButtons'

import { updateCellTextStyles } from '@/lib/utils/cellTextStyle'
import { toLayoutPixels } from '@/lib/utils/appZoom'
import { TASK_PANEL_FONT_FAMILIES } from '@/lib/utils/ganttTextSettings'
import { useGanttTextSettings } from './GanttTextSettings'
import './gantt-text.css'
import { useRef, useEffect, useLayoutEffect, useMemo, useState, useCallback } from 'react'
import { TooltipProvider } from '@/components/ui/tooltip'
import { Button } from '@/components/ui/button'
import { ScheduleShiftDialog } from './ScheduleShiftDialog'
import { GanttPeriodPicker, type GanttDateRange } from './GanttPeriodPicker'
import { IndentIncrease, IndentDecrease, Minus, Plus, SlidersHorizontal } from 'lucide-react'
import { useUiStore } from '@/store/uiStore'
import { useProjectStore } from '@/store/projectStore'
import { useTaskStore } from '@/store/taskStore'
import { getTimelineRange } from '@/lib/ganttUtils'
import { ganttPeriodViewport, ganttRangeViewport } from '@/lib/utils/ganttPeriodViewport'
import { addDays, format } from 'date-fns'
import { differenceInDays, parseISO } from '@/lib/utils/dateUtils'
import { tokyoTodayIso } from '@/lib/utils/taskDuration'
import { createTimelineAxis, fitAxisWindow, FOLD_WIDTH, readFoldedRanges, type FoldedDateRange } from '@/lib/utils/timelineAxis'
import { OverviewEditor, newOverviewItem } from './OverviewEditor'
import { OverviewTaskPicker } from './OverviewTaskPicker'
import { OverviewCanvas } from './OverviewCanvas'
import { isPeriodShape, layoutOverview, resolveOverview, type OverviewItem } from '@/lib/utils/overviewTimeline'
import { useTimelinePanel } from './useTimelinePanel'
import { timelineBoundaryLines, timelineColumns, timelineShadeBands } from '@/lib/utils/timelineColumns'
import { DEFAULT_CALENDAR_STYLE, calendarShadeCss, shadeColorForKind, type CalendarStyleSettings } from '@/lib/utils/calendarStyle'
import { useGanttDrag } from './hooks/useGanttDrag'
import { useBaselineOverlay } from './hooks/useBaselineOverlay'
import { GanttHeader } from './GanttHeader'
import { buildProgressLineVertices, ganttRowProgressTarget } from '@/lib/utils/progressLine'
import { TodayLine, TodayLineStroke } from './TodayLine'
import { TimelineViewportProvider } from './TimelineViewport'
import { DEFAULT_TODAY_LINE, type TodayLineAppearance } from '@/lib/utils/todayLineAppearance'
import { GanttBar } from './GanttBar'
import { TaskDetailModal } from '@/components/task/TaskDetailModal'
import type { PopupAnchor } from '@/lib/utils/popupPlacement'
import { selectBar, barContextTargets } from '@/lib/utils/bulkBarAppearance'
import { BarAppearanceSettings } from './BarAppearanceSettings'
import { BarAppearanceContextMenu } from './BarAppearanceContextMenu'
import { toggleCollapsedPhase } from '@/lib/utils/collapsedPreferences'
import { useBarAppearanceStore } from '@/store/barAppearanceStore'
import { DEFAULT_BAR_PREFERENCES, resolveBarAppearance } from '@/lib/utils/barAppearance'
import { DEFAULT_ELAPSED_TIME, isElapsedTimeActive, validIsoDate, type ElapsedTimeSettings } from '@/lib/utils/elapsedTime'
import { GanttLeftPanel } from './GanttLeftPanel'
import { useVisibleTasks } from '@/hooks/useVisibleTasks'
import { useProjectViewState } from '@/hooks/useProjectViewState'
import { useUndoRedo } from '@/hooks/useUndoRedo'
import { planHierarchy, type HierarchyDirection } from '@/lib/utils/taskHierarchy'
import { collapsedRows } from '@/lib/utils/collapsedTasks'
import { interleaveGanttSeparators, MAX_GANTT_SEPARATORS, type GanttSeparator } from '@/lib/utils/ganttSeparators'
import { CollapsedPhaseBar } from './CollapsedPhaseBar'
import { confirmParentDates } from '@/lib/confirmParentDates'
import { saveHierarchy } from '@/lib/taskHierarchyClient'
import { syncVerticalScroll } from '@/lib/utils/syncVerticalScroll'
import { MIN_GANTT_ROWS } from '@/lib/utils/ganttRows'
import { canEditAssignedTask, canMoveVendorHierarchy } from '@/lib/utils/taskResponsibility'
import { isGanttShortcutTarget, resolveGanttShortcutAction } from '@/lib/utils/ganttKeyboardShortcuts'
import { planWorkingDurationHolidayRecalc, type WorkingDurationRecalcChange } from '@/lib/utils/taskDuration'
import { patchTasks } from '@/lib/taskMutationClient'
import { DurationModeConfirmDialog, type PendingDurationModeConfirm } from './DurationModeConfirmDialog'
import { HolidayDurationRecalcDialog, type PendingHolidayRecalc } from './HolidayDurationRecalcDialog'
import { useLocale, useT } from '@/components/i18n/LocaleController'
import type { ZoomLevel } from '@/types'

const ROW_HEIGHT = 32
// Default width accommodates all columns (WBS col 36 + sum of default column widths)
const INITIAL_LEFT_PANEL_WIDTH = 666
const MIN_LEFT_PANEL_WIDTH = 200
const MAX_LEFT_PANEL_WIDTH = 900
const MIN_ROWS = MIN_GANTT_ROWS
const ZOOM_WIDTHS = [2, 3, 4, 5, 7, 10, 14, 20, 28, 40, 56, 80]

export function GanttChart() {
  const textSettings = useGanttTextSettings()
  const locale = useLocale()
  const t = useT()
  const filteredTasks = useVisibleTasks()
  const dayWidth = useUiStore((s) => s.dayWidth)
  const zoomLevel: ZoomLevel = dayWidth >= 28 ? 'day' : dayWidth >= 7 ? 'week' : 'month'
  const ganttColumns = useUiStore((s) => s.ganttColumns)
  const setDayWidth = useUiStore((s) => s.setDayWidth)
  const permissions = useProjectStore((s) => s.permissions)
  const currentProject = useProjectStore((s) => s.currentProject)
  const currentUserId = useProjectStore(s => s.currentUserId)
  const canManageAppearance = permissions?.role === 'owner' || permissions?.role === 'editor'
  const appearanceKey = currentProject?.id ?? null
  const preferences = useBarAppearanceStore(s => appearanceKey ? s.preferences[appearanceKey] ?? DEFAULT_BAR_PREFERENCES : DEFAULT_BAR_PREFERENCES)
  const collapsedPhaseIds = useMemo(() => new Set(preferences.collapsedPhaseIds ?? []), [preferences.collapsedPhaseIds])
  const loadAppearance = useBarAppearanceStore(s => s.load)
  const saveAppearance = useBarAppearanceStore(s => s.save)
  const appearanceStatus = useBarAppearanceStore(s => appearanceKey ? s.status[appearanceKey] : undefined)
  const canEditAppearance = !!appearanceKey && !!appearanceStatus && !appearanceStatus.loading && !appearanceStatus.error &&
    canManageAppearance
  useEffect(() => {
    if (!appearanceKey) return
    const refresh = () => { void loadAppearance(appearanceKey, canManageAppearance && currentUserId ? `gantt-bars:${currentUserId}:${appearanceKey}` : undefined, canManageAppearance && currentUserId ? `gantt-collapsed:${currentUserId}:${appearanceKey}` : undefined) }
    refresh()
    window.addEventListener('focus', refresh)
    const interval = window.setInterval(refresh, 30_000)
    return () => { window.removeEventListener('focus', refresh); window.clearInterval(interval) }
  }, [appearanceKey, loadAppearance, canManageAppearance, currentUserId])
  const [appearanceOpen, setAppearanceOpen] = useState(false)
  const [shiftAnchorId, setShiftAnchorId] = useState<string | null>(null)
  const appearanceButtonRef = useRef<HTMLButtonElement>(null)
  const closeAppearance = () => { setAppearanceOpen(false); appearanceButtonRef.current?.focus() }
  const [barMenu, setBarMenu] = useState<{ taskId: string; taskIds?: string[]; anchorRect: PopupAnchor } | null>(null)
  const closeBarMenu = useCallback(() => setBarMenu(null), [])
  const openBarMenu = (e: React.MouseEvent<HTMLDivElement>, taskId: string) => {
    if (!appearanceKey || !canEditAppearance) return
    e.preventDefault()
    e.stopPropagation()
    const bounds = e.currentTarget.getBoundingClientRect()
    e.currentTarget.focus({ preventScroll: true })
    setSelectedBarIds(ids => barContextTargets(ids.filter(id => selectableBarIds.has(id)), taskId))
    setBarMenu({ taskId, anchorRect: { left: bounds.left, top: bounds.top, right: bounds.right, bottom: bounds.bottom } })
  }
  const openTaskAppearanceMenu = useCallback((taskIds: string[], anchorRect: PopupAnchor) => {
    if (!appearanceKey || !canEditAppearance || taskIds.length === 0) return
    setBarMenu({ taskId: taskIds[0], taskIds, anchorRect })
  }, [appearanceKey, canEditAppearance])
  const foldedRanges = useMemo(() => readFoldedRanges(preferences.foldedRanges), [preferences.foldedRanges])
  const separators = useMemo(() => preferences.separators ?? [], [preferences.separators])
  const saveSeparators = (next: GanttSeparator[]) => {
    if (appearanceKey && canEditAppearance) void saveAppearance(appearanceKey, { ...preferences, separators: next })
  }
  const addSeparator = (taskId: string, position: 'before' | 'after') => {
    if (separators.some(separator => separator.taskId === taskId && separator.position === position)) return
    if (separators.length >= MAX_GANTT_SEPARATORS) { window.alert(t('区切り行は500行まで追加できます。', 'You can add up to 500 separator rows.')); return }
    saveSeparators([...separators, { id: crypto.randomUUID(), taskId, position, showLine: true }])
  }
  const barMenuTask = filteredTasks.find(t => t.id === barMenu?.taskId)
  const members = useProjectStore((s) => s.members)
  const storeTasks = useTaskStore((s) => s.tasks)

  // activeCellRef is set by GanttLeftPanel; we hold a ref here so the useUndoRedo
  // isEditing check can read it without stale closures.
  const hierarchyBusyRef = useRef(false)
  const [cellEditing, setCellEditing] = useState(false)
  const activeCellRef = useRef(false)
  const onEditingChange = useCallback((editing: boolean) => {
    activeCellRef.current = editing
    setCellEditing(editing)
  }, [])
  const { pushCommand, undo, redo, canUndo, canRedo, error: undoError } = useUndoRedo(() => activeCellRef.current || hierarchyBusyRef.current)
  const commitAppearance = (next: typeof preferences) => {
    if (!appearanceKey || !canEditAppearance) return
    void saveAppearance(appearanceKey, next)
  }


  const tasksWithBaseline = useBaselineOverlay()

  const scrollRef = useRef<HTMLDivElement>(null)
  const leftScrollRef = useRef<HTMLDivElement>(null)
  const leftPanelRef = useRef<HTMLDivElement>(null)
  // Points to the inner scrollable grid div inside GanttLeftPanel (not the outer container).
  // The outer container (leftScrollRef) has h-full children and never overflows,
  // so scroll events only fire on the inner grid — we sync against that instead.
  const leftGridRef = useRef<HTMLDivElement>(null)

  // Panel resize state – persisted to localStorage
  // Server and first client render must use identical widths.
  const [leftWidth, setLeftWidth, recordLeftWidth, initializeLeftWidth] = useProjectViewState('panel-width', INITIAL_LEFT_PANEL_WIDTH)
  const [leftWidthLoaded, setLeftWidthLoaded] = useState(false)
  useEffect(() => {
    try {
      const stored = localStorage.getItem('gantt-left-panel-width')
      const parsed = stored === null ? INITIAL_LEFT_PANEL_WIDTH : Number(stored)
      if (Number.isFinite(parsed) && parsed >= MIN_LEFT_PANEL_WIDTH && parsed <= MAX_LEFT_PANEL_WIDTH) {
        initializeLeftWidth(parsed)
      }
    } finally {
      setLeftWidthLoaded(true)
    }
  }, [initializeLeftWidth])
  const isDraggingPanel = useRef(false)
  const [contentWidthLimit, setContentWidthLimit] = useState<number | null>(null)

  // `measuredLeftWidth` tracks the actual rendered width of the left panel so that
  // GanttLeftPanel receives the correct `containerWidth` from the very first render,
  // avoiding column misalignment before any drag interaction.
  const [measuredLeftWidth, setMeasuredLeftWidth] = useState<number>(leftWidth)

  useLayoutEffect(() => {
    const el = leftPanelRef.current
    if (!el) return

    // Set the initial measured width immediately from the DOM
    setMeasuredLeftWidth(toLayoutPixels(el.getBoundingClientRect().width))

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (entry) {
        setMeasuredLeftWidth(entry.contentRect.width)
      }
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const dragStartX = useRef(0)
  const dragStartWidth = useRef(0)

  const [selectedBarIds, setSelectedBarIds] = useState<string[]>([])
  const [barDetailId, setBarDetailId] = useState<string | null>(null)
  const barPointer = useRef<{ x: number; y: number; moved: boolean } | null>(null)
  const barDetail = filteredTasks.find(task => task.id === barDetailId)
  const barIdAt = (target: EventTarget | null) => target instanceof Element ? target.closest<HTMLElement>('[data-gantt-bar]')?.dataset.ganttBar : undefined
  const [selectedTaskIds, setSelectedTaskIds] = useState<string[]>([])
  const [hierarchyBusy, setHierarchyBusy] = useState(false)
  const [hierarchyError, setHierarchyError] = useState<string | null>(null)
  const hierarchyPlans = useMemo(() => {
    const result: Partial<Record<HierarchyDirection, ReturnType<typeof planHierarchy>>> = {}
    for (const direction of ['indent', 'outdent'] as const) {
      try {
        const positions = planHierarchy(storeTasks, selectedTaskIds, direction)
        if (permissions?.role !== 'vendor' || canMoveVendorHierarchy(currentUserId, storeTasks, positions)) result[direction] = positions
      } catch { /* unavailable operation */ }
    }
    return result
  }, [storeTasks, selectedTaskIds, permissions, currentUserId])
  const changeHierarchy = useCallback(async (direction: HierarchyDirection) => {
    if (!currentProject || activeCellRef.current || hierarchyBusyRef.current) return
    const positions = hierarchyPlans[direction]
    if (!positions) return
    hierarchyBusyRef.current = true
    setHierarchyBusy(true)
    setHierarchyError(null)
    try {
      if (!await confirmParentDates(storeTasks, positions.flatMap(p => p.parent_task_id ? [p.parent_task_id] : []))) return
      const before = storeTasks.map(({ id, parent_task_id, display_order }) => ({ id, parent_task_id, display_order }))
      await saveHierarchy(currentProject.id, positions, before)
      pushCommand({ type: 'hierarchy', projectId: currentProject.id, before, after: positions })
    } catch (error) {
      setHierarchyError(error instanceof Error ? error.message : t('階層を変更できませんでした。', 'Failed to change hierarchy.'))
    } finally {
      hierarchyBusyRef.current = false
      setHierarchyBusy(false)
    }
  }, [currentProject, hierarchyPlans, storeTasks, pushCommand, t])

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.defaultPrevented || activeCellRef.current || hierarchyBusyRef.current) return
      if (!!barMenu || !!barDetail || !!shiftAnchorId) return
      if (!isGanttShortcutTarget(event.target)) return
      const shortcut = resolveGanttShortcutAction(event)
      if (shortcut !== 'indent' && shortcut !== 'outdent') return
      if (!hierarchyPlans[shortcut]) return
      event.preventDefault()
      void changeHierarchy(shortcut)
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [barMenu, barDetail, shiftAnchorId, hierarchyPlans, changeHierarchy])

  const onPanelDividerMouseDown = useCallback((e: React.MouseEvent) => {
    isDraggingPanel.current = true
    dragStartX.current = e.clientX
    dragStartWidth.current = measuredLeftWidth
    e.preventDefault()
  }, [measuredLeftWidth])

  // Persist panel width to localStorage whenever it changes
  useEffect(() => {
    if (!leftWidthLoaded) return
    localStorage.setItem('gantt-left-panel-width', String(leftWidth))
  }, [leftWidth, leftWidthLoaded])

  const zoomAnchor = useRef<{ day: number; viewportRatio: number } | null>(null)
  const centeredTimeline = useRef<string | null>(null)
  const initialFitPending = useRef(true)
  const [periodDays, setPeriodDays] = useProjectViewState<10 | 36 | GanttDateRange | null>('period-days', null)
  const [periodBounds, setPeriodBounds] = useProjectViewState<{ start: string; end: string } | null>('period-bounds', null)
  const allowedSources = useVisibleTasks(true)
  const sideTaskIds = useMemo(() => new Set(tasksWithBaseline.filter(task => task.is_side_task).map(task => task.id)), [tasksWithBaseline])
  const sources = useMemo(() => {
    const ids = new Set(allowedSources.map(task => task.id))
    return tasksWithBaseline.filter(task => !task.is_side_task && ids.has(task.id))
  }, [allowedSources, tasksWithBaseline])
  const menuSource = barMenu ? sources.find(task => task.id === barMenu.taskId) : undefined
  const [pickingTasks, setPickingTasks] = useState(false)
  const overview = preferences.timelines?.[0]
  const timelineName = overview?.name || t('タイムライン', 'Timeline')
  const items = overview?.items ?? []
  const editableItems = items.filter(item => !item.taskId || !sideTaskIds.has(item.taskId))
  const [editor, setEditor] = useState<{ item: OverviewItem; anchor?: PopupAnchor } | null>(null)
  const editing = editor?.item
  function setEditing(item: OverviewItem | null, anchor?: PopupAnchor) {
    setEditor(item ? { item, anchor } : null)
  }
  const resolved = useMemo(() => resolveOverview(overview?.items ?? [], sources), [overview, sources])
  const preview = useMemo(() => {
    if (!editing || !canEditAppearance) return resolved
    const draft = {
      ...editing,
      label: editing.label.trim() || (editing.taskId ? '' : t('表示名', 'Label')),
      end: isPeriodShape(editing.shape) ? editing.end : editing.start,
    }
    const [item] = resolveOverview([draft], sources)
    if (!item) return resolved
    return resolved.some(row => row.id === item.id)
      ? resolved.map(row => row.id === item.id ? item : row)
      : [...resolved, item]
  }, [editing, canEditAppearance, resolved, sources, t])
  function saveItems(next: OverviewItem[], newName?: string) {
    if (!appearanceKey || !canEditAppearance) return
    const current = useBarAppearanceStore.getState().preferences[appearanceKey] ?? preferences
    const first = current.timelines?.[0]
    const name = newName ?? first?.name
    const timelines = [{ id: first?.id ?? crypto.randomUUID(), ...(name ? { name } : {}), items: next }, ...(current.timelines?.slice(1) ?? [])]
    void saveAppearance(appearanceKey, { ...current, timelines })
  }
  function nameField(inPanel: boolean) {
    return <input key={overview?.name ?? ''} aria-label={t('タイムライン名', 'Timeline name')}
      className={inPanel
        ? 'w-full min-w-0 truncate rounded bg-transparent text-left text-base font-semibold tracking-wide placeholder:text-current hover:bg-background/70 focus:bg-background focus:ring-1 focus:ring-primary'
        : 'rounded-md border bg-background px-3 py-2'}
      title={timelineName} readOnly={!canEditAppearance} maxLength={100} defaultValue={overview?.name ?? ''}
      placeholder={t('タイムライン', 'Timeline')}
      onMouseDown={e => e.stopPropagation()}
      onCopy={e => e.stopPropagation()} onCut={e => e.stopPropagation()} onPaste={e => e.stopPropagation()}
      onKeyDown={e => {
        e.stopPropagation()
        if (e.nativeEvent.isComposing || e.keyCode === 229) return
        if (e.key === 'Escape') e.currentTarget.value = overview?.name ?? ''
        if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur()
      }}
      onBlur={e => {
        const name = e.currentTarget.value.trim()
        e.currentTarget.value = name
        if (name !== (overview?.name ?? '')) saveItems(items, name)
      }} />
  }
  const baseRange = useMemo(() => getTimelineRange([...filteredTasks, ...resolved.map(item => ({
    start_date: item.start, end_date: item.end,
  }))]), [filteredTasks, resolved])
  const { start: timelineStart, end: timelineEnd } = useMemo(() => ({
    start: new Date(Math.min(baseRange.start.getTime(), (periodBounds ? new Date(periodBounds.start).getTime() : undefined) ?? Infinity)),
    end: new Date(Math.max(baseRange.end.getTime(), (periodBounds ? new Date(periodBounds.end).getTime() : undefined) ?? -Infinity)),
  }), [baseRange, periodBounds])
  const totalDays = differenceInDays(timelineEnd, timelineStart) + 1
  const [foldWidth, setFoldWidth] = useProjectViewState('fold-width', FOLD_WIDTH)
  const axis = useMemo(() => createTimelineAxis(timelineStart, totalDays, dayWidth, foldedRanges, foldWidth), [timelineStart, totalDays, dayWidth, foldedRanges, foldWidth])
  const overviewHeight = useMemo(() => layoutOverview(preview, axis).height, [preview, axis])
  const panel = useTimelinePanel(appearanceKey, currentUserId, overviewHeight)
  const timeline = editing && panel.collapsed ? { ...panel, collapsed: false, height: Math.max(144, Math.min(360, overviewHeight + 8)) } : panel
  const totalWidth = axis.width
  const timelineKey = `${timelineStart.getTime()}:${JSON.stringify(foldedRanges)}`
  const changeZoom = (direction: -1 | 1) => {
    const nextWidth = direction === 1
      ? ZOOM_WIDTHS.find(width => width > dayWidth)
      : [...ZOOM_WIDTHS].reverse().find(width => width < dayWidth)
    if (nextWidth === undefined) return
    initialFitPending.current = false
    setPeriodDays(null)
    const viewport = scrollRef.current
    if (viewport) zoomAnchor.current = { day: axis.dayAtX(viewport.scrollLeft + viewport.clientWidth / 2), viewportRatio: 1 / 2 }
    setDayWidth(nextWidth)
  }
  useLayoutEffect(() => {
    const viewport = scrollRef.current
    if (viewport && zoomAnchor.current !== null) {
      viewport.scrollLeft = Math.max(0, axis.xAtDay(zoomAnchor.current.day) - viewport.clientWidth * zoomAnchor.current.viewportRatio)
      zoomAnchor.current = null
      centeredTimeline.current = timelineKey
    }
  }, [axis, timelineKey, totalWidth])
  const fitTimeline = useCallback((remember: boolean) => {
    const viewport = scrollRef.current
    if (!viewport || viewport.clientWidth <= 0) return false
    // Include the timeline's date margins and allow sub-2px days for long projects.
    const baseDays = differenceInDays(baseRange.end, baseRange.start) + 1
    if (baseDays <= 0) return false
    const fit = fitAxisWindow(createTimelineAxis(baseRange.start, baseDays, 1, foldedRanges), 0, baseDays, viewport.clientWidth)
    const widthChanged = useUiStore.getState().dayWidth !== fit.dayWidth
    const foldChanged = foldWidth !== fit.foldWidth
    if (widthChanged || foldChanged || periodBounds) zoomAnchor.current = { day: 0, viewportRatio: 0 }
    else centeredTimeline.current = timelineKey
    viewport.scrollLeft = 0
    if (periodDays !== null) setPeriodDays(null, remember)
    if (periodBounds !== null) setPeriodBounds(null, remember)
    if (foldChanged) setFoldWidth(fit.foldWidth, remember)
    if (widthChanged) setDayWidth(fit.dayWidth, remember)
    return true
  }, [baseRange, foldedRanges, foldWidth, periodBounds, timelineKey, periodDays, setPeriodDays, setPeriodBounds, setFoldWidth, setDayWidth])

  useEffect(() => {
    const viewport = scrollRef.current
    if (!initialFitPending.current || !viewport || !leftWidthLoaded || !appearanceKey) return
    const apply = () => {
      if (!initialFitPending.current) return
      if (useProjectStore.getState().currentProject?.id !== appearanceKey) return
      if (!fitTimeline(false)) return
      // The first fit can use cached settings; repeat once the shared timeline and folded periods have loaded.
      const status = useBarAppearanceStore.getState().status[appearanceKey]
      if (status && !status.loading) initialFitPending.current = false
    }
    const frame = requestAnimationFrame(apply)
    const observer = new ResizeObserver(apply)
    observer.observe(viewport)
    return () => { cancelAnimationFrame(frame); observer.disconnect() }
  }, [fitTimeline, leftWidthLoaded, appearanceKey, appearanceStatus?.loading])

  const fitPeriod = (days: 10 | 36) => {
    const viewport = scrollRef.current
    if (!viewport || viewport.clientWidth <= 0) return
    initialFitPending.current = false
    const next = ganttPeriodViewport(days, viewport.clientWidth, new Date(), timelineStart, timelineEnd)
    setPeriodDays(days)
    const expanded = createTimelineAxis(next.start, differenceInDays(next.end, next.start) + 1, next.dayWidth, foldedRanges)
    const fit = fitAxisWindow(expanded, next.startDay, next.startDay + days, viewport.clientWidth)
    setFoldWidth(fit.foldWidth)
    zoomAnchor.current = { day: next.startDay, viewportRatio: 0 }
    setPeriodBounds({ start: next.start.toISOString(), end: next.end.toISOString() })
    setDayWidth(fit.dayWidth)
  }
  const fitCustomPeriod = (range: GanttDateRange) => {
    const viewport = scrollRef.current
    if (!viewport || viewport.clientWidth <= 0) return
    initialFitPending.current = false
    const next = ganttRangeViewport(parseISO(range.start), parseISO(range.end), viewport.clientWidth, baseRange.start, baseRange.end)
    const expanded = createTimelineAxis(next.start, differenceInDays(next.end, next.start) + 1, next.dayWidth, foldedRanges)
    const fit = fitAxisWindow(expanded, next.startDay, next.startDay + next.days, viewport.clientWidth)
    setPeriodDays(range)
    setFoldWidth(fit.foldWidth)
    zoomAnchor.current = { day: next.startDay, viewportRatio: 0 }
    setPeriodBounds({ start: next.start.toISOString(), end: next.end.toISOString() })
    setDayWidth(fit.dayWidth)
  }
  useEffect(() => {
    const viewport = scrollRef.current
    if (!viewport || initialFitPending.current || !periodDays) return
    const observer = new ResizeObserver(() => {
      const days = periodDays
      if (!days || viewport.clientWidth <= 0) return
      const next = typeof days === 'number' ? ganttPeriodViewport(days, viewport.clientWidth, new Date(), timelineStart, timelineEnd)
        : ganttRangeViewport(parseISO(days.start), parseISO(days.end), viewport.clientWidth, timelineStart, timelineEnd)
      const fit = fitAxisWindow(axis, next.startDay, next.startDay + next.days, viewport.clientWidth)
      const width = fit.dayWidth
      if (Math.abs(width - useUiStore.getState().dayWidth) < 0.001 && Math.abs(fit.foldWidth - foldWidth) < 0.001) return
      setFoldWidth(fit.foldWidth, false)
      zoomAnchor.current = { day: next.startDay, viewportRatio: 0 }
      setDayWidth(width, false)
    })
    observer.observe(viewport)
    return () => observer.disconnect()
  }, [axis, foldWidth, timelineStart, timelineEnd, setDayWidth, periodDays, setFoldWidth])

  const saveFoldedRanges = (next: FoldedDateRange[]) => {
    if (!appearanceKey || !canEditAppearance) return
    initialFitPending.current = false
    const viewport = scrollRef.current
    if (viewport) zoomAnchor.current = { day: axis.dayAtX(viewport.scrollLeft), viewportRatio: 0 }
    setPeriodDays(null)
    setFoldWidth(FOLD_WIDTH)
    saveAppearance(appearanceKey, { ...preferences, foldedRanges: readFoldedRanges(next) })
  }

  const [pendingDurationConfirm, setPendingDurationConfirm] = useState<PendingDurationModeConfirm | null>(null)
  const [pendingHolidayRecalc, setPendingHolidayRecalc] = useState<PendingHolidayRecalc | null>(null)
  const [holidayRecalcBusy, setHolidayRecalcBusy] = useState(false)
  const calendarStyle = preferences.calendarStyle ?? DEFAULT_CALENDAR_STYLE
  const { draggingTaskId, ghostDates, groupGhostDates, onMouseDown, onMouseMove, onMouseUp } = useGanttDrag(
    axis,
    permissions,
    scrollRef,
    calendarStyle,
    pending => setPendingDurationConfirm({
      ...pending,
      onChooseCalendar: () => { setPendingDurationConfirm(null); pending.onChooseCalendar() },
      onChooseWorkingNew: () => { setPendingDurationConfirm(null); pending.onChooseWorkingNew() },
      onCancel: () => { setPendingDurationConfirm(null); pending.onCancel() },
    }),
  )

  // Attach global mouse events for bar drag and panel resize
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      const start = barPointer.current
      if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) >= 4) start.moved = true
      onMouseMove(e)
      if (isDraggingPanel.current) {
        const delta = toLayoutPixels(e.clientX - dragStartX.current)
        const next = Math.min(contentWidthLimit ?? MAX_LEFT_PANEL_WIDTH, MAX_LEFT_PANEL_WIDTH, Math.max(MIN_LEFT_PANEL_WIDTH, dragStartWidth.current + delta))
        setLeftWidth(next, false)
      }
    }
    const handleMouseUp = () => {
      onMouseUp()
      if (isDraggingPanel.current) recordLeftWidth(dragStartWidth.current, leftWidth)
      isDraggingPanel.current = false
    }
    window.addEventListener('mousemove', handleMouseMove)
    window.addEventListener('mouseup', handleMouseUp)
    return () => {
      window.removeEventListener('mousemove', handleMouseMove)
      window.removeEventListener('mouseup', handleMouseUp)
    }
  }, [onMouseMove, onMouseUp, leftWidth, recordLeftWidth, setLeftWidth, contentWidthLimit])

  // Sync vertical scroll.
  // leftGridRef points to the inner scrollable div inside GanttLeftPanel (gridRef there).
  // The outer container (leftScrollRef) never overflows because GanttLeftPanel fills it
  // with h-full, so scroll events only fire on the inner grid element.
  useEffect(() => {
    const right = scrollRef.current
    const left = leftGridRef.current
    if (!right || !left) return

    const leftPanel = leftScrollRef.current
    if (!leftPanel) return
    const onRightScroll = () => syncVerticalScroll(left, right, right.scrollTop)
    const onLeftScroll = () => syncVerticalScroll(left, right, left.scrollTop)
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.shiftKey || !event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return
      event.preventDefault()
      const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? ROW_HEIGHT
        : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? left.clientHeight : 1
      // Apply one wheel gesture to both panes before either native scroll can diverge.
      syncVerticalScroll(left, right, left.scrollTop + event.deltaY * unit)
    }

    right.addEventListener('scroll', onRightScroll)
    left.addEventListener('scroll', onLeftScroll)
    right.addEventListener('wheel', onWheel, { passive: false })
    leftPanel.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      right.removeEventListener('scroll', onRightScroll)
      left.removeEventListener('scroll', onLeftScroll)
      right.removeEventListener('wheel', onWheel)
      leftPanel.removeEventListener('wheel', onWheel)
    }
  }, [ganttColumns])

  // Position today when a timeline is first loaded.
  useEffect(() => {
    if (!scrollRef.current || initialFitPending.current) return
    if (centeredTimeline.current === timelineKey) return
    centeredTimeline.current = timelineKey
    const todayX = axis.xAtDay(axis.offset(new Date()))
    const centerOffset = scrollRef.current.clientWidth / 2
    scrollRef.current.scrollLeft = Math.max(0, todayX - centerOffset)
  }, [axis, timelineKey])

  const gridColumns = useMemo(() => timelineColumns(axis, zoomLevel, locale, calendarStyle.weekStartsOn), [axis, zoomLevel, locale, calendarStyle.weekStartsOn])
  const shadeBands = useMemo(() => timelineShadeBands(axis, zoomLevel, calendarStyle), [axis, zoomLevel, calendarStyle])
  const boundaryLines = useMemo(() => timelineBoundaryLines(axis, zoomLevel, calendarStyle.emphasizeBoundaries, calendarStyle.weekStartsOn), [axis, zoomLevel, calendarStyle.emphasizeBoundaries, calendarStyle.weekStartsOn])

  const todayX = axis.xAtDay(axis.offset(new Date()))

  const displayRows = useMemo(() => {
    const filteredIds = new Set(filteredTasks.map((t) => t.id))
    const visibleTasks = tasksWithBaseline.filter((t) => filteredIds.has(t.id))
    const padCount = Math.max(0, MIN_ROWS - visibleTasks.length)
    return { tasks: visibleTasks, emptyCount: padCount }
  }, [tasksWithBaseline, filteredTasks])

  const taskRows = useMemo(() => collapsedRows(displayRows.tasks, collapsedPhaseIds), [displayRows.tasks, collapsedPhaseIds])
  const visibleRows = useMemo(() => interleaveGanttSeparators(taskRows, separators), [taskRows, separators])
  const [leftRowCount, setLeftRowCount] = useState(0)
  const selectableBarIds = new Set(visibleRows.flatMap(entry => {
    if (entry.kind === 'separator') return []
    const { task, collapsed, leaves } = entry.row
    if (collapsed) return leaves.filter(leaf => leaf.start_date && leaf.end_date && axis.bar(leaf.start_date, leaf.end_date)).map(leaf => leaf.id)
    if (!task.start_date || !task.end_date || !axis.bar(task.start_date, task.end_date)) return []
    if (task.children.length && resolveBarAppearance(preferences, task, 'phase').hidden) return []
    return [task.id]
  }))
  const activeBarIds = selectedBarIds.filter(id => selectableBarIds.has(id))
  const totalRows = Math.max(leftRowCount, Math.max(MIN_ROWS, taskRows.length) + visibleRows.length - taskRows.length)
  const totalHeight = totalRows * ROW_HEIGHT
  const todayDate = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Tokyo' })
  const earliestTaskStartDate = useMemo(() => {
    const starts = storeTasks.map(t => t.start_date).filter((d): d is string => validIsoDate(d)).sort()
    return starts[0] ?? null
  }, [storeTasks])
  const defaultElapsedStartDate = validIsoDate(currentProject?.start_date) ? currentProject.start_date : earliestTaskStartDate ?? todayDate
  const activeElapsedTime = isElapsedTimeActive(preferences.elapsedTime) ? preferences.elapsedTime : undefined
  const saveElapsedTime = (patch: Partial<ElapsedTimeSettings>) => {
    if (!appearanceKey || !canEditAppearance) return
    const latest = useBarAppearanceStore.getState().preferences[appearanceKey] ?? DEFAULT_BAR_PREFERENCES
    const current = latest.elapsedTime ?? DEFAULT_ELAPSED_TIME
    void saveAppearance(appearanceKey, { ...latest, elapsedTime: { ...current, ...patch } })
  }
  const saveTodayLine = (todayLine: TodayLineAppearance) => {
    if (!appearanceKey || !canEditAppearance) return
    const latest = useBarAppearanceStore.getState().preferences[appearanceKey] ?? DEFAULT_BAR_PREFERENCES
    void saveAppearance(appearanceKey, { ...latest, todayLine })
  }
  const saveCalendarStyle = (patch: Partial<CalendarStyleSettings>) => {
    if (!appearanceKey || !canEditAppearance) return
    const latest = useBarAppearanceStore.getState().preferences[appearanceKey] ?? DEFAULT_BAR_PREFERENCES
    const prevStyle = latest.calendarStyle ?? DEFAULT_CALENDAR_STYLE
    const nextStyle: CalendarStyleSettings = { ...prevStyle, ...patch }
    void saveAppearance(appearanceKey, { ...latest, calendarStyle: nextStyle })

    const holidayChanged =
      'shadedWeekdays' in patch
      || 'shadeHolidays' in patch
      || 'customHolidays' in patch
      || 'customWorkdays' in patch
    if (holidayChanged && permissions?.canEdit && currentProject) {
      const projectTasks = useTaskStore.getState().tasks.filter(t => t.project_id === currentProject.id)
      const plan = planWorkingDurationHolidayRecalc(projectTasks, prevStyle, nextStyle)
      if (plan.incompleteChanges.length + plan.completedChanges.length > 0) {
        setPendingHolidayRecalc(plan)
      }
    }
  }
  const applyHolidayRecalc = async (changes: WorkingDurationRecalcChange[]) => {
    if (!changes.length || holidayRecalcBusy) return
    setHolidayRecalcBusy(true)
    try {
      await patchTasks(changes.map(({ id, version, start_date, end_date }) => ({ id, version, start_date, end_date })))
      const byId = new Map(changes.map(c => [c.id, { start_date: c.start_date, end_date: c.end_date }]))
      useTaskStore.setState(state => ({
        tasks: state.tasks.map(row => (byId.has(row.id) ? { ...row, ...byId.get(row.id) } : row)),
      }))
      setPendingHolidayRecalc(null)
    } catch (error) {
      window.alert(error instanceof Error ? error.message : t('日程の再計算に失敗しました。', 'Failed to recalculate dates.'))
    } finally {
      setHolidayRecalcBusy(false)
    }
  }
  const lineAppearance = preferences.todayLine ?? DEFAULT_TODAY_LINE
  const showTodayLine = !axis.isHidden(new Date()) || lineAppearance.mode === 'progress'
  const todayAnchorX = Math.max(0, Math.min(totalWidth, todayX))
  const progressPoints = buildProgressLineVertices(
    todayAnchorX,
    0,
    totalHeight,
    visibleRows.map((entry, index) => {
      const target = entry.kind === 'separator'
        ? null
        : ganttRowProgressTarget(entry.row.task, entry.row.collapsed, storeTasks, todayDate)
      const pointX = target === null
        ? null
        : Math.max(0, Math.min(totalWidth, axis.xAtDay(axis.offset(target.startDate) + target.offsetDays)))
      return {
        topY: index * ROW_HEIGHT,
        bottomY: (index + 1) * ROW_HEIGHT,
        pointX,
      }
    }),
  ).map(point => `${point.x},${point.y}`).join(' ')


  return (
    <div className="flex flex-col h-full overflow-hidden select-none"
      style={{ '--gantt-panel-font-size': `${textSettings.panel}px`, '--gantt-panel-font-family': TASK_PANEL_FONT_FAMILIES[textSettings.panelFont ?? 'system'], '--gantt-chart-font-size': `${textSettings.chart}px` } as React.CSSProperties}
      onKeyDown={e => {
        if (e.key === 'Escape' && !barMenu && !barDetail) setSelectedBarIds([])
      }}>
      {pickingTasks && canEditAppearance && <OverviewTaskPicker tasks={sources} items={items}
        onClose={() => setPickingTasks(false)}
        onAdd={tasks => {
          saveItems([...items, ...tasks.map(task => newOverviewItem(todayDate, task))])
          setPickingTasks(false)
          timeline.show()
        }} />}
      {editing && canEditAppearance && <OverviewEditor item={editing} onChange={item => setEditing(item, editor?.anchor)} anchorRect={editor?.anchor} tasks={sources}
        existing={items.some(item => item.id === editing.id)} onClose={() => setEditing(null)}
        onSave={next => {
          const remaining = items.filter(item => item.id !== editing.id)
          saveItems(!next ? remaining : remaining.length === items.length ? [...items, next] :
            items.map(item => item.id === next.id ? next : item))
          if (!next) setEditing(null)
          timeline.show()
        }} />}
      {barDetail && <TaskDetailModal task={barDetail} open onClose={() => setBarDetailId(null)} />}
      {barMenu && barMenuTask && canEditAppearance && <BarAppearanceContextMenu key={`${barMenu.taskId}:${barMenu.taskIds?.join(',') ?? ''}`}
        groupIds={displayRows.tasks.filter(task => task.children.length > 0).map(task => task.id)}
        milestoneIds={displayRows.tasks.filter(task => task.children.length === 0 && task.start_date && task.start_date === task.end_date).map(task => task.id)}
        anchorRect={barMenu.anchorRect} selectedIds={barMenu.taskIds ?? barContextTargets(activeBarIds, barMenuTask.id)}
        isGroup={displayRows.tasks.some(t => t.id === barMenuTask.id && t.children.length > 0)} task={barMenuTask} preferences={preferences}
        onAddToTimeline={menuSource?.start_date && menuSource.end_date && menuSource.start_date <= menuSource.end_date ? () => {
          saveItems([...items, newOverviewItem(todayDate, menuSource)])
          closeBarMenu()
          timeline.show()
        } : undefined}
        onShiftSchedule={() => { setShiftAnchorId(barMenuTask.id); closeBarMenu() }}
        onChange={commitAppearance} onClose={closeBarMenu} />}
      {shiftAnchorId && currentProject && storeTasks.find(task => task.id === shiftAnchorId) && <ScheduleShiftDialog
        projectId={currentProject.id} anchor={storeTasks.find(task => task.id === shiftAnchorId)!}
        tasks={storeTasks.filter(task => task.project_id === currentProject.id)} onClose={() => setShiftAnchorId(null)} />}
      {/* Top bar */}
      <div className="workspace-toolbar flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <UndoRedoButtons canUndo={canUndo} canRedo={canRedo} onUndo={undo} onRedo={redo} />
          <ProjectDisplayControls />
          <ProjectTaskVisibilityMenu />
          {(permissions?.role === 'owner' || permissions?.role === 'editor' || permissions?.role === 'vendor') && <>
            <span className="inline-flex" title={t('階層を上げる (Option+Shift+←)', 'Outdent (Option+Shift+Left)')}>
            <Button variant="outline" size="icon-sm" aria-label={t('階層を上げる', 'Outdent')} disabled={cellEditing || hierarchyBusy || !hierarchyPlans.outdent}
              onMouseDown={e => e.preventDefault()} onClick={() => void changeHierarchy('outdent')} title={t('階層を上げる (Option+Shift+←)', 'Outdent (Option+Shift+Left)')}>
              <IndentDecrease className="h-4 w-4" aria-hidden="true" />
            </Button>
            </span>
            <span className="inline-flex" title={t('階層を下げる (Option+Shift+→)', 'Indent (Option+Shift+Right)')}>
            <Button variant="outline" size="icon-sm" aria-label={t('階層を下げる', 'Indent')} disabled={cellEditing || hierarchyBusy || !hierarchyPlans.indent}
              onMouseDown={e => e.preventDefault()} onClick={() => void changeHierarchy('indent')} title={t('階層を下げる (Option+Shift+→)', 'Indent (Option+Shift+Right)')}>
              <IndentIncrease className="h-4 w-4" aria-hidden="true" />
            </Button>
            </span>
          </>}
          {appearanceKey && <Button ref={appearanceButtonRef} variant="outline" size="sm" aria-expanded={appearanceOpen} aria-controls="bar-appearance-panel"
            onClick={() => setAppearanceOpen(open => !open)}><SlidersHorizontal className="size-3.5" />{t('表示設定', 'Appearance')}</Button>}

        </div>
        <div className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-1">
          <div data-period-controls role="group" aria-label={t('表示期間', 'Visible period')} className="flex items-stretch overflow-hidden rounded-md border border-border bg-background [&>button]:min-w-10 [&>button]:rounded-none [&>button]:border-0 [&>button+button]:border-l [&>button+button]:border-border">
          <Button variant="ghost" size="xs" title={t('工程全体の期間を画面幅に合わせる', 'Fit full schedule to viewport width')} aria-label={t('工程全体を表示', 'Fit entire schedule')}
            disabled={draggingTaskId !== null} onClick={() => { initialFitPending.current = false; fitTimeline(true) }}>
            {t('全体', 'All')}
          </Button>
          <Button variant="ghost" size="xs" aria-label={t('月間表示', 'Month view')} title={t('今日の3日前から36日間を表示', 'Show 36 days starting 3 days before today')}
            disabled={draggingTaskId !== null} onClick={() => fitPeriod(36)}>{t('月間', 'Month')}</Button>
          <Button variant="ghost" size="xs" aria-label={t('週間表示', 'Week view')} title={t('今日の1日前から10日間を表示', 'Show 10 days starting 1 day before today')}
            disabled={draggingTaskId !== null} onClick={() => fitPeriod(10)}>{t('週間', 'Week')}</Button>
          <GanttPeriodPicker disabled={draggingTaskId !== null} range={periodDays && typeof periodDays === 'object' ? periodDays : undefined} onSelect={fitCustomPeriod} />
          </div>
          <Button variant="outline" size="xs" aria-label={t('チャートを縮小', 'Zoom out')} title={t('縮小して広い期間を表示', 'Zoom out to show a wider range')}
            disabled={dayWidth <= ZOOM_WIDTHS[0] || draggingTaskId !== null} onClick={() => changeZoom(-1)}>
            <Minus className="h-3.5 w-3.5" />
          </Button>
          <span className="w-12 text-center text-xs tabular-nums text-slate-600" aria-live="polite">
            {Number((dayWidth / 14 * 100).toPrecision(3))}%
          </span>
          <Button variant="outline" size="xs" aria-label={t('チャートを拡大', 'Zoom in')} title={t('拡大して細かく表示', 'Zoom in for more detail')}
            disabled={dayWidth >= ZOOM_WIDTHS[ZOOM_WIDTHS.length - 1] || draggingTaskId !== null} onClick={() => changeZoom(1)}>
            <Plus className="h-3.5 w-3.5" />
          </Button>

        </div>
      </div>

      {(!appearanceStatus || appearanceStatus.loading) && <p role="status" className="px-3 text-xs text-muted-foreground">
        {t('表示設定を読み込み中…', 'Loading appearance settings…')}
      </p>}
      {(hierarchyError || undoError) && <p role="alert" className="px-3 py-2 text-sm text-red-700 bg-red-50">{hierarchyError || undoError}</p>}
      {/* Main area */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row" style={{ pointerEvents: hierarchyBusy ? 'none' : undefined }} aria-busy={hierarchyBusy}>
        <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
        {/* Left panel */}
        <div
          ref={(node) => {
            // Attach both the scroll ref and the measurement ref to the same element
            ;(leftScrollRef as React.MutableRefObject<HTMLDivElement | null>).current = node
            ;(leftPanelRef as React.MutableRefObject<HTMLDivElement | null>).current = node
          }}
          className="gantt-task-panel flex-shrink-0 bg-white z-10 overflow-y-auto overflow-x-auto"
          style={{ width: contentWidthLimit === null ? leftWidth : Math.min(leftWidth, contentWidthLimit), maxWidth: '65%', scrollbarWidth: 'none' }}
        >
          <GanttLeftPanel
            cellTextStyles={preferences.cellTextStyles}
            onChangeCellTextStyles={(cells, patch) => {
              if (!appearanceKey || !canEditAppearance) return
              const latest = useBarAppearanceStore.getState().preferences[appearanceKey] ?? DEFAULT_BAR_PREFERENCES
              commitAppearance({ ...latest, cellTextStyles: updateCellTextStyles(latest.cellTextStyles, cells, patch) })
            }}
            dateStyle={textSettings.panelDateStyle}
            calendarStyle={calendarStyle}
            getDefaultInsertStartDate={() => {
              const today = tokyoTodayIso()
              const viewport = scrollRef.current
              if (!viewport || viewport.clientWidth <= 0) return today
              const visStart = format(axis.dateAtX(viewport.scrollLeft), 'yyyy-MM-dd')
              const visEnd = format(axis.dateAtX(viewport.scrollLeft + viewport.clientWidth), 'yyyy-MM-dd')
              if (today >= visStart && today <= visEnd) return today
              const startDay = Math.ceil(axis.dayAtX(viewport.scrollLeft))
              const endDay = Math.floor(axis.dayAtX(viewport.scrollLeft + viewport.clientWidth))
              const margin = endDay - startDay >= 4 ? 1 : 0
              return format(addDays(axis.start, startDay + margin), 'yyyy-MM-dd')
            }}
            collapsedPhaseIds={collapsedPhaseIds}
            onTogglePhaseCollapse={id => {
              if (!appearanceKey || !canEditAppearance) return
              const latest = useBarAppearanceStore.getState().preferences[appearanceKey] ?? DEFAULT_BAR_PREFERENCES
              void saveAppearance(appearanceKey, toggleCollapsedPhase(latest, id))
            }}
            separators={separators}
            onAddSeparator={addSeparator}
            onChangeSeparator={next => saveSeparators(separators.map(separator => separator.id === next.id ? next : separator))}
            onDeleteSeparator={id => saveSeparators(separators.filter(separator => separator.id !== id))}
            appearanceReadOnly={!canEditAppearance}
            columnMenuDisabled={cellEditing || hierarchyBusy}
            customColumns={preferences.customColumns ?? []}
            tasks={displayRows.tasks}
            rowHeight={ROW_HEIGHT}
            columns={ganttColumns}
            permissions={permissions}
            pushCommand={pushCommand}
            onEditingChange={onEditingChange}
            onChangeHierarchy={changeHierarchy}
            onSelectedRowsChange={setSelectedTaskIds}
            containerWidth={measuredLeftWidth}
            onContentWidthLimitChange={setContentWidthLimit}
            members={members}
            outerScrollRef={leftGridRef}
            onRowCountChange={setLeftRowCount}
            timelinePanel={nameInset => timeline.visible && <div className={`${timeline.pinned ? 'sticky top-0' : 'relative'} z-10 border-b bg-slate-50`}
              style={{ height: timeline.height }} onKeyDown={e => e.stopPropagation()}>
              <div className="flex h-full items-center gap-2 pr-2 text-left"
                style={{ width: Math.max(measuredLeftWidth, nameInset + 80), maxWidth: '100%', paddingLeft: nameInset, paddingBottom: timeline.collapsed ? 0 : 6 }}>
                {canEditAppearance ? nameField(true) :
                  <span className="truncate text-base font-semibold tracking-wide" title={timelineName}>{timelineName}</span>}
                {canEditAppearance && <Button variant="outline" size="icon-sm" className="size-6 shrink-0"
                  aria-label={t('タイムラインにタスクを追加', 'Add tasks to timeline')}
                  title={t('タイムラインにタスクを追加', 'Add tasks to timeline')}
                  onClick={() => setPickingTasks(true)}><Plus className="size-4" /></Button>}
              </div>
              {timeline.handle}
            </div>}
            headerHeight={activeElapsedTime ? 80 : 56}
            onOpenAppearance={openTaskAppearanceMenu}
          />
        </div>

        {/* Drag divider between left panel and timeline */}
        <div
          className="flex-shrink-0 border-l border-r border-slate-200 cursor-col-resize hover:bg-blue-100 active:bg-blue-200 transition-colors z-20"
          style={{ width: 5 }}
          onMouseDown={onPanelDividerMouseDown}
        />

        {/* Right panel: timeline */}
        <div ref={scrollRef} className="gantt-chart-text min-w-0 flex-1 overflow-auto"
          onMouseDownCapture={e => {
            if (e.button !== 0) return
            barPointer.current = { x: e.clientX, y: e.clientY, moved: false }
            if (e.target instanceof Element) e.target.closest<HTMLElement>('[data-gantt-bar]')?.focus({ preventScroll: true })
          }}
          onClick={e => {
            const start = barPointer.current
            barPointer.current = null
            if (start && (start.moved || Math.hypot(e.clientX - start.x, e.clientY - start.y) >= 4)) return
            const id = barIdAt(e.target)
            if (id) setSelectedBarIds(ids => selectBar(ids.filter(value => selectableBarIds.has(value)), id, e.metaKey || e.ctrlKey))
            else if (e.target instanceof Element && e.target.closest('[data-gantt-body]')) setSelectedBarIds([])
          }}
          onDoubleClick={e => { const id = barIdAt(e.target); if (id && !barPointer.current?.moved) setBarDetailId(id) }}
          onKeyDown={e => {
            const id = barIdAt(e.target)
            if (id && (e.key === ' ' || e.key === 'Enter')) {
              e.preventDefault()
              setSelectedBarIds(ids => selectBar(ids.filter(value => selectableBarIds.has(value)), id, e.metaKey || e.ctrlKey))
            }
          }}>

          {/* Match the left pane's 28px add-row footer so its last row stays reachable. */}
          <div style={{ width: totalWidth, minWidth: totalWidth, overflow: 'clip', paddingBottom: 28 }}>
            {/* Sticky header */}
            <div className="sticky top-0 z-20">
              <GanttHeader key={zoomLevel} axis={axis} columns={gridColumns} foldedRanges={foldedRanges}
                elapsedTime={activeElapsedTime}
                calendarStyle={calendarStyle}
                zoomLevel={zoomLevel}
                disabled={draggingTaskId !== null || !canEditAppearance}
                onFold={range => saveFoldedRanges([...foldedRanges, range])}
                onRestore={range => saveFoldedRanges(foldedRanges.filter(item => item.start !== range.start || item.end !== range.end))}
                onRestoreAll={() => saveFoldedRanges([])} />
            </div>

            {timeline.visible && <div className={`${timeline.pinned ? 'sticky' : 'relative'} z-[15] overflow-hidden border-b bg-white`}
              style={{ height: timeline.height, top: timeline.pinned ? (activeElapsedTime ? 80 : 56) : undefined }}>
              {gridColumns.map(col => <div key={col.key} aria-hidden="true" className="pointer-events-none absolute inset-y-0 border-r border-slate-100"
                style={{ left: col.x, width: col.width }} />)}
              {boundaryLines.map(line => <div key={line.key} aria-hidden="true"
                className={`pointer-events-none absolute inset-y-0 border-l ${line.level === 'week' ? 'workspace-grid-week' : 'workspace-grid-major'}`}
                style={{ left: line.x, borderLeftWidth: line.level === 'year' ? 2 : line.level === 'month' ? 1.5 : 1 }} />)}
              {!timeline.collapsed && <div className="absolute inset-x-0 top-0 bottom-1.5 overflow-y-auto overflow-x-hidden">
                <OverviewCanvas axis={axis} items={preview}
                  onAdd={canEditAppearance ? (start, end, anchor) => setEditing(end
                    ? { ...newOverviewItem(start), end, shape: 'bar' }
                    : newOverviewItem(start), anchor) : undefined}
                  onEdit={canEditAppearance ? (id, anchor) => setEditing(items.find(item => item.id === id) ?? null, anchor) : undefined}
                  onMove={canEditAppearance ? draft => saveItems(items.map(item => item.id === draft.id ? {...item, ...draft} : item)) : undefined} />
              </div>}
              {timeline.handle}
              {showTodayLine && <TodayLineStroke appearance={lineAppearance}
                left={lineAppearance.mode === 'progress' ? todayAnchorX - 1 : todayAnchorX} />}
            </div>}

            {/* Body */}
            <div data-gantt-body className="relative" style={{ width: totalWidth, height: totalHeight }}>
              {/* Row backgrounds */}
              {Array.from({ length: totalRows }).map((_, i) => {
                const entry = visibleRows[i]
                const isSideRow = entry?.kind === 'task' && entry.row.task.is_side_task === true
                return (
                  <div
                    key={i}
                    data-side-task-bg={isSideRow || undefined}
                    className={`absolute left-0 right-0 border-b border-slate-100 ${
                      isSideRow
                        ? (i % 2 === 0 ? 'workspace-side-row' : 'workspace-side-row-alt')
                        : (i % 2 === 0 ? 'bg-transparent' : 'workspace-alternate-row')
                    }`}
                    style={{ top: i * ROW_HEIGHT, height: ROW_HEIGHT }}
                  />
                )
              })}

              {shadeBands.map(band => (
                <div
                  key={`shade-${band.key}`}
                  aria-hidden="true"
                  data-calendar-shade={band.kind}
                  data-calendar-pattern={calendarStyle.shadePattern}
                  className="pointer-events-none absolute top-0 bottom-0"
                  style={{
                    left: band.x,
                    width: band.width,
                    ...calendarShadeCss(shadeColorForKind(band.kind, calendarStyle), calendarStyle.shadePattern),
                  }}
                />
              ))}

              {gridColumns.map((col) => (
                <div key={col.key} className={`pointer-events-none absolute top-0 bottom-0 ${col.highlight ? 'bg-blue-50/40' : 'border-r border-slate-100'}`}
                  style={{ left: col.x, width: col.width }} />
              ))}

              {boundaryLines.map(line => (
                <div
                  key={`body-${line.key}`}
                  aria-hidden="true"
                  data-calendar-boundary={line.level}
                  className={`pointer-events-none absolute top-0 bottom-0 z-[1] border-l ${
                    line.level === 'week' ? 'workspace-grid-week' : 'workspace-grid-major'
                  }`}
                  style={{ left: line.x, borderLeftWidth: line.level === 'year' ? 2 : line.level === 'month' ? 1.5 : 1 }}
                />
              ))}

              {timeline.visible && !timeline.collapsed && preview.filter(item => item.shape === 'line' || item.shape === 'band').map(item => {
                const span = axis.bar(item.start, item.end)
                if (!span) return null
                return <div key={item.id} className="pointer-events-none absolute inset-y-0" style={item.shape === 'band'
                  ? {left: span.x, width: span.width, background: item.color, opacity: .1}
                  : {left: span.x + (axis.xAtDay(axis.offset(item.start) + 1) - span.x) / 2, borderLeft: '1px dashed ' + item.color}} />
              })}
              {/* Today line */}
              {showTodayLine && <TodayLine
                readOnly={!canEditAppearance}
                x={todayAnchorX}
                width={totalWidth}
                height={totalHeight}
                todayDate={todayDate}
                stickyTop={(activeElapsedTime ? 80 : 56) + (timeline.visible && timeline.pinned ? timeline.height : 0)}
                progressPoints={progressPoints}
                appearance={lineAppearance}
                onChange={saveTodayLine} />}

              {/* Task bars — one TooltipProvider for all bars to avoid per-bar provider overhead */}
              {axis.folds.map(fold => <div key={fold.range.start} aria-hidden="true" className="workspace-surface pointer-events-none absolute inset-y-0 z-[1] border-x border-slate-200"
                style={{ left: fold.x, width: fold.width }} />)}
              <TimelineViewportProvider scrollRef={scrollRef} gaps={axis.gaps}>
              <TooltipProvider>
              {visibleRows.map((entry, visualRow) => {
                if (entry.kind === 'separator') return <div key={`separator-${entry.separator.id}`} aria-label={t('ガントの区切り行', 'Timeline separator row')}
                  className="workspace-surface absolute left-0 right-0 z-[1] flex items-center"
                  style={{ top: visualRow * ROW_HEIGHT, height: ROW_HEIGHT }}>
                  {entry.separator.showLine && <div aria-hidden="true" className="workspace-border w-full border-t-2" />}
                </div>
                const { task, collapsed, leaves } = entry.row
                if (collapsed) return <div key={task.id} className="absolute left-0 right-0"
                  style={{ top: visualRow * ROW_HEIGHT, height: ROW_HEIGHT }}>
                  <CollapsedPhaseBar selectedIds={activeBarIds} preferences={preferences} onBarContextMenu={openBarMenu} onMove={(e, leaf) => {
                    if (activeBarIds.length > 1 && activeBarIds.includes(leaf.id)) onMouseDown(e, leaf, 'move', activeBarIds)
                  }} tasks={leaves.map(leaf => {
                    const dates = groupGhostDates.get(leaf.id)
                    return dates ? { ...leaf, start_date: dates.start, end_date: dates.end } : leaf
                  })} axis={axis} rowHeight={ROW_HEIGHT} />
                </div>

                const preview = groupGhostDates.get(task.id) ?? (draggingTaskId === task.id ? ghostDates : null)
                const isDragging = draggingTaskId === task.id || groupGhostDates.has(task.id)
                const displayStart = preview?.start ?? task.start_date
                const displayEnd = preview?.end ?? task.end_date
                const canCreateBar = (!displayStart || !displayEnd) &&
                  task.children.length === 0 &&
                  (permissions !== null && currentUserId !== null
                    ? canEditAssignedTask(permissions.role, currentUserId, task, storeTasks)
                    : (permissions?.canEdit ?? false))
                if ((!displayStart || !displayEnd) && !canCreateBar) return null

                return (
                  <div
                    key={task.id}
                    className="absolute left-0 right-0"
                    style={{ top: visualRow * ROW_HEIGHT, height: ROW_HEIGHT }}
                  >
                    {displayStart && displayEnd ? (
                      <GanttBar
                        selected={activeBarIds.includes(task.id)}
                        preferences={preferences}
                        onBarContextMenu={openBarMenu}
                        task={task}
                        axis={axis}
                        rowHeight={ROW_HEIGHT}
                        displayStart={displayStart}
                        displayEnd={displayEnd}
                        isDragging={isDragging}
                        permissions={permissions}
                        onDragStart={(e, row, mode) => onMouseDown(e, row, mode, activeBarIds)}
                      />
                    ) : (
                      <div
                        data-gantt-create-row={task.id}
                        aria-label={t(
                          task.name ? `${task.name}の期間をドラッグして入力` : 'ドラッグして期間を入力',
                          task.name ? `Drag to set dates for ${task.name}` : 'Drag to set dates',
                        )}
                        className={`absolute inset-0 z-[2] cursor-crosshair ${
                          draggingTaskId === null ? 'hover:bg-slate-900/[0.03] dark:hover:bg-white/[0.04]' : ''
                        }`}
                        onMouseDown={(e) => { if (e.button === 0) onMouseDown(e, task, 'create') }}
                      />
                    )}
                  </div>
                )
              })}
              </TooltipProvider>
              </TimelineViewportProvider>
              {gridColumns.filter(col => col.highlight).map(col => <div key={`today-edge-${col.key}`} aria-hidden="true" data-today-column-edge
                className="pointer-events-none absolute inset-y-0 z-[3] border-r border-blue-200" style={{ left: col.x + col.width - 1 }} />)}
            </div>
          </div>
        </div>
        </div>
        {appearanceOpen && appearanceKey && <BarAppearanceSettings readOnly={!canEditAppearance} key={appearanceKey} onClose={closeAppearance}
          timelineSettings={<>
            <label className="grid max-w-md gap-1.5">
              {t('タイムライン名', 'Timeline name')}
              {nameField(false)}
            </label>
            {timeline.controls}
            {timeline.visible && canEditAppearance && <div className="space-y-3 border-t pt-4">
              <p className="text-xs text-muted-foreground">{t(
                '＋で既存タスクを追加できます。空白を右クリックするとイベントを追加し、項目を右クリックすると編集できます。期間指定はドラッグします。',
                'Use + to add tasks. Right-click empty space to add an event or an item to edit it. Drag to select a period.'
              )}</p>
              {editableItems.length > 0 && <div className="flex flex-wrap items-center gap-3">
                <select className="max-w-full rounded border px-2 py-1 text-sm" value="" aria-label={t('項目の編集', 'Edit item')}
                  onChange={e => {
                    setEditing(items.find(item => item.id === e.target.value) ?? null)
                    closeAppearance()
                  }}>
                  <option value="">{t('項目の編集', 'Edit item')}</option>
                  {editableItems.map(item => <option key={item.id} value={item.id}>{item.label || sources.find(task => task.id === item.taskId)?.name || t('参照先なし', 'Unavailable')}</option>)}
                </select>
                <Button size="sm" variant="outline" disabled={!editableItems.some(item => item.placement)}
                  onClick={() => saveItems(items.map(item => item.taskId && sideTaskIds.has(item.taskId) ? item : { ...item, placement: undefined }))}>{t('自動整列', 'Auto arrange')}</Button>
              </div>}
            </div>}
          </>}
          groups={displayRows.tasks.filter(t => t.children.length > 0)} preferences={preferences}
          projectStartDate={currentProject?.start_date} earliestTaskStartDate={earliestTaskStartDate}
          defaultElapsedStartDate={defaultElapsedStartDate}
          onChange={commitAppearance} onChangeElapsedTime={saveElapsedTime} onChangeTodayLine={saveTodayLine} onChangeCalendarStyle={saveCalendarStyle} />}
        <DurationModeConfirmDialog pending={pendingDurationConfirm} />
        <HolidayDurationRecalcDialog
          pending={pendingHolidayRecalc}
          busy={holidayRecalcBusy}
          onConfirm={changes => void applyHolidayRecalc(changes)}
          onCancel={() => setPendingHolidayRecalc(null)}
        />
      </div>
    </div>
  )
}

export default GanttChart
