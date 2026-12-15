import { formatDelayDays } from '@/lib/utils/delayDays'
import { formatTaskPanelDate, type TaskPanelDateStyle } from '@/lib/utils/ganttTextSettings'
import { format, parseISO } from '@/lib/utils/dateUtils'
import { TASK_STATUS_LABELS } from '@/lib/utils/taskStatus'
import { isCustomColKey } from '@/lib/utils/customColumns'
import { DEFAULT_CALENDAR_STYLE, type CalendarStyleSettings } from '@/lib/utils/calendarStyle'
import { computeCalendarDuration, computeWorkingDuration } from '@/lib/utils/taskDuration'
import type { TaskWithBaseline, GanttColKey } from '@/types'

export function fmtDate(val: string | null | undefined): string {
  if (!val) return '-'
  try { return format(parseISO(val), 'yy/MM/dd') } catch { return '-' }
}

// Normalize various date input formats to yyyy-MM-dd (ISO date string).
// Accepts: yyyymmdd, yyyy/mm/dd, yyyy-mm-dd, and full-width digit variants.
export function normalizeDateInput(raw: string): string {
  // Convert full-width digits (０-９) to half-width (0-9)
  const s = raw.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).trim()
  // yyyymmdd → yyyy-mm-dd
  if (/^\d{8}$/.test(s)) return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`
  // yyyy/mm/dd → yyyy-mm-dd
  if (/^\d{4}\/\d{2}\/\d{2}$/.test(s)) return s.replace(/\//g, '-')
  return s
}

// Returns the raw editable value for a task cell
export function getRawValue(
  task: TaskWithBaseline,
  col: GanttColKey,
  calendarStyle: CalendarStyleSettings = DEFAULT_CALENDAR_STYLE,
): string {
  if (isCustomColKey(col)) return task.custom_fields?.[col] ?? ''
  switch (col) {
    case 'name':       return task.name
    case 'status':     return task.status
    case 'start_date': return task.start_date ?? ''
    case 'end_date':   return task.end_date ?? ''
    case 'duration_w': {
      const days = computeWorkingDuration(task.start_date, task.end_date, calendarStyle)
      return days === null ? '' : String(days)
    }
    case 'duration_c': {
      const days = computeCalendarDuration(task.start_date, task.end_date)
      return days === null ? '' : String(days)
    }
    case 'delay_days': return task.delay_days == null ? '' : String(task.delay_days)
    case 'progress':   return String(task.progress)
    default:           return ''
  }
}

export function getDisplayValue(
  task: TaskWithBaseline,
  col: GanttColKey,
  dateStyle: TaskPanelDateStyle = 'yy/MM/dd',
  calendarStyle: CalendarStyleSettings = DEFAULT_CALENDAR_STYLE,
): string {
  if (isCustomColKey(col)) return task.custom_fields?.[col] ?? ''
  switch (col) {
    case 'name':       return task.name
    case 'status':     return TASK_STATUS_LABELS[task.status].ja
    case 'start_date': return formatTaskPanelDate(task.start_date, dateStyle)
    case 'end_date':   return formatTaskPanelDate(task.end_date, dateStyle)
    case 'duration_w': {
      const days = computeWorkingDuration(task.start_date, task.end_date, calendarStyle)
      return days === null ? '-' : String(days)
    }
    case 'duration_c': {
      const days = computeCalendarDuration(task.start_date, task.end_date)
      return days === null ? '-' : String(days)
    }
    case 'delay_days': return formatDelayDays(task.delay_days)
    case 'progress':   return `${task.progress}%`
    case 'vendor':     return task.vendor?.display_name ?? ''
    case 'updated_at': return fmtDate(task.updated_at)
    default:           return ''
  }
}

// Default cell value to use when clearing a cell during cut
export function getDefaultRawValue(col: GanttColKey): string {
  switch (col) {
    case 'status':     return 'not_started'
    case 'progress':   return '0'
    case 'start_date': return ''
    case 'end_date':   return ''
    default:           return ''
  }
}

