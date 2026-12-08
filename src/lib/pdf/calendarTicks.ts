import type { Locale } from '../i18n/locale.ts'

export function pdfYearSpans(startDate: string, endDate: string) {
  const start = Date.parse(startDate), end = Date.parse(endDate) + 86_400_000
  const spans = []
  for (let year = new Date(start).getUTCFullYear(); Date.UTC(year, 0, 1) < end; year++) {
    const left = Math.max(start, Date.UTC(year, 0, 1))
    const right = Math.min(end, Date.UTC(year + 1, 0, 1))
    spans.push({ year, offset: (left - start) / 86_400_000, days: (right - left) / 86_400_000 })
  }
  return spans
}

export function pdfCalendarTicks(startDate: string, endDate: string, width: number, locale: Locale, weekStartsOn: 0 | 1 = 1, monthLabelInterval?: number) {
  const start = Date.parse(startDate), end = Date.parse(endDate) + 86_400_000
  const days = (end - start) / 86_400_000
  const dayWidth = width / days
  if (dayWidth < 3.5) return pdfMonthTicks(startDate, endDate, width, locale, monthLabelInterval)
  const daily = dayWidth >= 32
  const step = daily ? 1 : 7
  const offset = daily ? 0 : (new Date(start).getUTCDay() - weekStartsOn + 7) % 7
  const ticks = []
  for (let date = start - offset * 86_400_000; date < end; date += step * 86_400_000) {
    const left = Math.max(start, date), right = Math.min(end, date + step * 86_400_000)
    const iso = new Date(date).toISOString().slice(0, 10)
    const label = days > 366 ? iso.replaceAll('-', '/') : iso.slice(5).replace('-', '/')
    ticks.push({ offset: (left - start) / 86_400_000, days: (right - left) / 86_400_000, label })
  }
  return ticks
}

export function pdfMonthTicks(startDate: string, endDate: string, width: number, locale: Locale, monthLabelInterval?: number) {
  const start = Date.parse(startDate), end = Date.parse(endDate) + 86_400_000
  const first = new Date(start), last = new Date(end - 1)
  const months = (last.getUTCFullYear() - first.getUTCFullYear()) * 12 + last.getUTCMonth() - first.getUTCMonth() + 1
  const needed = Math.ceil(months / Math.max(1, Math.floor(width / 62)))
  const step = monthLabelInterval ?? ([1, 2, 3, 6, 12].find(value => value >= needed) ?? Math.ceil(needed / 12) * 12)
  const ticks = []
  // Anchor groups to calendar years so resizing never produces arbitrary month boundaries.
  let month = Math.floor((first.getUTCFullYear() * 12 + first.getUTCMonth()) / step) * step
  while (Date.UTC(Math.floor(month / 12), month % 12, 1) < end) {
    const year = Math.floor(month / 12), monthIndex = month % 12
    const left = Math.max(start, Date.UTC(year, monthIndex, 1))
    const right = Math.min(end, Date.UTC(year, monthIndex + step, 1))
    const labelMonth = new Date(left)
    const label = locale === 'ja'
      ? `${labelMonth.getUTCMonth() + 1}月`
      : ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][labelMonth.getUTCMonth()]
    ticks.push({ offset: (left - start) / 86_400_000, days: (right - left) / 86_400_000, label })
    month += step
  }
  return ticks
}
