import type { TimelineAxis } from './timelineAxis.ts'
import type { Locale } from '../i18n/locale.ts'

export const ELAPSED_TIME_UNITS = {
  day: '日',
  week: '週',
  month: '月',
} as const

export type ElapsedTimeUnit = keyof typeof ELAPSED_TIME_UNITS

export type ElapsedTimeSettings = {
  enabled: boolean
  unit: ElapsedTimeUnit
  startDate: string | null
}

export const DEFAULT_ELAPSED_TIME: ElapsedTimeSettings = {
  enabled: false,
  unit: 'day',
  startDate: null,
}

const DAY_MS = 86_400_000
const DAY_STEPS = [2, 5, 10, 15, 30, 60, 90, 180, 365]
const WEEK_STEPS = [2, 4, 8, 13, 26, 52]
const MONTH_STEPS = [2, 3, 6, 12]

export function validElapsedTimeUnit(value: unknown): value is ElapsedTimeUnit {
  return typeof value === 'string' && Object.hasOwn(ELAPSED_TIME_UNITS, value)
}

export function validIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const time = Date.parse(`${value}T00:00:00Z`)
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value
}

export function readElapsedTimeSettings(value: unknown): ElapsedTimeSettings {
  if (!value || typeof value !== 'object') return { ...DEFAULT_ELAPSED_TIME }
  const v = value as Record<string, unknown>
  return {
    enabled: typeof v.enabled === 'boolean' ? v.enabled : DEFAULT_ELAPSED_TIME.enabled,
    unit: validElapsedTimeUnit(v.unit) ? v.unit : DEFAULT_ELAPSED_TIME.unit,
    startDate: validIsoDate(v.startDate) ? v.startDate : null,
  }
}

export function isElapsedTimeActive(settings: ElapsedTimeSettings | undefined): settings is ElapsedTimeSettings & { enabled: true; startDate: string } {
  return !!settings && settings.enabled && validIsoDate(settings.startDate)
}

function isoToDay(iso: string): number {
  return Math.floor(Date.parse(`${iso}T00:00:00Z`) / DAY_MS)
}

function dayToIso(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10)
}

export function addCalendarMonths(iso: string, months: number): string {
  const year = Number(iso.slice(0, 4))
  const month = Number(iso.slice(5, 7)) - 1
  const day = Number(iso.slice(8, 10))
  const totalMonths = year * 12 + month + months
  const targetYear = Math.floor(totalMonths / 12)
  const targetMonth = ((totalMonths % 12) + 12) % 12
  const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate()
  return new Date(Date.UTC(targetYear, targetMonth, Math.min(day, lastDay))).toISOString().slice(0, 10)
}

export function elapsedNumber(index: number): number {
  return index >= 0 ? index + 1 : index
}

export function formatElapsedLabel(num: number, unit: ElapsedTimeUnit, compact = false, locale: Locale = 'ja'): string {
  if (compact) return unit === 'day' ? String(num) : unit === 'week' ? `${num}W` : `${num}M`
  if (locale === 'en') return unit === 'day' ? `${num}d` : unit === 'week' ? `${num}w` : `${num}mo`
  return unit === 'day' ? `${num}日` : unit === 'week' ? `${num}週` : `${num}ヶ月`
}

function estimateLabelWidth(text: string): number {
  let width = 4
  for (const ch of text) width += ch.charCodeAt(0) <= 0x7f ? 6.5 : 11
  return width
}

function pickStep(unit: ElapsedTimeUnit, dayWidth: number, minSpanPx: number): number {
  if (unit === 'day') {
    if (dayWidth >= 22) return 1
    return DAY_STEPS.find(s => s * dayWidth >= minSpanPx) ?? 365
  }
  if (unit === 'week') {
    if (7 * dayWidth >= 24) return 1
    return WEEK_STEPS.find(s => s * 7 * dayWidth >= minSpanPx) ?? 52
  }
  if (28 * dayWidth >= 28) return 1
  return MONTH_STEPS.find(s => s * 28 * dayWidth >= minSpanPx) ?? 12
}

