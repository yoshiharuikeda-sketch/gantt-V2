'use client'

import { useRef, useEffect, useLayoutEffect, useMemo, useState, useCallback } from 'react'
import { TooltipProvider } from '@/components/ui/tooltip'
import { Button } from '@/components/ui/button'
import { Undo2, Redo2, IndentIncrease, IndentDecrease, Minus, Plus, ScanLine } from 'lucide-react'
import { useUiStore } from '@/store/uiStore'
import { useProjectStore } from '@/store/projectStore'
import { useTaskStore } from '@/store/taskStore'
import { getBarX, getTimelineRange } from '@/lib/ganttUtils'
import { differenceInDays } from '@/lib/utils/dateUtils'
import { eachDayOfInterval, eachWeekOfInterval, eachMonthOfInterval, isToday, addMonths } from 'date-fns'
import { useGanttDrag } from './hooks/useGanttDrag'
import { useBaselineOverlay } from './hooks/useBaselineOverlay'
import { GanttHeader } from './GanttHeader'
import { GanttBar } from './GanttBar'
import { GanttLeftPanel } from './GanttLeftPanel'
import { BaselineToggle } from './BaselineToggle'
import { useVendorFilter } from '@/hooks/useVendorFilter'
import { useUndoRedo } from '@/hooks/useUndoRedo'
import { planHierarchy, type HierarchyDirection } from '@/lib/utils/taskHierarchy'
import { collapsedRows } from '@/lib/utils/collapsedTasks'
import { CollapsedPhaseBar } from './CollapsedPhaseBar'
import { confirmParentDates } from '@/lib/confirmParentDates'
import { saveHierarchy } from '@/lib/taskHierarchyClient'
import type { ZoomLevel } from '@/types'

const ROW_HEIGHT = 40
// Default width accommodates all columns (WBS col 36 + sum of default column widths)
const INITIAL_LEFT_PANEL_WIDTH = 666
const MIN_LEFT_PANEL_WIDTH = 200
const MAX_LEFT_PANEL_WIDTH = 900
const MIN_ROWS = 30
const ZOOM_WIDTHS = [2, 3, 4, 5, 7, 10, 14, 20, 28, 40, 56, 80]

