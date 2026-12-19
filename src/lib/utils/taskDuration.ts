import { dayShadeKind, type CalendarStyleSettings } from './calendarStyle.ts'
import { validIsoDate } from './elapsedTime.ts'
import type { DurationMode } from '../../types/database.ts'

export const MAX_TASK_DURATION_DAYS = 3650
const DAY_MS = 86_400_000

function isoToDay(iso: string): number {
  return Math.floor(Date.parse(`${iso}T00:00:00Z`) / DAY_MS)
}

function dayToIso(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10)
}

function dayOfWeekFromDayIndex(day: number): number {
  return new Date(day * DAY_MS).getUTCDay()
}

export function tokyoTodayIso(now: Date = new Date()): string {
  return now.toLocaleDateString('sv-SE', { timeZone: 'Asia/Tokyo' })
}

export function resolvedDurationMode(task: { duration_mode?: DurationMode | null }): DurationMode {
  return task.duration_mode === 'working' ? 'working' : 'calendar'
}

export function isWorkingDay(isoDate: string, settings: CalendarStyleSettings): boolean {
  if (!validIsoDate(isoDate)) return false
  const day = isoToDay(isoDate)
  return dayShadeKind(isoDate, dayOfWeekFromDayIndex(day), settings) === null
}

/** Inclusive calendar days between startDate and endDate (1 when start === end). */
export function computeCalendarDuration(
  startDate: string | null | undefined,
  endDate: string | null | undefined,
): number | null {
  if (!validIsoDate(startDate) || !validIsoDate(endDate)) return null
  const diff = isoToDay(endDate) - isoToDay(startDate)
  return diff >= 0 ? diff + 1 : null
}

/** Inclusive working days between startDate and endDate respecting calendar holidays/overrides. */
export function computeWorkingDuration(
  startDate: string | null | undefined,
  endDate: string | null | undefined,
  settings: CalendarStyleSettings,
): number | null {
  if (!validIsoDate(startDate) || !validIsoDate(endDate)) return null
  const start = isoToDay(startDate)
  const end = isoToDay(endDate)
  if (end < start) return null
  const maxEnd = Math.min(end, start + MAX_TASK_DURATION_DAYS * 3)
  let count = 0
  for (let d = start; d <= maxEnd; d++) {
    const iso = dayToIso(d)
    if (dayShadeKind(iso, dayOfWeekFromDayIndex(d), settings) === null) count++
  }
  return count
}

function normalizeFullwidthAscii(raw: string): string {
  return raw
    .replace(/[！-～]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/\u3000/g, ' ')
    .trim()
}

export type ParsedDurationExpression = {
  mode: DurationMode
  days: number
}

/**
 * Parses duration cell expressions:
 * - Working-days fixed: `5wd`, `5実`, `5稼働`, `5(+w)`, `5(w)`, `5+w`, `5+`
 * - Week shorthand (calendar fixed): `1w` (= 7 days), `2weeks`, `1週間`, `1週`
 * - Calendar-days fixed: `5`, `5d`, `5days`, `5日`
 */
export function parseDurationExpression(raw: string): ParsedDurationExpression | null {
  const normalized = normalizeFullwidthAscii(raw)
  if (!normalized) return null

  const workingMatch = normalized.match(/^(\d+)\s*(?:wd|実働日?|稼働日?|実|\(\+w\)|\(w\)|\+w|\+)$/i)
  if (workingMatch) {
    const days = Number.parseInt(workingMatch[1], 10)
    if (!Number.isSafeInteger(days) || days < 1 || days > MAX_TASK_DURATION_DAYS) return null
    return { mode: 'working', days }
  }

  const weekMatch = normalized.match(/^(\d+)\s*(?:weeks?|w|週間|週)$/i)
  if (weekMatch) {
    const weeks = Number.parseInt(weekMatch[1], 10)
    const days = weeks * 7
    if (!Number.isSafeInteger(weeks) || weeks < 1 || days > MAX_TASK_DURATION_DAYS) return null
    return { mode: 'calendar', days }
  }

  const calendarMatch = normalized.match(/^(\d+)\s*(?:days?|d|日)?$/i)
  if (calendarMatch) {
    const days = Number.parseInt(calendarMatch[1], 10)
    if (!Number.isSafeInteger(days) || days < 1 || days > MAX_TASK_DURATION_DAYS) return null
    return { mode: 'calendar', days }
  }

  return null
}

