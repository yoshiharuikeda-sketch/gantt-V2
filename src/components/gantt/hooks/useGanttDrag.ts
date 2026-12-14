import { toLayoutPixels } from '@/lib/utils/appZoom'
import { taskRequest } from '@/lib/taskMutationClient'
import { useCallback, useRef, useState, type RefObject } from 'react'
import { axisDateAtX, axisDragDelta, createDragDateRange, type TimelineAxis } from '@/lib/utils/timelineAxis'
import { addDays, toDateString } from '@/lib/utils/dateUtils'
import { useProjectStore } from '@/store/projectStore'
import { canEditAssignedTask } from '@/lib/utils/taskResponsibility'
import { useTaskStore } from '@/store/taskStore'
import type { Task, UserPermissions } from '@/types'

type DragMode = 'move' | 'resize-left' | 'resize-right' | 'create'

type DragState = {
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
  scrollRef: RefObject<HTMLDivElement | null>
) {
  const { upsertTask } = useTaskStore()
  const dragRef = useRef<DragState | null>(null)
  const [draggingTaskId, setDraggingTaskId] = useState<string | null>(null)
  const [ghostDates, setGhostDates] = useState<{ start: string; end: string } | null>(null)
  const prevGhostDatesRef = useRef<{ start: string; end: string } | null>(null)

  const canEdit = permissions?.canEdit ?? false

  const onMouseDown = useCallback(
    (e: React.MouseEvent, task: Task, mode: DragMode) => {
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
      if (document.activeElement instanceof HTMLElement && document.activeElement.closest('input, textarea, select')) {
        document.activeElement.blur()
      }
      e.preventDefault()
      e.stopPropagation()

      const startAxisX = axisXFromClient(e.clientX, scrollRef.current)
      const anchorDate = mode === 'create' ? axisDateAtX(axis, startAxisX) : currentTask.start_date!

      dragRef.current = {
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
        const origStart = new Date(dragRef.current.originalStartDate!)
        const origEnd = new Date(dragRef.current.originalEndDate!)

        if (dragRef.current.mode === 'move') {
          newStart = toDateString(addDays(origStart, daysDelta))
          newEnd = toDateString(addDays(origEnd, daysDelta))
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
    [axis, scrollRef]
  )

  const onMouseUp = useCallback(async () => {
    if (!dragRef.current) return
    const { taskId, activated, currentStartDate, currentEndDate, originalStartDate, originalEndDate } =
      dragRef.current

    dragRef.current = null
    prevGhostDatesRef.current = null
    setDraggingTaskId(null)
    setGhostDates(null)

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

    upsertTask({ ...task, start_date: currentStartDate, end_date: currentEndDate })

    try {
      const res = await taskRequest('/api/tasks', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: taskId,
          start_date: currentStartDate,
          end_date: currentEndDate,
          version: task.version,
        }),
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
  }, [upsertTask])

  return { draggingTaskId, ghostDates, onMouseDown, onMouseMove, onMouseUp }
}
