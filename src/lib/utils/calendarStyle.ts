import type { Locale } from '../i18n/locale.ts'
import { validIsoDate } from './elapsedTime.ts'
import { isJapaneseHoliday } from './japaneseHolidays.ts'

export const CALENDAR_SHADE_PATTERNS = {
  solid: '塗りつぶし',
  diagonal: '斜線',
  cross: '格子',
  dots: 'ドット',
} as const

export type CalendarShadePattern = keyof typeof CALENDAR_SHADE_PATTERNS

export type CalendarStyleSettings = {
  weekStartsOn: 0 | 1
  showWeekdays: boolean
  shadedWeekdays: number[]
  shadeHolidays: boolean
  customHolidays: string[]
  customWorkdays: string[]
  shadeInWeekView: boolean
  shadeInMonthView: boolean
  emphasizeBoundaries: boolean
  shadePattern: CalendarShadePattern
  satColor: string
  sunColor: string
  weekdayColor: string
}

export type DayShadeKind = 'sun' | 'sat' | 'weekday' | null

export const MAX_CUSTOM_HOLIDAYS = 200

export const DEFAULT_CALENDAR_STYLE: CalendarStyleSettings = {
  weekStartsOn: 1,
  showWeekdays: true,
  shadedWeekdays: [0, 6],
  shadeHolidays: true,
  customHolidays: [],
  customWorkdays: [],
  shadeInWeekView: true,
  shadeInMonthView: false,
  emphasizeBoundaries: true,
  shadePattern: 'diagonal',
  satColor: '#93c5fd',
  sunColor: '#fca5a5',
  weekdayColor: '#94a3b8',
}

const WEEKDAYS_JA = ['日', '月', '火', '水', '木', '金', '土'] as const
const WEEKDAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const

export function validCalendarShadePattern(value: unknown): value is CalendarShadePattern {
  return typeof value === 'string' && Object.hasOwn(CALENDAR_SHADE_PATTERNS, value)
}

export function validCalendarHexColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
}

export function calendarShadePatternLabel(pattern: CalendarShadePattern, locale: Locale = 'ja'): string {
  if (locale === 'ja') return CALENDAR_SHADE_PATTERNS[pattern]
  const en: Record<CalendarShadePattern, string> = {
    solid: 'Solid',
    diagonal: 'Diagonal',
    cross: 'Cross',
    dots: 'Dots',
  }
  return en[pattern]
}

export function weekdayShortLabel(dayOfWeek: number, locale: Locale = 'ja'): string {
  const index = ((dayOfWeek % 7) + 7) % 7
  return locale === 'en' ? WEEKDAYS_EN[index] : WEEKDAYS_JA[index]
}

function readDateList(value: unknown): string[] {
  return Array.isArray(value)
    ? [...new Set(value.filter((d): d is string => validIsoDate(d)))].sort().slice(0, MAX_CUSTOM_HOLIDAYS)
    : []
}