type RawSpan = {
  index: number
  step: number
  startDay: number
  endDayExclusive: number
  startIso: string
  endIso: string
}

function enumerateSpans(rangeStartDay: number, rangeEndDayExclusive: number, originIso: string, unit: ElapsedTimeUnit, step: number): RawSpan[] {
  const originDay = isoToDay(originIso)
  const spans: RawSpan[] = []

  if (unit === 'day') {
    const kStart = Math.floor((rangeStartDay - originDay) / step) * step
    for (let k = kStart; originDay + k < rangeEndDayExclusive; k += step) {
      const startDay = originDay + k
      const endDayExclusive = originDay + k + step
      if (endDayExclusive <= rangeStartDay) continue
      spans.push({ index: k, step, startDay, endDayExclusive, startIso: dayToIso(startDay), endIso: dayToIso(endDayExclusive - 1) })
    }
    return spans
  }

  if (unit === 'week') {
    const firstWeek = Math.floor((rangeStartDay - originDay) / 7)
    const kStart = Math.floor(firstWeek / step) * step
    for (let k = kStart; originDay + k * 7 < rangeEndDayExclusive; k += step) {
      const startDay = originDay + k * 7
      const endDayExclusive = originDay + (k + step) * 7
      if (endDayExclusive <= rangeStartDay) continue
      spans.push({ index: k, step, startDay, endDayExclusive, startIso: dayToIso(startDay), endIso: dayToIso(endDayExclusive - 1) })
    }
    return spans
  }

  const rangeStartIso = dayToIso(rangeStartDay)
  const approxMonths = (Number(rangeStartIso.slice(0, 4)) - Number(originIso.slice(0, 4))) * 12
    + (Number(rangeStartIso.slice(5, 7)) - Number(originIso.slice(5, 7)))
  let k = Math.floor((approxMonths - 1) / step) * step
  while (isoToDay(addCalendarMonths(originIso, k)) > rangeStartDay) k -= step
  while (isoToDay(addCalendarMonths(originIso, k + step)) <= rangeStartDay) k += step

  while (true) {
    const startIso = addCalendarMonths(originIso, k)
    const startDay = isoToDay(startIso)
    if (startDay >= rangeEndDayExclusive) break
    const nextIso = addCalendarMonths(originIso, k + step)
    const endDayExclusive = isoToDay(nextIso)
    if (endDayExclusive > rangeStartDay) {
      spans.push({ index: k, step, startDay, endDayExclusive, startIso, endIso: dayToIso(endDayExclusive - 1) })
    }
    k += step
  }
  return spans
}

export type ElapsedColumn = {
  key: string
  index: number
  step: number
  start: string
  end: string
  x: number
  width: number
  label: string
  fullLabel: string
  title: string
  isOrigin: boolean
  align: 'center' | 'left'
}

function buildTitle(span: RawSpan, unit: ElapsedTimeUnit, locale: Locale): string {
  const first = elapsedNumber(span.index)
  const last = elapsedNumber(span.index + span.step - 1)
  const rangeSep = locale === 'en' ? ' - ' : '〜'
  const labelRange = span.step === 1
    ? formatElapsedLabel(first, unit, false, locale)
    : `${formatElapsedLabel(first, unit, false, locale)}${rangeSep}${formatElapsedLabel(last, unit, false, locale)}`
  const dateRange = span.startIso === span.endIso
    ? span.startIso.replaceAll('-', '/')
    : `${span.startIso.replaceAll('-', '/')}${rangeSep}${span.endIso.replaceAll('-', '/')}`
  return locale === 'en' ? `${labelRange} (${dateRange})` : `${labelRange}（${dateRange}）`
}

