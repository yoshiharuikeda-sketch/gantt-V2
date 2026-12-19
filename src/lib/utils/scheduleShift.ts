import { DEFAULT_CALENDAR_STYLE, type CalendarStyleSettings } from './calendarStyle.ts'
import { resolvedDurationMode, shiftWorkingTaskDates } from './taskDuration.ts'
import type { DurationMode } from '../../types/database.ts'

type ShiftTask = {
  id: string
  parent_task_id: string | null
  start_date: string | null
  end_date: string | null
  duration_mode?: DurationMode | null
  status: string
  progress: number
}
export type ScheduleShiftOptions = { scope: 'all' | 'from-anchor'; includeCompleted: boolean }
export type ScheduleDateChange = { id: string; start_date: string | null; end_date: string | null }
const dayMs = 86_400_000

function day(value: string | null): number | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '0001-01-01') return null
  const parsed = Date.parse(`${value}T00:00:00Z`)
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === value ? parsed / dayMs : null
}

export function isScheduleAnchor(tasks: ShiftTask[], id: string): boolean {
  const task = tasks.find(task => task.id === id)
  return !!task && day(task.start_date) !== null && task.start_date === task.end_date && !tasks.some(row => row.parent_task_id === id)
}

export function planScheduleShift(
  tasks: ShiftTask[],
  anchorId: string,
  targetDate: string,
  options: ScheduleShiftOptions,
  calendarStyle: CalendarStyleSettings = DEFAULT_CALENDAR_STYLE,
) {
  if (!isScheduleAnchor(tasks, anchorId)) throw new Error('工程の基準となるマイルストーンを指定し直してください。')
  const anchor = tasks.find(task => task.id === anchorId)!
  const originalDay = day(anchor.start_date)!
  const targetDay = day(targetDate)
  if (targetDay === null) throw new Error('新しい基準日を選択してください。')
  const delta = targetDay - originalDay
  const parents = new Set(tasks.flatMap(task => task.parent_task_id ? [task.parent_task_id] : []))
  const changes: ScheduleDateChange[] = []
  let excludedCompleted = 0, excludedUndated = 0
  const shift = (value: string | null) => {
    const original = day(value)
    if (original === null) return null
    const next = new Date((original + delta) * dayMs).toISOString().slice(0, 10)
    if (!/^[0-9]{4}-/.test(next) || next < '0001-01-01') throw new Error('移動後の日付が設定可能な範囲を超えています。')
    return next
  }
  for (const task of tasks) {
    if (parents.has(task.id)) continue
    if (day(task.start_date) === null && day(task.end_date) === null) { excludedUndated++; continue }
    if (task.id !== anchorId) {
      if (options.scope === 'from-anchor' && (day(task.start_date) ?? day(task.end_date)!) < originalDay) continue
      if (!options.includeCompleted && (task.status === 'completed' || task.progress >= 100)) { excludedCompleted++; continue }
    }
    if (delta) {
      if (resolvedDurationMode(task) === 'working' && task.start_date && task.end_date) {
        const shifted = shiftWorkingTaskDates({
          startDate: task.start_date,
          endDate: task.end_date,
          daysDelta: delta,
          calendarStyle,
        })
        changes.push({ id: task.id, start_date: shifted.start_date, end_date: shifted.end_date })
      } else {
        changes.push({ id: task.id, start_date: shift(task.start_date), end_date: shift(task.end_date) })
      }
    }
  }
  return { changes, delta, excludedCompleted, excludedUndated, originalDate: anchor.start_date! }
}
