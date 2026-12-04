'use client'

import { useRef, useEffect, useLayoutEffect, useMemo, useState, useCallback } from 'react'
import { TooltipProvider } from '@/components/ui/tooltip'
import { Button } from '@/components/ui/button'
import { Undo2, Redo2, IndentIncrease, IndentDecrease, Minus, Plus, ScanLine, SlidersHorizontal } from 'lucide-react'
import { useUiStore } from '@/store/uiStore'
import { useProjectStore } from '@/store/projectStore'
import { useTaskStore } from '@/store/taskStore'
import { getTimelineRange } from '@/lib/ganttUtils'
import { ganttPeriodViewport } from '@/lib/utils/ganttPeriodViewport'
import { differenceInDays } from '@/lib/utils/dateUtils'
import { createTimelineAxis, fitAxisWindow, FOLD_WIDTH, readFoldedRanges, type FoldedDateRange } from '@/lib/utils/timelineAxis'
import { timelineColumns } from '@/lib/utils/timelineColumns'
import { useGanttDrag } from './hooks/useGanttDrag'
import { useBaselineOverlay } from './hooks/useBaselineOverlay'
import { GanttHeader } from './GanttHeader'
import { taskProgressOffset } from '@/lib/utils/progressLine'
import { TodayLine } from './TodayLine'
import { TimelineViewportProvider } from './TimelineViewport'
import { DEFAULT_TODAY_LINE } from '@/lib/utils/todayLineAppearance'
import { GanttBar } from './GanttBar'
import { TaskDetailModal } from '@/components/task/TaskDetailModal'
import type { PopupAnchor } from '@/lib/utils/popupPlacement'
import { selectBar, barContextTargets, appearanceSnapshot } from '@/lib/utils/bulkBarAppearance'
import { BulkBarAppearanceDialog } from './BulkBarAppearanceDialog'
import { BarAppearanceSettings } from './BarAppearanceSettings'
import { BarAppearanceContextMenu } from './BarAppearanceContextMenu'
import { toggleCollapsedPhase } from '@/lib/utils/collapsedPreferences'
import { useBarAppearanceStore } from '@/store/barAppearanceStore'
import { DEFAULT_BAR_PREFERENCES, resolveBarAppearance } from '@/lib/utils/barAppearance'
import { DEFAULT_ELAPSED_TIME, isElapsedTimeActive, validIsoDate, type ElapsedTimeSettings } from '@/lib/utils/elapsedTime'
import { GanttLeftPanel } from './GanttLeftPanel'
import { useVendorFilter } from '@/hooks/useVendorFilter'
import { useUndoRedo } from '@/hooks/useUndoRedo'
import { planHierarchy, type HierarchyDirection } from '@/lib/utils/taskHierarchy'
import { collapsedRows } from '@/lib/utils/collapsedTasks'
import { interleaveGanttSeparators, MAX_GANTT_SEPARATORS, type GanttSeparator } from '@/lib/utils/ganttSeparators'
import { CollapsedPhaseBar } from './CollapsedPhaseBar'
import { confirmParentDates } from '@/lib/confirmParentDates'
import { saveHierarchy } from '@/lib/taskHierarchyClient'
import { syncVerticalScroll } from '@/lib/utils/syncVerticalScroll'
import { MIN_GANTT_ROWS } from '@/lib/utils/ganttRows'
import type { ZoomLevel } from '@/types'

const ROW_HEIGHT = 32
// Default width accommodates all columns (WBS col 36 + sum of default column widths)
const INITIAL_LEFT_PANEL_WIDTH = 666
const MIN_LEFT_PANEL_WIDTH = 200
const MAX_LEFT_PANEL_WIDTH = 900
const MIN_ROWS = MIN_GANTT_ROWS
const ZOOM_WIDTHS = [2, 3, 4, 5, 7, 10, 14, 20, 28, 40, 56, 80]