export function GanttChart() {
  const filteredTasks = useVendorFilter()
  const dayWidth = useUiStore((s) => s.dayWidth)
  const zoomLevel: ZoomLevel = dayWidth >= 28 ? 'day' : dayWidth >= 7 ? 'week' : 'month'
  const collapsedPhaseIds = useUiStore((s) => s.collapsedPhaseIds)
  const ganttColumns = useUiStore((s) => s.ganttColumns)
  const setDayWidth = useUiStore((s) => s.setDayWidth)
  const permissions = useProjectStore((s) => s.permissions)
  const currentProject = useProjectStore((s) => s.currentProject)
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
    dragStartWidth.current = leftWidth
    e.preventDefault()
  }, [leftWidth])

  // Persist panel width to localStorage whenever it changes
  useEffect(() => {
    if (!leftWidthLoaded) return
    localStorage.setItem('gantt-left-panel-width', String(leftWidth))
  }, [leftWidth, leftWidthLoaded])

  const zoomAnchor = useRef<number | null>(null)
  useEffect(() => {
    try {
      const stored = localStorage.getItem('gantt-day-width')
      if (stored !== null) setDayWidth(Number(stored))
    } catch { /* Use the current zoom when storage is unavailable. */ }
  }, [setDayWidth])
  const changeZoom = (direction: -1 | 1) => {
    const nextWidth = direction === 1
      ? ZOOM_WIDTHS.find(width => width > dayWidth)
      : [...ZOOM_WIDTHS].reverse().find(width => width < dayWidth)
    if (nextWidth === undefined) return
    const viewport = scrollRef.current
    if (viewport) zoomAnchor.current = (viewport.scrollLeft + viewport.clientWidth / 2) / dayWidth
    setDayWidth(nextWidth)
  }
  useLayoutEffect(() => {
    const viewport = scrollRef.current
    if (viewport && zoomAnchor.current !== null) {
      viewport.scrollLeft = Math.max(0, zoomAnchor.current * dayWidth - viewport.clientWidth / 2)
      zoomAnchor.current = null
    }
  }, [dayWidth])
  const { start: timelineStart, end: timelineEnd } = useMemo(
    () => getTimelineRange(filteredTasks),
    [filteredTasks]
  )
  const totalDays = differenceInDays(timelineEnd, timelineStart) + 1
  const totalWidth = totalDays * dayWidth
  const fitTimeline = () => {
    const viewport = scrollRef.current
    if (!viewport || viewport.clientWidth <= 0 || totalDays <= 0) return
    // Include the timeline's date margins and allow sub-2px days for long projects.
    const nextWidth = Math.min(80, viewport.clientWidth / totalDays)
    zoomAnchor.current = viewport.clientWidth / 2 / nextWidth
    viewport.scrollLeft = 0
    if (nextWidth === dayWidth) zoomAnchor.current = null
    setDayWidth(nextWidth)
  }

  const { draggingTaskId, ghostDates, onMouseDown, onMouseMove, onMouseUp } = useGanttDrag(
    timelineStart,
    dayWidth,
    permissions
  )

  // Attach global mouse events for bar drag and panel resize
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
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

    const onRightScroll = () => { left.scrollTop = right.scrollTop }
    const onLeftScroll = () => { right.scrollTop = left.scrollTop }

    right.addEventListener('scroll', onRightScroll)
    left.addEventListener('scroll', onLeftScroll)
    return () => {
      right.removeEventListener('scroll', onRightScroll)
      left.removeEventListener('scroll', onLeftScroll)
    }
  }, [])

  // Scroll to today on mount
  const centeredTimeline = useRef<number | null>(null)
  useEffect(() => {
    if (!scrollRef.current) return
    if (centeredTimeline.current === timelineStart.getTime()) return
    centeredTimeline.current = timelineStart.getTime()
    const todayX = getBarX(new Date().toISOString().slice(0, 10), timelineStart, dayWidth)
    const centerOffset = scrollRef.current.clientWidth / 2
    scrollRef.current.scrollLeft = Math.max(0, todayX - centerOffset)
  }, [timelineStart, dayWidth])

  // Grid lines
  const gridColumns = useMemo(() => {
    if (zoomLevel === 'day') {
      return eachDayOfInterval({ start: timelineStart, end: timelineEnd }).map((d) => ({
        key: d.toISOString(),
        x: differenceInDays(d, timelineStart) * dayWidth,
        width: dayWidth,
        highlight: isToday(d),
      }))
    }
    if (zoomLevel === 'week') {
      return eachWeekOfInterval({ start: timelineStart, end: timelineEnd }, { weekStartsOn: 1 }).map((d) => ({
        key: d.toISOString(),
        x: differenceInDays(d, timelineStart) * dayWidth,
        width: dayWidth * 7,
        highlight: false,
      }))
    }
    return eachMonthOfInterval({ start: timelineStart, end: timelineEnd }).map((d) => ({
      key: d.toISOString(),
      x: differenceInDays(d, timelineStart) * dayWidth,
      width: dayWidth * differenceInDays(addMonths(d, 1), d),
      highlight: false,
    }))
  }, [zoomLevel, timelineStart, timelineEnd, dayWidth])

  const todayX = differenceInDays(new Date(), timelineStart) * dayWidth

  const displayRows = useMemo(() => {
    const filteredIds = new Set(filteredTasks.map((t) => t.id))
    const visibleTasks = tasksWithBaseline.filter((t) => filteredIds.has(t.id))
    const padCount = Math.max(0, MIN_ROWS - visibleTasks.length)
    return { tasks: visibleTasks, emptyCount: padCount }
  }, [tasksWithBaseline, filteredTasks])

  const visibleRows = useMemo(() => collapsedRows(displayRows.tasks, collapsedPhaseIds), [displayRows.tasks, collapsedPhaseIds])
  const totalRows = Math.max(MIN_ROWS, visibleRows.length)
  const totalHeight = totalRows * ROW_HEIGHT


  return (
    <div className="flex flex-col h-full overflow-hidden select-none">
      {/* Top bar */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-slate-200 bg-white flex-shrink-0">
        <div className="flex items-center gap-2">
          <BaselineToggle />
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
            title="元に戻す (Cmd+Z)"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="outline"
            size="xs"
            disabled={!canRedo}
            onClick={redo}
            title="やり直し (Cmd+Shift+Z)"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </Button>
        </div>
        <div className="flex items-center gap-1">
          <Button variant="outline" size="xs" title="工程全体の期間を画面幅に合わせる" aria-label="工程全体を表示"
            disabled={draggingTaskId !== null} onClick={fitTimeline}>
            <ScanLine className="h-3.5 w-3.5" />全体表示
          </Button>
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

      {(hierarchyError || undoError) && <p role="alert" className="px-3 py-2 text-sm text-red-700 bg-red-50">{hierarchyError || undoError}</p>}
      {/* Main area */}
      <div className="flex flex-1 overflow-hidden" style={{ pointerEvents: hierarchyBusy ? 'none' : undefined }} aria-busy={hierarchyBusy}>
        {/* Left panel */}
        <div
          ref={(node) => {
            // Attach both the scroll ref and the measurement ref to the same element
            ;(leftScrollRef as React.MutableRefObject<HTMLDivElement | null>).current = node
            ;(leftPanelRef as React.MutableRefObject<HTMLDivElement | null>).current = node
          }}
          className="flex-shrink-0 bg-white z-10 overflow-y-auto overflow-x-auto"
          style={{ width: leftWidth, scrollbarWidth: 'none' }}
        >
          <GanttLeftPanel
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
          />
        </div>

        {/* Drag divider between left panel and timeline */}
        <div
          className="flex-shrink-0 border-l border-r border-slate-200 cursor-col-resize hover:bg-blue-100 active:bg-blue-200 transition-colors z-20"
          style={{ width: 5 }}
          onMouseDown={onPanelDividerMouseDown}
        />

        {/* Right panel: timeline */}
        <div ref={scrollRef} className="min-w-0 flex-1 overflow-auto">
          <div style={{ width: totalWidth, minWidth: totalWidth, overflow: 'clip' }}>
            {/* Sticky header */}
            <div className="sticky top-0 z-20">
              <GanttHeader
                timelineStart={timelineStart}
                totalDays={totalDays}
                dayWidth={dayWidth}
                zoomLevel={zoomLevel}
              />
            </div>

            {/* Body */}
            <div className="relative" style={{ width: totalWidth, height: totalHeight }}>
              {/* Grid column lines */}
              {gridColumns.map((col) => (
                <div
                  key={col.key}
                  className={`absolute top-0 bottom-0 border-r ${
                    col.highlight ? 'border-blue-200 bg-blue-50/40' : 'border-slate-100'
                  }`}
                  style={{ left: col.x, width: col.width }}
                />
              ))}

              {/* Row backgrounds */}
              {Array.from({ length: totalRows }).map((_, i) => (
                <div
                  key={i}
                  className={`absolute left-0 right-0 border-b border-slate-100 ${
                    i % 2 === 0 ? 'bg-transparent' : 'bg-slate-50/50'
                  }`}
                  style={{ top: i * ROW_HEIGHT, height: ROW_HEIGHT }}
                />
              ))}

              {/* Today line */}
              <div
                className="absolute top-0 bottom-0 w-0.5 bg-blue-400 z-10 pointer-events-none"
                style={{ left: todayX }}
              />

              {/* Task bars — one TooltipProvider for all bars to avoid per-bar provider overhead */}
              <TooltipProvider>
              {visibleRows.map(({ task, collapsed, leaves }, visualRow) => {
                if (collapsed) return <div key={task.id} className="absolute left-0 right-0"
                  style={{ top: visualRow * ROW_HEIGHT, height: ROW_HEIGHT }}>
                  <CollapsedPhaseBar tasks={leaves} timelineStart={timelineStart} dayWidth={dayWidth} rowHeight={ROW_HEIGHT} />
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
                      task={task}
                      timelineStart={timelineStart}
                      dayWidth={dayWidth}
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
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default GanttChart
