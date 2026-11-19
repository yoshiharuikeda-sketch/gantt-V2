import type { Task } from '../../types/database.ts'
import { buildWbsNumberMap } from './taskTree.ts'

export function hasTaskInput(task: Task): boolean {
  return Boolean(task.name.trim() || task.description?.trim() || task.start_date || task.end_date
    || task.assignee_id || task.assigned_company_id || task.vendor_id || task.progress !== 0
    || task.status !== 'not_started' || task.dependencies.length)
}

export function buildTaskPanelWbs(tasks: Task[]): Map<string, string> {
  const included = new Set(tasks.filter(hasTaskInput).map(task => task.id))
  const parents = new Set(tasks.flatMap(task => task.parent_task_id ? [task.parent_task_id] : []))
  // Even an unnamed parent defines a hierarchy and must keep its place in the WBS.
  return buildWbsNumberMap(tasks.filter(task => included.has(task.id) || parents.has(task.id)))
}
