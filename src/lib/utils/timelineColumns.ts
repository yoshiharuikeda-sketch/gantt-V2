import { addDays, addMonths, differenceInCalendarDays, eachDayOfInterval, eachMonthOfInterval, eachWeekOfInterval, format, isToday } from 'date-fns'
import type { TimelineAxis } from './timelineAxis.ts'
import type { Locale } from '../i18n/locale.ts'
import { calendarShadingEnabled, dayShadeKind, weekdayShortLabel, type CalendarStyleSettings, type DayShadeKind } from './calendarStyle.ts'

export type TimelineShadeBand = {
  key: string
  date: string
  x: number
  width: number
  kind: Exclude<DayShadeKind, null>
}

export type TimelineBoundaryLine = {
  key: string
  x: number
  level: 'week' | 'month' | 'year'
}

export function timelineColumns(axis: TimelineAxis, zoom: 'day' | 'week' | 'month', locale: Locale = 'ja', weekStartsOn: 0 | 1 = 1) {
  const end = addDays(axis.start, axis.days - 1)
  const interval = { start: axis.start, end }
  const dates = zoom === 'day' ? eachDayOfInterval(interval) : zoom === 'week' ? eachWeekOfInterval(interval, { weekStartsOn }) : eachMonthOfInterval(interval)
  return dates.flatMap(date => {
    const next = zoom === 'month' ? addMonths(date, 1) : addDays(date, zoom === 'week' ? 7 : 1)
    const a = Math.max(0, differenceInCalendarDays(date, axis.start)), b = Math.min(axis.days, differenceInCalendarDays(next, axis.start))
    if (!axis.hasVisibleDays(a, b)) return []
    const x = axis.xAtDay(a), width = axis.xAtDay(b) - x
    const label = zoom === 'day'
      ? format(date, 'd')
      : zoom === 'week'
        ? format(date, 'M/d')
        : format(date, locale === 'en' ? 'MMM' : 'M月')
    const sublabel = zoom === 'month'
      ? format(date, locale === 'en' ? 'yyyy' : 'yyyy年')
      : format(date, locale === 'en' ? 'MMM yyyy' : 'yyyy年M月')
    const weekday = date.getDay()
    return [{
      key: format(date, 'yyyy-MM-dd'),
      start: format(date, 'yyyy-MM-dd'),
      end: format(addDays(next, -1), 'yyyy-MM-dd'),
      x,
      width,
      label,
      sublabel,
      weekday,
      weekdayLabel: weekdayShortLabel(weekday, locale),
      highlight: zoom === 'day' && isToday(date),
    }]
  })
}

export function timelineShadeBands(
  axis: TimelineAxis,
  zoom: 'day' | 'week' | 'month',
  style: CalendarStyleSettings,
): TimelineShadeBand[] {
  if (!calendarShadingEnabled(zoom, style)) return []
  if (!style.shadedWeekdays.length && !style.shadeHolidays && !style.customHolidays.length) return []

  const bands: TimelineShadeBand[] = []
  for (let offset = 0; offset < axis.days; offset++) {
    if (!axis.hasVisibleDays(offset, offset + 1)) continue
    const date = addDays(axis.start, offset)
    const isoDate = format(date, 'yyyy-MM-dd')
    const kind = dayShadeKind(isoDate, date.getDay(), style)
    if (!kind) continue
    const x = axis.xAtDay(offset)
    const width = axis.xAtDay(offset + 1) - x
    if (width <= 0) continue
    bands.push({ key: isoDate, date: isoDate, x, width, kind })
  }
  return bands
}

export function timelineBoundaryLines(
  axis: TimelineAxis,
  zoom: 'day' | 'week' | 'month',
  emphasize: boolean,
  weekStartsOn: 0 | 1 = 1,
): TimelineBoundaryLine[] {
  if (!emphasize) return []
  const lines: TimelineBoundaryLine[] = []
  for (let offset = 1; offset < axis.days; offset++) {
    if (!axis.hasVisibleDays(offset, offset + 1)) continue
    const date = addDays(axis.start, offset)
    const month = date.getMonth()
    const day = date.getDate()
    const dow = date.getDay()
    let level: 'week' | 'month' | 'year' | null = null
    if (month === 0 && day === 1) {
      level = 'year'
    } else if (day === 1 && zoom !== 'month') {
      level = 'month'
    } else if (dow === weekStartsOn && zoom === 'day') {
      level = 'week'
    }
    if (!level) continue
    const x = axis.xAtDay(offset)
    if (x <= 0) continue
    lines.push({ key: `${level}:${format(date, 'yyyy-MM-dd')}`, x, level })
  }
  return lines
}
