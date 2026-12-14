import type { Task } from '../../types/database.ts'
import { japanDate, normalizeProgressReport } from './progressReporting.ts'

export type PhaseProgressTask = Pick<Task, 'id' | 'parent_task_id' | 'display_order' | 'start_date' | 'end_date' | 'progress'> & {
  project_id?: string
  is_side_task?: boolean
  status?: string
}

const DAY = 86_400_000
export function phaseProgressTasks<T extends PhaseProgressTask>(tasks: T[], phaseId: string): { task: T; days: number }[] {
  const phase = tasks.find(task => task.id === phaseId)
  if (!phase || phase.is_side_task) return []
  const children = new Map<string, T[]>()
  for (const task of [...tasks].sort((a, b) => a.display_order - b.display_order)) {
    if ((phase.project_id !== undefined || task.project_id !== undefined) && task.project_id !== phase.project_id) continue
    if (!task.parent_task_id) continue
    const siblings = children.get(task.parent_task_id) ?? []
    siblings.push(task)
    children.set(task.parent_task_id, siblings)
  }
  if (!children.has(phaseId)) return []
  const result: { task: T; days: number }[] = []
  const seen = new Set([phaseId])
  let invalid = false
  function visit(task: T) {
    if (seen.has(task.id)) { invalid = true; return }
    seen.add(task.id)
    if (task.is_side_task) return
    const descendants = children.get(task.id)
    if (descendants?.length) { descendants.forEach(visit); return }
    const days = task.start_date && task.end_date
      ? (Date.parse(`${task.end_date}T00:00:00Z`) - Date.parse(`${task.start_date}T00:00:00Z`)) / DAY + 1 : 0
    if (!Number.isFinite(days) || days < 1) { invalid = true; return }
    result.push({ task, days })
  }
  children.get(phaseId)!.forEach(visit)
  return invalid ? [] : result
}

export function phaseProgressValue(tasks: PhaseProgressTask[], phaseId: string): number | null {
  const rows = phaseProgressTasks(tasks, phaseId)
  if (!rows.length) return null
  return Math.round(rows.reduce((sum, row) => sum + row.days * row.task.progress, 0) / rows.reduce((sum, row) => sum + row.days, 0))
}

export function planPhaseProgress(tasks: Task[], phaseId: string, progress: number, now = new Date()): (Pick<Task, 'id' | 'version' | 'progress'> & Partial<Pick<Task, 'delay_days' | 'progress_reported_at'>>)[] {
  if (!Number.isInteger(progress) || progress < 0 || progress > 100) throw new Error('進捗率は0〜100の整数で入力してください。')
  const rows = phaseProgressTasks(tasks, phaseId)
  if (!rows.length) throw new Error('配下の通常タスクすべてに有効な開始日・終了日を設定してください。')
  return distribute(rows, rows.reduce((sum, row) => sum + row.days, 0) * progress / 100, now)
}

function elapsedDays(rows: { task: Task; days: number }[], now: Date): number {
  const start = rows.map(row => row.task.start_date!).sort()[0]
  return Math.max(0, (Date.parse(`${japanDate(now)}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / DAY + 1)
}

export function phaseDelayValue(tasks: Task[], phaseId: string): number | null {
  const rows = phaseProgressTasks(tasks, phaseId)
  const reports = rows.flatMap(row => row.task.progress_reported_at ? [row.task.progress_reported_at] : []).sort()
  if (!rows.length || !reports.length) return null
  const elapsed = elapsedDays(rows, new Date(reports.at(-1)!))
  return Math.round(elapsed - rows.reduce((sum, row) => sum + row.days * row.task.progress / 100, 0))
}

export function planPhaseDelay(tasks: Task[], phaseId: string, delay: number | null, now = new Date()) {
  if (delay !== null && (!Number.isInteger(delay) || Math.abs(delay) > 2147483647)) throw new Error('遅延日数は整数で入力してください。')
  const rows = phaseProgressTasks(tasks, phaseId)
  if (!rows.length) throw new Error('配下の通常タスクすべてに有効な開始日・終了日を設定してください。')
  if (delay === null) return rows.map(({ task }) => ({ id: task.id, version: task.version, ...normalizeProgressReport(task, { delay_days: null }, now) }))
  return distribute(rows, elapsedDays(rows, now) - delay, now)
}

function distribute(rows: { task: Task; days: number }[], completedDays: number, now: Date) {
  let remaining = completedDays
  return rows.map(({ task, days }) => {
    const value = Math.round(Math.max(0, Math.min(1, remaining / days)) * 100)
    remaining -= days
    return { id: task.id, version: task.version, ...normalizeProgressReport(task, { progress: value }, now) }
  })
}