export function GanttChart() {
  const filteredTasks = useVendorFilter()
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
    if (separators.length >= MAX_GANTT_SEPARATORS) { window.alert('区切り行は500行まで追加できます。'); return }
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
    const before = appearanceSnapshot(useBarAppearanceStore.getState().preferences[appearanceKey] ?? DEFAULT_BAR_PREFERENCES)
    const after = appearanceSnapshot(next)
    if (JSON.stringify(before) === JSON.stringify(after)) return
    void saveAppearance(appearanceKey, next).then(saved => {
      if (saved) pushCommand({ type: 'bar_appearance', key: appearanceKey, before, after })
    })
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
  const [leftWidth, setLeftWidth] = useState(INITIAL_LEFT_PANEL_WIDTH)
  const [leftWidthLoaded, setLeftWidthLoaded] = useState(false)
  useEffect(() => {
    try {
      const stored = localStorage.getItem('gantt-left-panel-width')
      const parsed = stored === null ? INITIAL_LEFT_PANEL_WIDTH : Number(stored)
      if (Number.isFinite(parsed) && parsed >= MIN_LEFT_PANEL_WIDTH && parsed <= MAX_LEFT_PANEL_WIDTH) {
        setLeftWidth(parsed)
      }
    } finally {
      setLeftWidthLoaded(true)
    }
  }, [])
  const isDraggingPanel = useRef(false)

  // `measuredLeftWidth` tracks the actual rendered width of the left panel so that
  // GanttLeftPanel receives the correct `containerWidth` from the very first render,
  // avoiding column misalignment before any drag interaction.
  const [measuredLeftWidth, setMeasuredLeftWidth] = useState<number>(leftWidth)

  useLayoutEffect(() => {
    const el = leftPanelRef.current
    if (!el) return

    // Set the initial measured width immediately from the DOM
    setMeasuredLeftWidth(el.getBoundingClientRect().width)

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
  const [bulkAppearanceOpen, setBulkAppearanceOpen] = useState(false)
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
      try { result[direction] = planHierarchy(storeTasks, selectedTaskIds, direction) } catch { /* unavailable operation */ }
    }
    return result
  }, [storeTasks, selectedTaskIds])
  const changeHierarchy = async (direction: HierarchyDirection) => {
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
      setHierarchyError(error instanceof Error ? error.message : '階層を変更できませんでした。')
    } finally {
      hierarchyBusyRef.current = false
      setHierarchyBusy(false)
    }
  }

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
  const periodDays = useRef<10 | 36 | null>(null)
  useEffect(() => {
    try {
      const stored = localStorage.getItem('gantt-day-width')
      if (stored !== null) setDayWidth(Number(stored))
    } catch { /* Use the current zoom when storage is unavailable. */ }
  }, [setDayWidth])
  const [periodBounds, setPeriodBounds] = useState<{ start: Date; end: Date } | null>(null)
  const baseRange = useMemo(() => getTimelineRange(filteredTasks), [filteredTasks])
  const { start: timelineStart, end: timelineEnd } = useMemo(() => ({
    start: new Date(Math.min(baseRange.start.getTime(), periodBounds?.start.getTime() ?? Infinity)),
    end: new Date(Math.max(baseRange.end.getTime(), periodBounds?.end.getTime() ?? -Infinity)),
  }), [baseRange, periodBounds])
  const totalDays = differenceInDays(timelineEnd, timelineStart) + 1
  const [foldWidth, setFoldWidth] = useState(FOLD_WIDTH)
  const axis = useMemo(() => createTimelineAxis(timelineStart, totalDays, dayWidth, foldedRanges, foldWidth), [timelineStart, totalDays, dayWidth, foldedRanges, foldWidth])
  const totalWidth = axis.width
  const timelineKey = `${timelineStart.getTime()}:${JSON.stringify(foldedRanges)}`
  const changeZoom = (direction: -1 | 1) => {
    const nextWidth = direction === 1
      ? ZOOM_WIDTHS.find(width => width > dayWidth)
      : [...ZOOM_WIDTHS].reverse().find(width => width < dayWidth)
    if (nextWidth === undefined) return
    periodDays.current = null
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
  const fitTimeline = () => {
    const viewport = scrollRef.current
    if (!viewport || viewport.clientWidth <= 0 || totalDays <= 0) return
    periodDays.current = null
    // Include the timeline's date margins and allow sub-2px days for long projects.
    const baseDays = differenceInDays(baseRange.end, baseRange.start) + 1
    const fit = fitAxisWindow(createTimelineAxis(baseRange.start, baseDays, 1, foldedRanges), 0, baseDays, viewport.clientWidth)
    const nextWidth = fit.dayWidth
    setFoldWidth(fit.foldWidth)
    zoomAnchor.current = { day: 0, viewportRatio: 0 }
    viewport.scrollLeft = 0
    if (nextWidth === dayWidth && !periodBounds && fit.foldWidth === foldWidth) zoomAnchor.current = null
    setPeriodBounds(null)
    setDayWidth(nextWidth)
  }
  const fitPeriod = (days: 10 | 36) => {
    const viewport = scrollRef.current
    if (!viewport || viewport.clientWidth <= 0) return
    const next = ganttPeriodViewport(days, viewport.clientWidth, new Date(), timelineStart, timelineEnd)
    periodDays.current = days
    const expanded = createTimelineAxis(next.start, differenceInDays(next.end, next.start) + 1, next.dayWidth, foldedRanges)
    const fit = fitAxisWindow(expanded, next.startDay, next.startDay + days, viewport.clientWidth)
    setFoldWidth(fit.foldWidth)
    zoomAnchor.current = { day: next.startDay, viewportRatio: 0 }
    setPeriodBounds({ start: next.start, end: next.end })
    setDayWidth(fit.dayWidth)
  }
  useEffect(() => {
    const viewport = scrollRef.current
    if (!viewport) return
    const observer = new ResizeObserver(() => {
      const days = periodDays.current
      if (!days || viewport.clientWidth <= 0) return
      const next = ganttPeriodViewport(days, viewport.clientWidth, new Date(), timelineStart, timelineEnd)
      const fit = fitAxisWindow(axis, next.startDay, next.startDay + days, viewport.clientWidth)
      const width = fit.dayWidth
      if (Math.abs(width - useUiStore.getState().dayWidth) < 0.001 && Math.abs(fit.foldWidth - foldWidth) < 0.001) return
      setFoldWidth(fit.foldWidth)
      zoomAnchor.current = { day: next.startDay, viewportRatio: 0 }
      setDayWidth(width)
    })
    observer.observe(viewport)
    return () => observer.disconnect()
  }, [axis, foldWidth, timelineStart, timelineEnd, setDayWidth])

  const saveFoldedRanges = (next: FoldedDateRange[]) => {
    if (!appearanceKey || !canEditAppearance) return
    const viewport = scrollRef.current
    if (viewport) zoomAnchor.current = { day: axis.dayAtX(viewport.scrollLeft), viewportRatio: 0 }
    periodDays.current = null
    setFoldWidth(FOLD_WIDTH)
    saveAppearance(appearanceKey, { ...preferences, foldedRanges: readFoldedRanges(next) })
  }

  const { draggingTaskId, ghostDates, onMouseDown, onMouseMove, onMouseUp } = useGanttDrag(
    axis,
    permissions,
    scrollRef
  )

  // Attach global mouse events for bar drag and panel resize
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      const start = barPointer.current
      if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) >= 4) start.moved = true
      onMouseMove(e)
      if (isDraggingPanel.current) {
        const delta = e.clientX - dragStartX.current
        const next = Math.min(MAX_LEFT_PANEL_WIDTH, Math.max(MIN_LEFT_PANEL_WIDTH, dragStartWidth.current + delta))
        setLeftWidth(next)
      }
    }
    const handleMouseUp = () => {
      onMouseUp()
      isDraggingPanel.current = false
    }
    window.addEventListener('mousemove', handleMouseMove)
    window.addEventListener('mouseup', handleMouseUp)
    return () => {
      window.removeEventListener('mousemove', handleMouseMove)
      window.removeEventListener('mouseup', handleMouseUp)
    }
  }, [onMouseMove, onMouseUp])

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
    if (!scrollRef.current) return
    if (centeredTimeline.current === timelineKey) return
    centeredTimeline.current = timelineKey
    const todayX = axis.xAtDay(axis.offset(new Date()))
    const centerOffset = scrollRef.current.clientWidth / 2
    scrollRef.current.scrollLeft = Math.max(0, todayX - centerOffset)
  }, [axis, timelineKey])

  const gridColumns = useMemo(() => timelineColumns(axis, zoomLevel), [axis, zoomLevel])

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
  const todayAnchorX = Math.max(0, Math.min(totalWidth, todayX))
  const progressPoints = [`${todayAnchorX},0`, ...visibleRows.flatMap((entry, index) => {
    if (entry.kind === 'task' && entry.row.task.children.length) return []
    const task = entry.kind === 'task' ? entry.row.task : null
    const offset = task ? taskProgressOffset(task, todayDate) : null
    if (offset === null) return [`${todayAnchorX},${index * ROW_HEIGHT}`, `${todayAnchorX},${(index + 1) * ROW_HEIGHT}`]
    const x = task?.start_date && offset !== null ? axis.xAtDay(axis.offset(task.start_date) + offset) : todayX
    return `${Math.max(0, Math.min(totalWidth, x))},${(index + .5) * ROW_HEIGHT}`
  }), `${todayAnchorX},${totalHeight}`].join(' ')


  return (
    <div className="flex flex-col h-full overflow-hidden select-none"
      onKeyDown={e => {
        if (e.key === 'Escape' && !bulkAppearanceOpen && !barMenu && !barDetail) setSelectedBarIds([])
      }}>
      {barDetail && <TaskDetailModal task={barDetail} open onClose={() => setBarDetailId(null)} />}
      {bulkAppearanceOpen && canEditAppearance && <BulkBarAppearanceDialog groupIds={displayRows.tasks.filter(task => task.children.length > 0).map(task => task.id)}
        milestoneIds={displayRows.tasks.filter(task => task.children.length === 0 && task.start_date && task.start_date === task.end_date).map(task => task.id)}
        ids={activeBarIds} preferences={preferences}
        onApply={commitAppearance} onClose={() => setBulkAppearanceOpen(false)} />}
      {barMenu && barMenuTask && canEditAppearance && <BarAppearanceContextMenu key={`${barMenu.taskId}:${barMenu.taskIds?.join(',') ?? ''}`}
        groupIds={displayRows.tasks.filter(task => task.children.length > 0).map(task => task.id)}
        milestoneIds={displayRows.tasks.filter(task => task.children.length === 0 && task.start_date && task.start_date === task.end_date).map(task => task.id)}
        anchorRect={barMenu.anchorRect} selectedIds={barMenu.taskIds ?? barContextTargets(activeBarIds, barMenuTask.id)}
        isGroup={displayRows.tasks.some(t => t.id === barMenuTask.id && t.children.length > 0)} task={barMenuTask} preferences={preferences}
        onChange={commitAppearance} onClose={closeBarMenu} />}
      {/* Top bar */}
      <div className="workspace-toolbar flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5">
        <div className="flex items-center gap-2">
          {canEditAppearance && <Button ref={appearanceButtonRef} variant="outline" size="xs" aria-expanded={appearanceOpen} aria-controls="bar-appearance-panel"
            onClick={() => setAppearanceOpen(open => !open)}><SlidersHorizontal className="size-3.5" />表示設定</Button>}
          {activeBarIds.length > 0 && <>
            <span className="text-xs" role="status">{activeBarIds.length}件選択中</span>
            <Button variant="outline" size="xs" disabled={!canEditAppearance} onClick={() => setBulkAppearanceOpen(true)}>見た目を変更</Button>
            <Button variant="ghost" size="xs" onClick={() => setSelectedBarIds([])}>選択解除</Button>
          </>}
          <span className="workspace-border mx-1 h-5 border-l" aria-hidden="true" />
          {(permissions?.role === 'owner' || permissions?.role === 'editor') && <>
            <span className="inline-flex" title="階層を上げる">
            <Button variant="outline" size="icon-sm" aria-label="階層を上げる" disabled={cellEditing || hierarchyBusy || !hierarchyPlans.outdent}
              onMouseDown={e => e.preventDefault()} onClick={() => void changeHierarchy('outdent')} title="階層を上げる">
              <IndentDecrease className="h-4 w-4" aria-hidden="true" />
            </Button>
            </span>
            <span className="inline-flex" title="階層を下げる">
            <Button variant="outline" size="icon-sm" aria-label="階層を下げる" disabled={cellEditing || hierarchyBusy || !hierarchyPlans.indent}
              onMouseDown={e => e.preventDefault()} onClick={() => void changeHierarchy('indent')} title="階層を下げる">
              <IndentIncrease className="h-4 w-4" aria-hidden="true" />
            </Button>
            </span>
          </>}
          <Button
            variant="outline"
            size="xs"
            disabled={!canUndo}
            onClick={undo}
            aria-label="元に戻す" title="元に戻す (Cmd+Z)"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="outline"
            size="xs"
            disabled={!canRedo}
            onClick={redo}
            aria-label="やり直す" title="やり直し (Cmd+Shift+Z)"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </Button>
        </div>
        <div className="flex items-center gap-1">
          <Button variant="outline" size="xs" title="工程全体の期間を画面幅に合わせる" aria-label="工程全体を表示"
            disabled={draggingTaskId !== null} onClick={fitTimeline}>
            <ScanLine className="h-3.5 w-3.5" />全体表示
          </Button>
          <Button variant="outline" size="xs" aria-label="月間表示" title="今日の3日前から36日間を表示"
            disabled={draggingTaskId !== null} onClick={() => fitPeriod(36)}>月間</Button>
          <Button variant="outline" size="xs" aria-label="週間表示" title="今日の1日前から10日間を表示"
            disabled={draggingTaskId !== null} onClick={() => fitPeriod(10)}>週間</Button>
          <Button variant="outline" size="xs" aria-label="チャートを縮小" title="縮小して広い期間を表示"
            disabled={dayWidth <= ZOOM_WIDTHS[0] || draggingTaskId !== null} onClick={() => changeZoom(-1)}>
            <Minus className="h-3.5 w-3.5" />
          </Button>
          <span className="w-12 text-center text-xs tabular-nums text-slate-600" aria-live="polite">
            {Number((dayWidth / 14 * 100).toPrecision(3))}%
          </span>
          <Button variant="outline" size="xs" aria-label="チャートを拡大" title="拡大して細かく表示"
            disabled={dayWidth >= ZOOM_WIDTHS[ZOOM_WIDTHS.length - 1] || draggingTaskId !== null} onClick={() => changeZoom(1)}>
            <Plus className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {appearanceStatus?.error && <div role="alert" className="flex items-center gap-2 bg-red-50 px-3 py-2 text-sm text-red-700">
        {appearanceStatus.error}<Button variant="outline" size="xs" onClick={() => { if (appearanceKey) void loadAppearance(appearanceKey, canManageAppearance && currentUserId ? `gantt-bars:${currentUserId}:${appearanceKey}` : undefined, canManageAppearance && currentUserId ? `gantt-collapsed:${currentUserId}:${appearanceKey}` : undefined) }}>再読み込み</Button>
      </div>}
      {(!appearanceStatus || appearanceStatus.loading) && <p role="status" className="px-3 text-xs text-muted-foreground">
        表示設定を読み込み中…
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
          className="flex-shrink-0 bg-white z-10 overflow-y-auto overflow-x-auto"
          style={{ width: leftWidth, maxWidth: '65%', scrollbarWidth: 'none' }}
        >
          <GanttLeftPanel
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
            key={ganttColumns.join(',')}
            tasks={displayRows.tasks}
            rowHeight={ROW_HEIGHT}
            columns={ganttColumns}
            permissions={permissions}
            pushCommand={pushCommand}
            onEditingChange={onEditingChange}
            onSelectedRowsChange={setSelectedTaskIds}
            containerWidth={measuredLeftWidth}
            members={members}
            outerScrollRef={leftGridRef}
            onRowCountChange={setLeftRowCount}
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
        <div ref={scrollRef} className="min-w-0 flex-1 overflow-auto"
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
                disabled={draggingTaskId !== null || !canEditAppearance}
                onFold={range => saveFoldedRanges([...foldedRanges, range])}
                onRestore={range => saveFoldedRanges(foldedRanges.filter(item => item.start !== range.start || item.end !== range.end))}
                onRestoreAll={() => saveFoldedRanges([])} />
            </div>

            {/* Body */}
            <div data-gantt-body className="relative" style={{ width: totalWidth, height: totalHeight }}>
              {/* Row backgrounds */}
              {Array.from({ length: totalRows }).map((_, i) => (
                <div
                  key={i}
                  className={`absolute left-0 right-0 border-b border-slate-100 ${
                    i % 2 === 0 ? 'bg-transparent' : 'workspace-alternate-row'
                  }`}
                  style={{ top: i * ROW_HEIGHT, height: ROW_HEIGHT }}
                />
              ))}

              {gridColumns.map((col) => (
                <div key={col.key} className={`pointer-events-none absolute top-0 bottom-0 ${col.highlight ? 'bg-blue-50/40' : 'border-r border-slate-100'}`}
                  style={{ left: col.x, width: col.width }} />
              ))}

              {/* Today line */}
              {(!axis.isHidden(new Date()) || preferences.todayLine?.mode === 'progress') && <TodayLine readOnly={!canEditAppearance} x={Math.max(0, Math.min(totalWidth, todayX))} width={totalWidth} height={totalHeight} progressPoints={progressPoints} appearance={preferences.todayLine ?? DEFAULT_TODAY_LINE}
                onChange={todayLine => { if (appearanceKey && canEditAppearance) void saveAppearance(appearanceKey, { ...preferences, todayLine }) }} />}

              {/* Task bars — one TooltipProvider for all bars to avoid per-bar provider overhead */}
              {axis.folds.map(fold => <div key={fold.range.start} aria-hidden="true" className="workspace-surface pointer-events-none absolute inset-y-0 z-[1] border-x border-slate-200"
                style={{ left: fold.x, width: fold.width }} />)}
              <TimelineViewportProvider scrollRef={scrollRef} gaps={axis.gaps}>
              <TooltipProvider>
              {visibleRows.map((entry, visualRow) => {
                if (entry.kind === 'separator') return <div key={`separator-${entry.separator.id}`} aria-label="ガントの区切り行"
                  className="workspace-surface absolute left-0 right-0 z-[1] flex items-center"
                  style={{ top: visualRow * ROW_HEIGHT, height: ROW_HEIGHT }}>
                  {entry.separator.showLine && <div aria-hidden="true" className="workspace-border w-full border-t-2" />}
                </div>
                const { task, collapsed, leaves } = entry.row
                if (collapsed) return <div key={task.id} className="absolute left-0 right-0"
                  style={{ top: visualRow * ROW_HEIGHT, height: ROW_HEIGHT }}>
                  <CollapsedPhaseBar selectedIds={activeBarIds} preferences={preferences} onBarContextMenu={openBarMenu} tasks={leaves} axis={axis} rowHeight={ROW_HEIGHT} />
                </div>
                if (!task.start_date || !task.end_date) return null

                const isDragging = draggingTaskId === task.id
                const displayStart = isDragging && ghostDates ? ghostDates.start : task.start_date
                const displayEnd = isDragging && ghostDates ? ghostDates.end : task.end_date

                return (
                  <div
                    key={task.id}
                    className="absolute left-0 right-0"
                    style={{ top: visualRow * ROW_HEIGHT, height: ROW_HEIGHT }}
                  >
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
                      onDragStart={onMouseDown}
                    />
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
        {appearanceOpen && canEditAppearance && appearanceKey && <BarAppearanceSettings key={appearanceKey} onClose={closeAppearance}
          groups={displayRows.tasks.filter(t => t.children.length > 0)} preferences={preferences}
          projectStartDate={currentProject?.start_date} earliestTaskStartDate={earliestTaskStartDate}
          defaultElapsedStartDate={defaultElapsedStartDate}
          onChange={commitAppearance} onChangeElapsedTime={saveElapsedTime} />}
      </div>
    </div>
  )
}

export default GanttChart
