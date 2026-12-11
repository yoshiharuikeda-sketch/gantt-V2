import { addDays, differenceInDays, startOfDay } from 'date-fns'

export function ganttPeriodViewport(days: 10 | 36, viewportWidth: number, today: Date, start: Date, end: Date) {
  const date = startOfDay(today)
  const visibleStart = addDays(date, days === 36 ? -3 : -1)
  const visibleEnd = addDays(visibleStart, days - 1)
  return ganttRangeViewport(visibleStart, visibleEnd, viewportWidth, start, end)
}

export function ganttRangeViewport(from: Date, to: Date, viewportWidth: number, start: Date, end: Date) {
  const visibleStart = startOfDay(from), visibleEnd = startOfDay(to)
  const days = differenceInDays(visibleEnd, visibleStart) + 1
  if (!Number.isFinite(days) || days < 1 || !Number.isFinite(viewportWidth) || viewportWidth <= 0) throw new Error('表示期間と画面幅を確認してください。')
  const rangeStart = new Date(Math.min(start.getTime(), visibleStart.getTime()))
  const rangeEnd = new Date(Math.max(end.getTime(), visibleEnd.getTime()))
  const dayWidth = viewportWidth / days
  const startDay = differenceInDays(visibleStart, rangeStart)
  return { start: rangeStart, end: rangeEnd, days, dayWidth, startDay, scrollLeft: Math.max(0, startDay * dayWidth) }
}
