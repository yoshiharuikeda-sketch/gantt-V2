import { toLayoutPixels } from '@/lib/utils/appZoom'
import { taskRequest } from '@/lib/taskMutationClient'
import { useCallback, useRef, useState, type RefObject } from 'react'
import { axisDragDelta, type TimelineAxis } from '@/lib/utils/timelineAxis'
import { addDays, toDateString } from '@/lib/utils/dateUtils'
import { useProjectStore } from '@/store/projectStore'
import { canEditAssignedTask } from '@/lib/utils/taskResponsibility'
import { useTaskStore } from '@/store/taskStore'
import type { Task, UserPermissions } from '@/types'

type DragState = {
  taskId: string
  mode: 'move' | 'resize-left' | 'resize-right'
  startClientX: number
  startClientY: number
  activated: boolean
  startAxisX: number
  originalStartDate: string
  originalEndDate: string
  currentStartDate: string
  currentEndDate: string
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
    (e: React.MouseEvent, task: Task, mode: 'move' | 'resize-left' | 'resize-right') => {
      if (e.metaKey || e.ctrlKey) return
      const state = useProjectStore.getState()
      const currentTasks = useTaskStore.getState().tasks
      const currentTask = currentTasks.find(t => t.id === task.id)
      if (!canEdit || !state.permissions || !currentTask || !canEditAssignedTask(
        state.permissions.role, state.currentUserId, currentTask, currentTasks,
      ) || !task.start_date || !task.end_date) return
      e.preventDefault()
      e.stopPropagation()

      dragRef.current = {
        startClientX: e.clientX,
        startClientY: e.clientY,
        activated: false,
        taskId: task.id,
        mode,
        startAxisX: toLayoutPixels(e.clientX - (scrollRef.current?.getBoundingClientRect().left ?? 0)) + (scrollRef.current?.scrollLeft ?? 0),
        originalStartDate: task.start_date,
        originalEndDate: task.end_date,
        currentStartDate: task.start_date,
        currentEndDate: task.end_date,
      }
    },
    [canEdit, scrollRef]
  )

  const onMouseMove = useCallback(
    (e: MouseEvent) => {
      if (!dragRef.current) return
      if (!dragRef.current.activated) {
        if (Math.hypot(e.clientX - dragRef.current.startClientX, e.clientY - dragRef.current.startClientY) < 4) return
        dragRef.current.activated = true
        setDraggingTaskId(dragRef.current.taskId)
      }
      const x = toLayoutPixels(e.clientX - (scrollRef.current?.getBoundingClientRect().left ?? 0)) + (scrollRef.current?.scrollLeft ?? 0)
      const daysDelta = axisDragDelta(axis, dragRef.current.startAxisX, x)

      const origStart = new Date(dragRef.current.originalStartDate)
      const origEnd = new Date(dragRef.current.originalEndDate)

      let newStart = dragRef.current.currentStartDate
      let newEnd = dragRef.current.currentEndDate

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
    const { taskId, currentStartDate, currentEndDate, originalStartDate, originalEndDate } =
      dragRef.current

    dragRef.current = null
    prevGhostDatesRef.current = null
    setDraggingTaskId(null)
    setGhostDates(null)

    if (currentStartDate === originalStartDate && currentEndDate === originalEndDate) return

    const tasks = useTaskStore.getState().tasks
    const task = tasks.find((t) => t.id === taskId)
    const state = useProjectStore.getState()
    if (!task || !state.permissions || !canEditAssignedTask(
      state.permissions.role, state.currentUserId, task, tasks,
    )) return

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
