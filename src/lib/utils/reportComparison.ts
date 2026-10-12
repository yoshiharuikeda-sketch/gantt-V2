import { differenceInCalendarDays, isValid, parseISO } from 'date-fns'
import { orderHierarchy } from './taskHierarchy.ts'

export type ReportTask = {
  id: string
  name: string
  parent_task_id: string | null
  display_order: number
  start_date: string | null
  end_date: string | null
  progress: number
  status: string
}

export function dateShift(before: string | null, after: string | null): number | null {
  if (!before || !after) return null
  const from = parseISO(before), to = parseISO(after)
  return isValid(from) && isValid(to) ? differenceInCalendarDays(to, from) : null
}

export function compareReportTasks(before: ReportTask[], after: ReportTask[]) {
  const previous = new Map(before.map(task => [task.id, task]))
  const current = new Map(after.map(task => [task.id, task]))
  const parentsBefore = new Set(before.map(task => task.parent_task_id).filter(Boolean))
  const parentsAfter = new Set(after.map(task => task.parent_task_id).filter(Boolean))
  const union = [...after, ...before.filter(task => !current.has(task.id))]
  const rows = orderHierarchy(union).map(task => {
    const old = previous.get(task.id) ?? null
    const next = current.get(task.id) ?? null
    const comparable = !!old && !!next
    const leaf = !parentsBefore.has(task.id) && !parentsAfter.has(task.id)
    const delta = comparable ? next.progress - old.progress : null
    const scheduleChanged = comparable && (old.start_date !== next.start_date || old.end_date !== next.end_date)
    const newlyCompleted = comparable && leaf && old.status !== 'completed' && next.status === 'completed'
    const changed = !comparable || delta !== 0 || scheduleChanged || old.name !== next.name
      || old.status !== next.status || old.parent_task_id !== next.parent_task_id
    return { task, before: old, after: next, delta, scheduleChanged, newlyCompleted, changed, leaf,
      endShift: comparable ? dateShift(old.end_date, next.end_date) : null }
  })
  return { rows, summary: {
    progressed: rows.filter(row => row.leaf && row.delta !== null && row.delta > 0).length,
    completed: rows.filter(row => row.newlyCompleted).length,
    delayed: rows.filter(row => row.leaf && row.endShift !== null && row.endShift > 0).length,
    added: rows.filter(row => !row.before).length,
    removed: rows.filter(row => !row.after).length,
  } }
}
