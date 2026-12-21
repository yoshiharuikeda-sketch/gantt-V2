import type { TaskStatus } from '../../types/database.ts'
import type { Locale } from '../i18n/locale.ts'

type StatusTask = { id: string; parent_task_id: string | null; status: TaskStatus; is_side_task?: boolean }

export const TASK_STATUS_ORDER: readonly TaskStatus[] = ['not_started', 'in_progress', 'completed', 'blocked']

export const TASK_STATUS_LABELS: Record<TaskStatus, Record<Locale, string>> = {
  not_started: { ja: '未着手', en: 'Not Started' },
  in_progress: { ja: '進行中', en: 'In Progress' },
  completed: { ja: '完了', en: 'Completed' },
  blocked: { ja: 'ブロック中', en: 'Blocked' },
}

export const TASK_STATUS_BADGE_CLASSES: Record<TaskStatus, string> = {
  not_started: 'bg-slate-100 text-slate-600',
  in_progress: 'bg-blue-100 text-blue-700',
  completed: 'bg-green-100 text-green-700',
  blocked: 'bg-red-100 text-red-700',
}

export function parseTaskStatus(raw: string): TaskStatus | null {
  const normalized = raw.trim().toLowerCase()
  if (!normalized) return null
  for (const status of TASK_STATUS_ORDER) {
    if (status === normalized) return status
    if (TASK_STATUS_LABELS[status].ja === raw.trim()) return status
    if (TASK_STATUS_LABELS[status].en.toLowerCase() === normalized) return status
  }
  return null
}

export function deriveParentTaskStatus(statuses: TaskStatus[]): TaskStatus {
  if (statuses.some(s => s === 'blocked')) return 'blocked'
  if (statuses.length > 0 && statuses.every(s => s === 'completed')) return 'completed'
  if (statuses.length === 0 || statuses.every(s => s === 'not_started')) return 'not_started'
  return 'in_progress'
}

function statusChildren<T extends StatusTask>(tasks: T[]) {
  const children = new Map<string, T[]>()
  for (const task of tasks) {
    if (task.parent_task_id) {
      children.set(task.parent_task_id, [...(children.get(task.parent_task_id) ?? []), task])
    }
  }
  return children
}

function statusTargets<T extends StatusTask>(children: T[]): T[] {
  const regular = children.filter(child => !child.is_side_task)
  return regular.length ? regular : children
}

/** Parents derive status from child tasks automatically; manual parent status is ignored. */
export function aggregateTaskStatuses<T extends StatusTask>(tasks: T[]): T[] {
  const children = statusChildren(tasks)
  const result = new Map<string, T>()
  const visiting = new Set<string>()
  function visit(task: T): T {
    if (result.has(task.id)) return result.get(task.id)!
    if (visiting.has(task.id)) return task
    visiting.add(task.id)
    const descendants = children.get(task.id)
    let next = task
    if (descendants?.length) {
      const resolved = descendants.map(visit)
      const targets = statusTargets(resolved)
      next = { ...task, status: deriveParentTaskStatus(targets.map(child => child.status)) }
    }
    visiting.delete(task.id)
    result.set(task.id, next)
    return next
  }
  return tasks.map(visit)
}

export function planTaskStatus(tasks: StatusTask[], taskId: string, status: TaskStatus): Pick<StatusTask, 'id' | 'status'>[] {
  const task = tasks.find(row => row.id === taskId)
  if (!task) throw new Error('タスクが見つかりません。')
  const children = statusChildren(tasks)
  const seen = new Set<string>()
  const patches: Pick<StatusTask, 'id' | 'status'>[] = []
  function visit(row: StatusTask) {
    if (seen.has(row.id)) throw new Error('タスクの階層が不正です。')
    seen.add(row.id)
    const descendants = children.get(row.id) ?? []
    if (descendants.length) statusTargets(descendants).forEach(visit)
    else if (row.status !== status) patches.push({ id: row.id, status })
  }
  visit(task)
  return patches
}
