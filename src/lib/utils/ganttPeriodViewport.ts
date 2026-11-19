import { addDays, differenceInDays, startOfDay } from 'date-fns'

export function ganttPeriodViewport(days: 10 | 36, viewportWidth: number, today: Date, start: Date, end: Date) {
  const date = startOfDay(today)
  const visibleStart = addDays(date, days === 36 ? -3 : -1)
  const visibleEnd = addDays(visibleStart, days - 1)
  const rangeStart = new Date(Math.min(start.getTime(), visibleStart.getTime()))
  const rangeEnd = new Date(Math.max(end.getTime(), visibleEnd.getTime()))
  const dayWidth = viewportWidth / days
  const startDay = differenceInDays(visibleStart, rangeStart)
  return { start: rangeStart, end: rangeEnd, dayWidth, startDay, scrollLeft: Math.max(0, startDay * dayWidth) }
}
