'use client'

import { useRef, useEffect, useLayoutEffect, useMemo, useState, useCallback } from 'react'
import { TooltipProvider } from '@/components/ui/tooltip'
import { Button } from '@/components/ui/button'
import { Undo2, Redo2, IndentIncrease, IndentDecrease } from 'lucide-react'
import { useUiStore } from '@/store/uiStore'
import { useProjectStore } from '@/store/projectStore'
import { useTaskStore } from '@/store/taskStore'
import { DAY_WIDTH_MAP, getBarX, getTimelineRange } from '@/lib/ganttUtils'
import { differenceInDays } from '@/lib/utils/dateUtils'
import { eachDayOfInterval, eachWeekOfInterval, eachMonthOfInterval, isToday } from 'date-fns'
import { useGanttDrag } from './hooks/useGanttDrag'
import { useBaselineOverlay } from './hooks/useBaselineOverlay'
import { GanttHeader } from './GanttHeader'
import { GanttBar } from './GanttBar'
import { GanttLeftPanel } from './GanttLeftPanel'
import { BaselineToggle } from './BaselineToggle'
import { useVendorFilter } from '@/hooks/useVendorFilter'
import { useUndoRedo } from '@/hooks/useUndoRedo'
import { orderHierarchy, planHierarchy, type HierarchyDirection } from '@/lib/utils/taskHierarchy'
import { saveHierarchy } from '@/lib/taskHierarchyClient'
import type { ZoomLevel } from '@/types'

const ROW_HEIGHT = 40
// Default width accommodates all columns (WBS col 36 + sum of default column widths)
const INITIAL_LEFT_PANEL_WIDTH = 666
const MIN_LEFT_PANEL_WIDTH = 200
const MAX_LEFT_PANEL_WIDTH = 900
const MIN_ROWS = 30

export function GanttChart() {
  const filteredTasks = useVendorFilter()
  const zoomLevel = useUiStore((s) => s.zoomLevel)
  const ganttColumns = useUiStore((s) => s.ganttColumns)
  const setZoomLevel = useUiStore((s) => s.setZoomLevel)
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
  const [leftWidth, setLeftWidth] = useState<number>(() => {
    if (typeof window === 'undefined') return INITIAL_LEFT_PANEL_WIDTH
    const stored = localStorage.getItem('gantt-left-panel-width')
    if (stored === null) return INITIAL_LEFT_PANEL_WIDTH
    const parsed = Number(stored)
    if (!Number.isFinite(parsed) || parsed < MIN_LEFT_PANEL_WIDTH || parsed > MAX_LEFT_PANEL_WIDTH) {
      return INITIAL_LEFT_PANEL_WIDTH
    }
    return parsed
  })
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
    localStorage.setItem('gantt-left-panel-width', String(leftWidth))
  }, [leftWidth])

  const dayWidth = DAY_WIDTH_MAP[zoomLevel]
  const { start: timelineStart, end: timelineEnd } = useMemo(
    () => getTimelineRange(filteredTasks),
    [filteredTasks]
  )
  const totalDays = differenceInDays(timelineEnd, timelineStart) + 1
  const totalWidth = totalDays * dayWidth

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
  useEffect(() => {
    if (!scrollRef.current) return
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
      width: dayWidth * 30,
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

  const taskRowMap = useMemo(() => new Map(orderHierarchy(displayRows.tasks).map((t, i) => [t.id, i])), [displayRows.tasks])
  const totalRows = Math.max(MIN_ROWS, displayRows.tasks.length)
  const totalHeight = totalRows * ROW_HEIGHT

  const ZOOM_LEVELS: ZoomLevel[] = ['day', 'week', 'month']
  const ZOOM_LABELS: Record<ZoomLevel, string> = { day: '日', week: '週', month: '月' }

  return (
    <div className="flex flex-col h-full overflow-hidden select-none">
      {/* Top bar */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-slate-200 bg-white flex-shrink-0">
        <div className="flex items-center gap-2">
          <BaselineToggle />
          {permissions?.canEdit && !permissions.isVendor && <>
            <Button variant="outline" size="sm" disabled={cellEditing || hierarchyBusy || !hierarchyPlans.outdent}
              onMouseDown={e => e.preventDefault()} onClick={() => void changeHierarchy('outdent')} title="選択タスクの階層を1つ上げる">
              <IndentDecrease className="h-4 w-4" />階層を上げる
            </Button>
            <Button variant="outline" size="sm" disabled={cellEditing || hierarchyBusy || !hierarchyPlans.indent}
              onMouseDown={e => e.preventDefault()} onClick={() => void changeHierarchy('indent')} title="直前の同階層タスクの子にする">
              <IndentIncrease className="h-4 w-4" />階層を下げる
            </Button>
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
          {ZOOM_LEVELS.map((z) => (
            <Button
              key={z}
              variant={zoomLevel === z ? 'default' : 'outline'}
              size="xs"
              onClick={() => setZoomLevel(z)}
            >
              {ZOOM_LABELS[z]}
            </Button>
          ))}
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
          className="flex-shrink-0 bg-white z-10 overflow-y-auto overflow-x-hidden"
          style={{ width: leftWidth, scrollbarWidth: 'none' }}
        >
          <GanttLeftPanel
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
        <div ref={scrollRef} className="flex-1 overflow-auto">
          <div style={{ width: totalWidth, minWidth: totalWidth }}>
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
              {displayRows.tasks.map((task) => {
                if (!task.start_date || !task.end_date) return null

                const visualRow = taskRowMap.get(task.id)
                if (visualRow === undefined) return null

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