export function parseDurationInput(raw: string): number | null {
  return parseDurationExpression(raw)?.days ?? null
}

export function formatTaskDuration(
  task: {
    start_date: string | null | undefined
    end_date: string | null | undefined
    duration_mode?: DurationMode | null
  },
  settings: CalendarStyleSettings,
  options?: { isPhase?: boolean },
): string | null {
  if (!validIsoDate(task.start_date) || !validIsoDate(task.end_date)) return null
  if (!options?.isPhase && resolvedDurationMode(task) === 'working') {
    const working = computeWorkingDuration(task.start_date, task.end_date, settings)
    return working === null ? null : `${working}wd`
  }
  const calendar = computeCalendarDuration(task.start_date, task.end_date)
  return calendar === null ? null : String(calendar)
}

export function nextWorkingDayOnOrAfter(isoDate: string, settings: CalendarStyleSettings): string {
  if (!validIsoDate(isoDate)) return isoDate
  const start = isoToDay(isoDate)
  for (let offset = 0; offset <= MAX_TASK_DURATION_DAYS; offset++) {
    const day = start + offset
    const iso = dayToIso(day)
    if (dayShadeKind(iso, dayOfWeekFromDayIndex(day), settings) === null) return iso
  }
  return isoDate
}

export function previousWorkingDayOnOrBefore(isoDate: string, settings: CalendarStyleSettings): string {
  if (!validIsoDate(isoDate)) return isoDate
  const start = isoToDay(isoDate)
  for (let offset = 0; offset <= MAX_TASK_DURATION_DAYS; offset++) {
    const day = start - offset
    const iso = dayToIso(day)
    if (dayShadeKind(iso, dayOfWeekFromDayIndex(day), settings) === null) return iso
  }
  return isoDate
}

export function endDateForCalendarDuration(startDate: string, days: number): string {
  return dayToIso(isoToDay(startDate) + Math.max(1, days) - 1)
}

export function startDateForCalendarDuration(endDate: string, days: number): string {
  return dayToIso(isoToDay(endDate) - (Math.max(1, days) - 1))
}

export function endDateForWorkingDuration(
  startDate: string,
  workingDays: number,
  settings: CalendarStyleSettings,
): string {
  const target = Math.max(1, workingDays)
  const start = isoToDay(startDate)
  const limit = target * 7 + 365
  let count = 0
  for (let offset = 0; offset <= limit; offset++) {
    const day = start + offset
    const iso = dayToIso(day)
    if (dayShadeKind(iso, dayOfWeekFromDayIndex(day), settings) === null) {
      count++
      if (count >= target) return iso
    }
  }
  return endDateForCalendarDuration(startDate, target)
}

export function startDateForWorkingDuration(
  endDate: string,
  workingDays: number,
  settings: CalendarStyleSettings,
): string {
  const target = Math.max(1, workingDays)
  const end = isoToDay(endDate)
  const limit = target * 7 + 365
  let count = 0
  for (let offset = 0; offset <= limit; offset++) {
    const day = end - offset
    const iso = dayToIso(day)
    if (dayShadeKind(iso, dayOfWeekFromDayIndex(day), settings) === null) {
      count++
      if (count >= target) return iso
    }
  }
  return startDateForCalendarDuration(endDate, target)
}

/**
 * Resolves the new start_date / end_date when editing the Duration column:
 * - Existing start_date: keeps start_date anchored and computes end_date (snaps start_date if working mode & currentStart is a holiday? No, keeps anchored start_date so user anchor isn't unexpectedly jumped unless unset).
 * - Only end_date set: computes start_date backwards from end_date.
 * - Neither date set: places a new bar at defaultAnchorDate (snapped to working day for working mode).
 */
