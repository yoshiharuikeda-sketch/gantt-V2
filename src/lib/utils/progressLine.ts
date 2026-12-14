import { phaseProgressTasks, phaseProgressValue, type PhaseProgressTask } from './phaseProgress.ts'

const DAY = 86_400_000

export interface ProgressLineRowPoint {
  topY: number
  bottomY: number
  pointX: number | null
}

export interface ProgressLineVertex {
  x: number
  y: number
}

export interface ProgressLineTarget {
  startDate: string
  offsetDays: number
}

export type ProgressLineRowTask = PhaseProgressTask & {
  status?: string
  isGroup?: boolean
  children?: readonly unknown[]
}

/**
 * Builds an イナヅマ線 polyline where each task with a non-zero offset branches
 * out from `todayX` at the row top, reaches `pointX` at row center, and returns
 * to `todayX` at the row bottom.
 */
export function buildProgressLineVertices(
  todayX: number,
  topY: number,
  bottomY: number,
  rows: readonly ProgressLineRowPoint[],
): ProgressLineVertex[] {
  const vertices: ProgressLineVertex[] = [{ x: todayX, y: topY }]
  const pushUnique = (x: number, y: number) => {
    const last = vertices[vertices.length - 1]
    if (last && last.x === x && last.y === y) return
    vertices.push({ x, y })
  }

  for (const row of rows) {
    if (row.pointX === null || row.pointX === todayX) continue
    pushUnique(todayX, row.topY)
    pushUnique(row.pointX, (row.topY + row.bottomY) / 2)
    pushUnique(todayX, row.bottomY)
  }

  pushUnique(todayX, bottomY)
  return vertices
}

export function ganttRowProgressTarget(
  task: ProgressLineRowTask,
  collapsed: boolean,
  allTasks: PhaseProgressTask[],
  today?: string,
): ProgressLineTarget | null {
  const isPhase = Boolean(task.children?.length || task.isGroup)
  if (isPhase) {
    if (!collapsed || task.status === 'completed') return null
    const rows = phaseProgressTasks(allTasks, task.id)
    const progress = phaseProgressValue(allTasks, task.id)
    if (!rows.length || progress === null || progress >= 100) return null
    if (rows.every(row => row.task.status === 'completed' || row.task.progress >= 100)) return null
    const startDate = task.start_date ?? rows.map(row => row.task.start_date!).sort()[0] ?? null
    const endDate = task.end_date ?? rows.map(row => row.task.end_date!).sort().at(-1) ?? null
    if (!startDate || !endDate) return null
    const offsetDays = taskProgressOffset({ start_date: startDate, end_date: endDate, progress, status: task.status }, today)
    return offsetDays === null ? null : { startDate, offsetDays }
  }
  if (!task.start_date) return null
  const offsetDays = taskProgressOffset(task, today)
  return offsetDays === null ? null : { startDate: task.start_date, offsetDays }
}

export function taskProgressOffset(
  task: { start_date: string | null; end_date: string | null; progress: number; status?: string },
  today?: string,
): number | null {
  if (!task.start_date || !task.end_date || !Number.isFinite(task.progress)) return null
  if (task.status === 'completed' || task.progress >= 100) return null
  const start = Date.parse(`${task.start_date}T00:00:00Z`), end = Date.parse(`${task.end_date}T00:00:00Z`)
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null
  if (task.progress <= 0 && today && task.start_date > today) return null
  return ((end - start) / DAY + 1) * Math.max(0, task.progress) / 100
}
