import { toLayoutPixels } from '@/lib/utils/appZoom'
import { patchTasks, taskRequest } from '@/lib/taskMutationClient'
import { useCallback, useRef, useState, type RefObject } from 'react'
import { axisDateAtX, axisDragDelta, createDragDateRange, type TimelineAxis } from '@/lib/utils/timelineAxis'
import { addDays, parseISO, toDateString } from '@/lib/utils/dateUtils'
import { useProjectStore } from '@/store/projectStore'
import { canEditAssignedTask } from '@/lib/utils/taskResponsibility'
import { useTaskStore } from '@/store/taskStore'
import { DEFAULT_CALENDAR_STYLE, type CalendarStyleSettings } from '@/lib/utils/calendarStyle'
import {
  computeCalendarDuration,
  computeWorkingDuration,
  resolvedDurationMode,
  shiftWorkingTaskDates,
} from '@/lib/utils/taskDuration'
import type { PendingDurationModeConfirm } from '@/components/gantt/DurationModeConfirmDialog'
import type { DurationMode, Task, UserPermissions } from '@/types'

type DragMode = 'move' | 'resize-left' | 'resize-right' | 'create'

type Dates = { start: string; end: string }

function shiftDates(dates: Dates, days: number): Dates {
  return { start: toDateString(addDays(parseISO(dates.start), days)), end: toDateString(addDays(parseISO(dates.end), days)) }
}

type DragState = {
  group: Map<string, Dates>
  groupModes: Map<string, DurationMode>
  workingMode: DurationMode
  delta: number
  taskId: string
  mode: DragMode
  startClientX: number
  startClientY: number
  activated: boolean
  startAxisX: number
  anchorDate: string
  originalStartDate: string | null
  originalEndDate: string | null
  currentStartDate: string
  currentEndDate: string
}

function axisXFromClient(clientX: number, container: HTMLDivElement | null) {
  return toLayoutPixels(clientX - (container?.getBoundingClientRect().left ?? 0)) + (container?.scrollLeft ?? 0)
}

