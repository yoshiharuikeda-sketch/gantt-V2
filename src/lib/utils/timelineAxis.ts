import { addDays, differenceInCalendarDays, format, isValid, parseISO } from 'date-fns'

export type FoldedDateRange = { start: string; end: string }
export const FOLD_WIDTH = 12
function validDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && isValid(parseISO(value)) && format(parseISO(value), 'yyyy-MM-dd') === value
}
export function readFoldedRanges(value: unknown): FoldedDateRange[] {
  if (!Array.isArray(value)) return []
  const ranges: FoldedDateRange[] = []
  for (const item of value.slice(0, 1000)) {
    if (item && typeof item === 'object' && validDate(item.start) && validDate(item.end) && item.start <= item.end) ranges.push({ start: item.start, end: item.end })
  }
  ranges.sort((a, b) => a.start.localeCompare(b.start))
  const result: FoldedDateRange[] = []
  for (const range of ranges) {
    const previous = result.at(-1)
    if (previous && differenceInCalendarDays(parseISO(range.start), parseISO(previous.end)) <= 1) previous.end = previous.end > range.end ? previous.end : range.end
    else result.push({ ...range })
  }
  return result
}

export type AxisSegment = { start: number; end: number; x: number; width: number; range?: FoldedDateRange }
export type TimelineAxis = ReturnType<typeof createTimelineAxis>
export function createTimelineAxis(start: Date, days: number, dayWidth: number, ranges: FoldedDateRange[], foldWidth = FOLD_WIDTH) {
  const segments: AxisSegment[] = []
  let cursor = 0, width = 0
  const append = (a: number, b: number, range?: FoldedDateRange) => {
    if (b <= a) return
    const w = range ? foldWidth : (b - a) * dayWidth
    segments.push({ start: a, end: b, x: width, width: w, ...(range ? { range } : {}) })
    width += w
  }
  for (const range of readFoldedRanges(ranges)) {
    const a = Math.max(0, differenceInCalendarDays(parseISO(range.start), start))
    const b = Math.min(days, differenceInCalendarDays(parseISO(range.end), start) + 1)
    if (b <= a) continue
    append(cursor, a)
    append(a, b, range)
    cursor = b
  }
  append(cursor, days)
  const xAtDay = (day: number) => {
    if (day < 0) return day * dayWidth
    const segment = segments.find(s => day >= s.start && day < s.end)
    return segment ? segment.x + (day - segment.start) / (segment.end - segment.start) * segment.width : width + (day - days) * dayWidth
  }
  const dayAtX = (x: number) => {
    if (x < 0) return x / dayWidth
    const segment = segments.find(s => x >= s.x && x < s.x + s.width)
    return segment ? segment.start + (x - segment.x) / segment.width * (segment.end - segment.start) : days + (x - width) / dayWidth
  }
  const offset = (date: string | Date) => differenceInCalendarDays(typeof date === 'string' ? parseISO(date) : date, start)
  const hasVisibleDays = (a: number, b: number) => a < 0 || b > days || segments.some(s => !s.range && s.end > a && s.start < b)
  const bar = (a: string, b: string) => {
    const first = offset(a), last = offset(b) + 1
    if (!hasVisibleDays(first, last)) return null
    return { x: xAtDay(first), width: Math.max(0, xAtDay(last) - xAtDay(first)) }
  }
  const folds = segments.filter((s): s is AxisSegment & { range: FoldedDateRange } => !!s.range)
  return { start, days, dayWidth, width, segments, folds, gaps: folds.map(s => ({ left: s.x, right: s.x + s.width })),
    xAtDay, dayAtX, offset, bar, hasVisibleDays, dateAtX: (x: number) => addDays(start, Math.round(dayAtX(x))),
    isHidden: (date: string | Date) => folds.some(s => offset(date) >= s.start && offset(date) < s.end) }
}

export function fitAxisWindow(axis: TimelineAxis, from: number, to: number, viewportWidth: number) {
  let visibleDays = Math.max(0, -from) + Math.max(0, to - axis.days), foldUnits = 0
  for (const segment of axis.segments) {
    const overlap = Math.max(0, Math.min(to, segment.end) - Math.max(from, segment.start))
    if (segment.range) foldUnits += overlap / (segment.end - segment.start)
    else visibleDays += overlap
  }
  if (!visibleDays) return { dayWidth: axis.dayWidth, foldWidth: FOLD_WIDTH }
  const foldWidth = Math.min(FOLD_WIDTH, viewportWidth / (foldUnits + 1))
  return { dayWidth: Math.max(0.0001, (viewportWidth - foldWidth * foldUnits) / visibleDays), foldWidth }
}

export function axisDragDelta(axis: TimelineAxis, fromX: number, toX: number) {
  return Math.round(axis.dayAtX(toX) - axis.dayAtX(fromX))
}

export function axisDateAtX(axis: TimelineAxis, x: number): string {
  // Use floor + small epsilon so any pointer position inside a day column maps to that day.
  const dayOffset = Math.floor(axis.dayAtX(x) + 1e-9)
  return format(addDays(axis.start, dayOffset), 'yyyy-MM-dd')
}

export function createDragDateRange(anchorDate: string, targetDate: string): { start: string; end: string } {
  return anchorDate <= targetDate ? { start: anchorDate, end: targetDate } : { start: targetDate, end: anchorDate }
}