function axisStartIso(start: Date): string {
  const y = start.getFullYear()
  const m = String(start.getMonth() + 1).padStart(2, '0')
  const d = String(start.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function elapsedTimelineColumns(axis: TimelineAxis, settings: ElapsedTimeSettings, locale: Locale = 'ja'): ElapsedColumn[] {
  if (!isElapsedTimeActive(settings)) return []
  const rangeStartDay = isoToDay(axisStartIso(axis.start))
  const rangeEndDayExclusive = rangeStartDay + axis.days
  const step = pickStep(settings.unit, axis.dayWidth, 38)
  const spans = enumerateSpans(rangeStartDay, rangeEndDayExclusive, settings.startDate, settings.unit, step)

  return spans.flatMap(span => {
    const a = Math.max(0, span.startDay - rangeStartDay)
    const b = Math.min(axis.days, span.endDayExclusive - rangeStartDay)
    if (b <= a || !axis.hasVisibleDays(a, b)) return []
    const x = axis.xAtDay(a)
    const width = axis.xAtDay(b) - x
    const num = elapsedNumber(span.index)
    const fullLabel = formatElapsedLabel(num, settings.unit, false, locale)
    const clippedLeft = span.startDay < rangeStartDay
    // When grouping multiple units (step > 1), avoid placing the start label on a clipped stub.
    const showLabel = !(step > 1 && clippedLeft)
    const label = !showLabel
      ? ''
      : estimateLabelWidth(fullLabel) <= width
        ? fullLabel
        : formatElapsedLabel(num, settings.unit, true, locale)
    return [{
      key: `${settings.unit}:${span.index}:${span.step}`,
      index: span.index,
      step: span.step,
      start: span.startIso,
      end: span.endIso,
      x,
      width,
      label,
      fullLabel,
      title: buildTitle(span, settings.unit, locale),
      isOrigin: span.index === 0,
      align: step === 1 ? 'center' as const : 'left' as const,
    }]
  })
}

export type PdfElapsedSpan = {
  index: number
  step: number
  offset: number
  days: number
  label: string
  compactLabel: string
  isOrigin: boolean
  clippedLeft: boolean
}

export function elapsedPdfSpans(rangeStartIso: string, rangeEndIso: string, dayWidthPt: number, settings: ElapsedTimeSettings, locale: Locale = 'ja'): PdfElapsedSpan[] {
  if (!isElapsedTimeActive(settings) || !validIsoDate(rangeStartIso) || !validIsoDate(rangeEndIso)) return []
  const rangeStartDay = isoToDay(rangeStartIso)
  const rangeEndDay = isoToDay(rangeEndIso)
  if (rangeEndDay < rangeStartDay) return []
  const totalDays = rangeEndDay - rangeStartDay + 1
  const step = pickStep(settings.unit, dayWidthPt, 30)
  const spans = enumerateSpans(rangeStartDay, rangeStartDay + totalDays, settings.startDate, settings.unit, step)

  return spans.flatMap(span => {
    const a = Math.max(0, span.startDay - rangeStartDay)
    const b = Math.min(totalDays, span.endDayExclusive - rangeStartDay)
    if (b <= a) return []
    const num = elapsedNumber(span.index)
    const clippedLeft = span.startDay < rangeStartDay
    return [{
      index: span.index,
      step: span.step,
      offset: a,
      days: b - a,
      label: step > 1 && clippedLeft ? '' : formatElapsedLabel(num, settings.unit, false, locale),
      compactLabel: step > 1 && clippedLeft ? '' : formatElapsedLabel(num, settings.unit, true, locale),
      isOrigin: span.index === 0,
      clippedLeft,
    }]
  })
}

export function elapsedHeaderCaption(settings: ElapsedTimeSettings, locale: Locale = 'ja'): string {
  if (locale === 'en') {
    const unit = settings.unit === 'day' ? 'Days' : settings.unit === 'week' ? 'Weeks' : 'Months'
    return `Elapsed (${unit})`
  }
  return `経過（${ELAPSED_TIME_UNITS[settings.unit]}）`
}