export function resolveDurationEditDates({
  kind,
  days,
  currentStart,
  currentEnd,
  defaultAnchorDate,
  calendarStyle,
}: {
  kind: 'w' | 'c'
  days: number
  currentStart: string | null | undefined
  currentEnd: string | null | undefined
  defaultAnchorDate: string
  calendarStyle: CalendarStyleSettings
}): { start_date: string; end_date: string } {
  const hasStart = validIsoDate(currentStart)
  const hasEnd = validIsoDate(currentEnd)
  if (hasStart) {
    const start_date = kind === 'w' ? nextWorkingDayOnOrAfter(currentStart, calendarStyle) : currentStart
    const end_date = kind === 'w'
      ? endDateForWorkingDuration(start_date, days, calendarStyle)
      : endDateForCalendarDuration(start_date, days)
    return { start_date, end_date }
  }
  if (hasEnd) {
    const end_date = kind === 'w' ? previousWorkingDayOnOrBefore(currentEnd, calendarStyle) : currentEnd
    const start_date = kind === 'w'
      ? startDateForWorkingDuration(end_date, days, calendarStyle)
      : startDateForCalendarDuration(end_date, days)
    return { start_date, end_date }
  }
  const anchor = validIsoDate(defaultAnchorDate) ? defaultAnchorDate : tokyoTodayIso()
  const start_date = kind === 'w' ? nextWorkingDayOnOrAfter(anchor, calendarStyle) : anchor
  const end_date = kind === 'w'
    ? endDateForWorkingDuration(start_date, days, calendarStyle)
    : endDateForCalendarDuration(start_date, days)
  return { start_date, end_date }
}

export function shiftWorkingTaskDates({
  startDate,
  endDate,
  daysDelta,
  calendarStyle,
}: {
  startDate: string
  endDate: string
  daysDelta: number
  calendarStyle: CalendarStyleSettings
}): { start_date: string; end_date: string } {
  if (daysDelta === 0) return { start_date: startDate, end_date: endDate }
  const workingDays = Math.max(1, computeWorkingDuration(startDate, endDate, calendarStyle) ?? 1)
  const shiftedStart = dayToIso(isoToDay(startDate) + daysDelta)
  const nextStart = daysDelta < 0
    ? previousWorkingDayOnOrBefore(shiftedStart, calendarStyle)
    : nextWorkingDayOnOrAfter(shiftedStart, calendarStyle)
  const nextEnd = endDateForWorkingDuration(nextStart, workingDays, calendarStyle)
  return { start_date: nextStart, end_date: nextEnd }
}

export type WorkingDurationRecalcChange = {
  id: string
  version: number
  name: string
  beforeStart: string
  beforeEnd: string
  start_date: string
  end_date: string
  workingDays: number
  isCompleted: boolean
}

export function planWorkingDurationHolidayRecalc(
  tasks: readonly {
    id: string
    parent_task_id: string | null
    name: string
    start_date: string | null
    end_date: string | null
    status: string
    progress: number
    version: number
    duration_mode?: DurationMode | null
  }[],
  prevStyle: CalendarStyleSettings,
  nextStyle: CalendarStyleSettings,
): {
  incompleteChanges: WorkingDurationRecalcChange[]
  completedChanges: WorkingDurationRecalcChange[]
} {
  const parentIds = new Set(tasks.flatMap(task => (task.parent_task_id ? [task.parent_task_id] : [])))
  const incompleteChanges: WorkingDurationRecalcChange[] = []
  const completedChanges: WorkingDurationRecalcChange[] = []

  for (const task of tasks) {
    if (parentIds.has(task.id)) continue
    if (resolvedDurationMode(task) !== 'working') continue
    if (!validIsoDate(task.start_date) || !validIsoDate(task.end_date)) continue
    const workingDays = Math.max(1, computeWorkingDuration(task.start_date, task.end_date, prevStyle) ?? 1)
    const nextStart = nextWorkingDayOnOrAfter(task.start_date, nextStyle)
    const nextEnd = endDateForWorkingDuration(nextStart, workingDays, nextStyle)
    if (nextStart === task.start_date && nextEnd === task.end_date) continue
    const change: WorkingDurationRecalcChange = {
      id: task.id,
      version: task.version,
      name: task.name,
      beforeStart: task.start_date,
      beforeEnd: task.end_date,
      start_date: nextStart,
      end_date: nextEnd,
      workingDays,
      isCompleted: task.status === 'completed' || task.progress >= 100,
    }
    if (change.isCompleted) completedChanges.push(change)
    else incompleteChanges.push(change)
  }

  return { incompleteChanges, completedChanges }
}
