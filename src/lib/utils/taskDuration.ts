import { dayShadeKind, type CalendarStyleSettings } from './calendarStyle.ts'
import { validIsoDate } from './elapsedTime.ts'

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

export function parseDurationInput(raw: string): number | null {
  const normalized = raw
    .replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .trim()
    .replace(/\s*(?:日|days?|d)$/i, '')
    .trim()
  if (!/^\d+$/.test(normalized)) return null
  const value = Number.parseInt(normalized, 10)
  if (!Number.isSafeInteger(value) || value < 1 || value > MAX_TASK_DURATION_DAYS) return null
  return value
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
 * Resolves the new start_date / end_date when editing Duration (W) or Duration (C):
 * - Existing start_date: keeps start_date anchored and computes end_date.
 * - Only end_date set: computes start_date backwards from end_date.
 * - Neither date set: places a new bar at defaultAnchorDate (snapped to working day for W).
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
    const end_date = kind === 'w'
      ? endDateForWorkingDuration(currentStart, days, calendarStyle)
      : endDateForCalendarDuration(currentStart, days)
    return { start_date: currentStart, end_date }
  }
  if (hasEnd) {
    const start_date = kind === 'w'
      ? startDateForWorkingDuration(currentEnd, days, calendarStyle)
      : startDateForCalendarDuration(currentEnd, days)
    return { start_date, end_date: currentEnd }
  }
  const anchor = validIsoDate(defaultAnchorDate) ? defaultAnchorDate : tokyoTodayIso()
  const start_date = kind === 'w' ? nextWorkingDayOnOrAfter(anchor, calendarStyle) : anchor
  const end_date = kind === 'w'
    ? endDateForWorkingDuration(start_date, days, calendarStyle)
    : endDateForCalendarDuration(start_date, days)
  return { start_date, end_date }
}