export function readCalendarStyleSettings(value: unknown): CalendarStyleSettings {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {
      ...DEFAULT_CALENDAR_STYLE,
      shadedWeekdays: [...DEFAULT_CALENDAR_STYLE.shadedWeekdays],
      customHolidays: [],
      customWorkdays: [],
    }
  }
  const v = value as Record<string, unknown>
  const shadedWeekdays = Array.isArray(v.shadedWeekdays)
    ? [...new Set(v.shadedWeekdays.filter((d): d is number => typeof d === 'number' && Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b)
    : [...DEFAULT_CALENDAR_STYLE.shadedWeekdays]
  const customWorkdays = readDateList(v.customWorkdays)
  const workdaySet = new Set(customWorkdays)
  const customHolidays = readDateList(v.customHolidays).filter(d => !workdaySet.has(d))
  return {
    weekStartsOn: v.weekStartsOn === 0 ? 0 : 1,
    showWeekdays: typeof v.showWeekdays === 'boolean' ? v.showWeekdays : DEFAULT_CALENDAR_STYLE.showWeekdays,
    shadedWeekdays,
    shadeHolidays: typeof v.shadeHolidays === 'boolean' ? v.shadeHolidays : DEFAULT_CALENDAR_STYLE.shadeHolidays,
    customHolidays,
    customWorkdays,
    shadeInWeekView: typeof v.shadeInWeekView === 'boolean' ? v.shadeInWeekView : DEFAULT_CALENDAR_STYLE.shadeInWeekView,
    shadeInMonthView: typeof v.shadeInMonthView === 'boolean' ? v.shadeInMonthView : DEFAULT_CALENDAR_STYLE.shadeInMonthView,
    emphasizeBoundaries: typeof v.emphasizeBoundaries === 'boolean' ? v.emphasizeBoundaries : DEFAULT_CALENDAR_STYLE.emphasizeBoundaries,
    shadePattern: validCalendarShadePattern(v.shadePattern) ? v.shadePattern : DEFAULT_CALENDAR_STYLE.shadePattern,
    satColor: validCalendarHexColor(v.satColor) ? v.satColor : DEFAULT_CALENDAR_STYLE.satColor,
    sunColor: validCalendarHexColor(v.sunColor) ? v.sunColor : DEFAULT_CALENDAR_STYLE.sunColor,
    weekdayColor: validCalendarHexColor(v.weekdayColor) ? v.weekdayColor : DEFAULT_CALENDAR_STYLE.weekdayColor,
  }
}

export function calendarShadingEnabled(zoom: 'day' | 'week' | 'month', settings: CalendarStyleSettings): boolean {
  return zoom === 'day' || (zoom === 'week' ? settings.shadeInWeekView : settings.shadeInMonthView)
}

export function dayShadeKind(isoDate: string, dayOfWeek: number, settings: CalendarStyleSettings): DayShadeKind {
  // Explicit working-day overrides take precedence over shaded weekdays, JP holidays, and custom holidays.
  if (settings.customWorkdays?.includes(isoDate)) return null
  if (settings.shadeHolidays && isJapaneseHoliday(isoDate)) return 'sun'
  if (settings.customHolidays.includes(isoDate)) return 'sun'
  if (settings.shadedWeekdays.includes(dayOfWeek)) {
    return dayOfWeek === 0 ? 'sun' : dayOfWeek === 6 ? 'sat' : 'weekday'
  }
  return null
}

export function shadeColorForKind(kind: Exclude<DayShadeKind, null>, settings: Pick<CalendarStyleSettings, 'satColor' | 'sunColor' | 'weekdayColor'>): string {
  if (kind === 'sat') return settings.satColor
  if (kind === 'sun') return settings.sunColor
  return settings.weekdayColor
}

export function calendarShadeCss(color: string, pattern: CalendarShadePattern): {
  backgroundColor: string
  backgroundImage?: string
  backgroundSize?: string
} {
  const base = `color-mix(in srgb, ${color} 32%, transparent)`
  const hatch = `color-mix(in srgb, ${color} 56%, transparent)`
  if (pattern === 'diagonal') {
    return {
      backgroundColor: base,
      backgroundImage: `repeating-linear-gradient(-45deg, transparent 0 4px, ${hatch} 4px 5.5px)`,
    }
  }
  if (pattern === 'cross') {
    return {
      backgroundColor: base,
      backgroundImage: `repeating-linear-gradient(-45deg, transparent 0 5px, ${hatch} 5px 6px), repeating-linear-gradient(45deg, transparent 0 5px, ${hatch} 5px 6px)`,
    }
  }
  if (pattern === 'dots') {
    return {
      backgroundColor: base,
      backgroundImage: `radial-gradient(${hatch} 1.25px, transparent 1.25px)`,
      backgroundSize: '6px 6px',
    }
  }
  return { backgroundColor: base }
}

export function toggleShadedWeekday(current: readonly number[], dayOfWeek: number): number[] {
  const set = new Set(current)
  if (set.has(dayOfWeek)) set.delete(dayOfWeek)
  else if (Number.isInteger(dayOfWeek) && dayOfWeek >= 0 && dayOfWeek <= 6) set.add(dayOfWeek)
  return [...set].sort((a, b) => a - b)
}

const DAY_MS = 86_400_000

export function isoDateRange(fromIso: string, toIso: string): string[] {
  if (!validIsoDate(fromIso) || !validIsoDate(toIso)) return []
  const start = Math.floor(Date.parse(`${fromIso}T00:00:00Z`) / DAY_MS)
  const end = Math.floor(Date.parse(`${toIso}T00:00:00Z`) / DAY_MS)
  const lo = Math.min(start, end)
  const hi = Math.max(start, end)
  const out: string[] = []
  for (let d = lo; d <= hi && out.length < MAX_CUSTOM_HOLIDAYS; d++) {
    out.push(new Date(d * DAY_MS).toISOString().slice(0, 10))
  }
  return out
}

export function applyCustomHolidayRange(
  current: readonly string[],
  fromIso: string,
  toIso: string,
  mode: 'add' | 'remove',
): string[] {
  const targets = isoDateRange(fromIso, toIso)
  if (!targets.length) return [...current]
  const set = new Set(current)
  for (const iso of targets) {
    if (mode === 'add') {
      if (set.size >= MAX_CUSTOM_HOLIDAYS && !set.has(iso)) break
      set.add(iso)
    } else {
      set.delete(iso)
    }
  }
  return [...set].sort()
}

export function updateCustomDateOverride(
  settings: Pick<CalendarStyleSettings, 'customHolidays' | 'customWorkdays'>,
  field: 'customHolidays' | 'customWorkdays',
  nextDates: string[],
): Pick<CalendarStyleSettings, 'customHolidays' | 'customWorkdays'> {
  const cleaned = readDateList(nextDates)
  const cleanedSet = new Set(cleaned)
  if (field === 'customWorkdays') {
    return {
      customWorkdays: cleaned,
      customHolidays: settings.customHolidays.filter(d => !cleanedSet.has(d)),
    }
  }
  return {
    customHolidays: cleaned,
    customWorkdays: settings.customWorkdays.filter(d => !cleanedSet.has(d)),
  }
}
