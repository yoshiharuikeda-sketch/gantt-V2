import { addDays, addMonths, differenceInCalendarDays, eachDayOfInterval, eachMonthOfInterval, eachWeekOfInterval, format, isToday } from 'date-fns'
import type { TimelineAxis } from './timelineAxis.ts'

export function timelineColumns(axis: TimelineAxis, zoom: 'day' | 'week' | 'month') {
  const end = addDays(axis.start, axis.days - 1)
  const interval = { start: axis.start, end }
  const dates = zoom === 'day' ? eachDayOfInterval(interval) : zoom === 'week' ? eachWeekOfInterval(interval, { weekStartsOn: 1 }) : eachMonthOfInterval(interval)
  return dates.flatMap(date => {
    const next = zoom === 'month' ? addMonths(date, 1) : addDays(date, zoom === 'week' ? 7 : 1)
    const a = Math.max(0, differenceInCalendarDays(date, axis.start)), b = Math.min(axis.days, differenceInCalendarDays(next, axis.start))
    if (!axis.hasVisibleDays(a, b)) return []
    const x = axis.xAtDay(a), width = axis.xAtDay(b) - x
    return [{ key: format(date, 'yyyy-MM-dd'), start: format(date, 'yyyy-MM-dd'), end: format(addDays(next, -1), 'yyyy-MM-dd'), x, width,
      label: format(date, zoom === 'day' ? 'd' : zoom === 'week' ? 'M/d' : 'M月'),
      sublabel: format(date, zoom === 'day' ? 'yyyy年M月' : zoom === 'week' ? 'yyyy年M月' : 'yyyy年'), highlight: zoom === 'day' && isToday(date) }]
  })
}