export function useGanttDrag(
  axis: TimelineAxis,
  permissions: UserPermissions | null,
  scrollRef: RefObject<HTMLDivElement | null>,
  calendarStyle: CalendarStyleSettings = DEFAULT_CALENDAR_STYLE,
  onRequestDurationModeConfirm?: (pending: PendingDurationModeConfirm) => void,
) {
  const { upsertTask } = useTaskStore()
  const dragRef = useRef<DragState | null>(null)
  const [draggingTaskId, setDraggingTaskId] = useState<string | null>(null)
  const [ghostDates, setGhostDates] = useState<{ start: string; end: string } | null>(null)
  const [groupGhostDates, setGroupGhostDates] = useState(new Map<string, Dates>())
  const prevGhostDatesRef = useRef<{ start: string; end: string } | null>(null)

  const canEdit = permissions?.canEdit ?? false

  const onMouseDown = useCallback(
    (e: React.MouseEvent, task: Task, mode: DragMode, selectedIds: string[] = []) => {
      if (e.metaKey || e.ctrlKey) return
      const state = useProjectStore.getState()
      const currentTasks = useTaskStore.getState().tasks
      const currentTask = currentTasks.find(t => t.id === task.id)
      if (
        !canEdit ||
        !state.permissions ||
        !currentTask ||
        currentTasks.some(t => t.parent_task_id === currentTask.id) ||
        !canEditAssignedTask(state.permissions.role, state.currentUserId, currentTask, currentTasks)
      ) return
      if (mode === 'create') {
        if (currentTask.start_date && currentTask.end_date) return
      } else if (!currentTask.start_date || !currentTask.end_date) {
        return
      }
      const group = new Map<string, Dates>()
      const groupModes = new Map<string, DurationMode>()
      if (mode === 'move' && selectedIds.length > 1 && selectedIds.includes(task.id)) {
        const parents = new Set(currentTasks.map(row => row.parent_task_id))
        const byId = new Map(currentTasks.map(row => [row.id, row]))
        const role = state.permissions.role
        for (const id of selectedIds) {
          const row = byId.get(id)
          if (!row?.start_date || !row.end_date || row.project_id !== currentTask.project_id ||
            parents.has(id) || !canEditAssignedTask(role, state.currentUserId, row, currentTasks)) return
          group.set(id, { start: row.start_date, end: row.end_date })
          groupModes.set(id, resolvedDurationMode(row))
        }
      }
      if (document.activeElement instanceof HTMLElement && document.activeElement.closest('input, textarea, select')) {
        document.activeElement.blur()
      }
      e.preventDefault()
      e.stopPropagation()

      const startAxisX = axisXFromClient(e.clientX, scrollRef.current)
      const anchorDate = mode === 'create' ? axisDateAtX(axis, startAxisX) : currentTask.start_date!

      dragRef.current = {
        group,
        groupModes,
        workingMode: resolvedDurationMode(currentTask),
        delta: 0,
        startClientX: e.clientX,
        startClientY: e.clientY,
        activated: false,
        taskId: currentTask.id,
        mode,
        startAxisX,
        anchorDate,
        originalStartDate: currentTask.start_date,
        originalEndDate: currentTask.end_date,
        currentStartDate: anchorDate,
        currentEndDate: mode === 'create' ? anchorDate : currentTask.end_date!,
      }
    },
    [axis, canEdit, scrollRef]
  )

  const onMouseMove = useCallback(
    (e: MouseEvent) => {
      if (!dragRef.current) return
      if (!dragRef.current.activated) {
        if (Math.hypot(e.clientX - dragRef.current.startClientX, e.clientY - dragRef.current.startClientY) < 4) return
        dragRef.current.activated = true
        setDraggingTaskId(dragRef.current.taskId)
      }
      const x = axisXFromClient(e.clientX, scrollRef.current)

      let newStart = dragRef.current.currentStartDate
      let newEnd = dragRef.current.currentEndDate

      if (dragRef.current.mode === 'create') {
        const range = createDragDateRange(dragRef.current.anchorDate, axisDateAtX(axis, x))
        newStart = range.start
        newEnd = range.end
      } else {
        const daysDelta = axisDragDelta(axis, dragRef.current.startAxisX, x)
        const origStart = parseISO(dragRef.current.originalStartDate!)
        const origEnd = parseISO(dragRef.current.originalEndDate!)

        if (dragRef.current.mode === 'move') {
          const drag = dragRef.current
          if (drag.group.size && drag.delta !== daysDelta) {
            drag.delta = daysDelta
            setGroupGhostDates(new Map([...drag.group].map(([id, dates]) => {
              if (drag.groupModes.get(id) === 'working') {
                const shifted = shiftWorkingTaskDates({
                  startDate: dates.start,
                  endDate: dates.end,
                  daysDelta,
                  calendarStyle,
                })
                return [id, { start: shifted.start_date, end: shifted.end_date }]
              }
              return [id, shiftDates(dates, daysDelta)]
            })))
          }
          if (drag.workingMode === 'working' && drag.originalStartDate && drag.originalEndDate) {
            const shifted = shiftWorkingTaskDates({
              startDate: drag.originalStartDate,
              endDate: drag.originalEndDate,
              daysDelta,
              calendarStyle,
            })
            newStart = shifted.start_date
            newEnd = shifted.end_date
          } else {
            newStart = toDateString(addDays(origStart, daysDelta))
            newEnd = toDateString(addDays(origEnd, daysDelta))
          }
        } else if (dragRef.current.mode === 'resize-right') {
          const candidate = addDays(origEnd, daysDelta)
          if (candidate > origStart) newEnd = toDateString(candidate)
        } else if (dragRef.current.mode === 'resize-left') {
          const candidate = addDays(origStart, daysDelta)
          if (candidate < origEnd) newStart = toDateString(candidate)
        }
      }

      dragRef.current.currentStartDate = newStart
      dragRef.current.currentEndDate = newEnd
      const prev = prevGhostDatesRef.current
      if (!prev || prev.start !== newStart || prev.end !== newEnd) {
        const next = { start: newStart, end: newEnd }
        prevGhostDatesRef.current = next
        setGhostDates(next)
      }
    },
    [axis, calendarStyle, scrollRef]
  )

  const onMouseUp = useCallback(async () => {
    if (!dragRef.current) return
    const { group, delta, taskId, mode, activated, currentStartDate, currentEndDate, originalStartDate, originalEndDate } =
      dragRef.current

    dragRef.current = null
    prevGhostDatesRef.current = null
    setDraggingTaskId(null)
    setGhostDates(null)
    setGroupGhostDates(new Map())

    if (!activated) return
    if (currentStartDate === originalStartDate && currentEndDate === originalEndDate) return

    const tasks = useTaskStore.getState().tasks
    const task = tasks.find((t) => t.id === taskId)
    const state = useProjectStore.getState()
    if (
      !task ||
      !state.permissions ||
      tasks.some(t => t.parent_task_id === taskId) ||
      !canEditAssignedTask(state.permissions.role, state.currentUserId, task, tasks)
    ) return

    if (group.size) {
      const parents = new Set(tasks.map(row => row.parent_task_id))
      const patches = []
      for (const [id, original] of group) {
        const row = tasks.find(item => item.id === id)
        if (!row || row.project_id !== state.currentProject?.id || parents.has(id) ||
          row.start_date !== original.start || row.end_date !== original.end ||
          !canEditAssignedTask(state.permissions.role, state.currentUserId, row, tasks)) return
        const dates = resolvedDurationMode(row) === 'working'
          ? (() => {
              const shifted = shiftWorkingTaskDates({
                startDate: original.start,
                endDate: original.end,
                daysDelta: delta,
                calendarStyle,
              })
              return { start: shifted.start_date, end: shifted.end_date }
            })()
          : shiftDates(original, delta)
        patches.push({ id, version: row.version, start_date: dates.start, end_date: dates.end })
      }
      try {
        await patchTasks(patches)
        if (useProjectStore.getState().currentProject?.id === task.project_id) {
          const byId = new Map(patches.map(({ id, start_date, end_date }) => [id, { start_date, end_date }]))
          useTaskStore.setState(current => ({ tasks: current.tasks.map(row => ({ ...row, ...byId.get(row.id) })) }))
        }
      } catch (error) {
        console.error('日付更新エラー:', error)
      }
      return
    }

    const persistSingleDrag = async (durationModePatch?: DurationMode) => {
      const patchBody = {
        id: taskId,
        start_date: currentStartDate,
        end_date: currentEndDate,
        version: task.version,
        ...(durationModePatch ? { duration_mode: durationModePatch } : {}),
      }
      upsertTask({ ...task, start_date: currentStartDate, end_date: currentEndDate, ...(durationModePatch ? { duration_mode: durationModePatch } : {}) })
      try {
        const res = await taskRequest('/api/tasks', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patchBody),
        })

        if (!res.ok) {
          upsertTask(task)
          const data = await res.json() as { error?: string }
          console.error('日付更新エラー:', data.error)
        } else {
          const updated = await res.json() as { data: Task }
          upsertTask(updated.data)
        }
      } catch {
        upsertTask(task)
      }
    }

    if (
      (mode === 'resize-left' || mode === 'resize-right')
      && resolvedDurationMode(task) === 'working'
      && onRequestDurationModeConfirm
    ) {
      const origW = Math.max(1, computeWorkingDuration(originalStartDate, originalEndDate, calendarStyle) ?? 1)
      const nextCalendarDays = computeCalendarDuration(currentStartDate, currentEndDate) ?? 1
      const nextWorkingDays = Math.max(1, computeWorkingDuration(currentStartDate, currentEndDate, calendarStyle) ?? 1)
      onRequestDurationModeConfirm({
        taskName: task.name,
        originalWorkingDays: origW,
        nextStart: currentStartDate,
        nextEnd: currentEndDate,
        nextCalendarDays,
        nextWorkingDays,
        onChooseCalendar: () => void persistSingleDrag('calendar'),
        onChooseWorkingNew: () => void persistSingleDrag('working'),
        onCancel: () => {},
      })
      return
    }

    await persistSingleDrag()
  }, [calendarStyle, onRequestDurationModeConfirm, upsertTask])

  return { draggingTaskId, ghostDates, groupGhostDates, onMouseDown, onMouseMove, onMouseUp }
}
