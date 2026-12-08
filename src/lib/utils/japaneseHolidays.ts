import type { Locale } from '../i18n/locale.ts'

type HolidayEntry = { ja: string; en: string }

const yearCache = new Map<number, Map<string, HolidayEntry>>()

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

function iso(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`
}

function nthMonday(year: number, month: number, nth: number): number {
  const firstDow = new Date(Date.UTC(year, month - 1, 1)).getUTCDay()
  const firstMon = 1 + ((8 - firstDow) % 7)
  return firstMon + (nth - 1) * 7
}

function vernalEquinoxDay(year: number): number {
  return Math.floor(20.8431 + 0.242194 * (year - 1980) - Math.floor((year - 1980) / 4))
}

function autumnalEquinoxDay(year: number): number {
  return Math.floor(23.2488 + 0.242194 * (year - 1980) - Math.floor((year - 1980) / 4))
}

function buildYearHolidays(year: number): Map<string, HolidayEntry> {
  const cached = yearCache.get(year)
  if (cached) return cached

  const base = new Map<string, HolidayEntry>()
  const add = (month: number, day: number, ja: string, en: string) => {
    base.set(iso(year, month, day), { ja, en })
  }

  // Fixed & Happy Monday national holidays (Act on National Holidays of Japan)
  add(1, 1, '元日', "New Year's Day")
  add(1, year >= 2000 ? nthMonday(year, 1, 2) : 15, '成人の日', 'Coming of Age Day')
  add(2, 11, '建国記念の日', 'National Foundation Day')
  if (year >= 2020) add(2, 23, '天皇誕生日', "Emperor's Birthday")
  else if (year >= 1989 && year <= 2018) add(12, 23, '天皇誕生日', "Emperor's Birthday")
  if (year >= 1980 && year <= 2099) {
    add(3, vernalEquinoxDay(year), '春分の日', 'Vernal Equinox Day')
    add(9, autumnalEquinoxDay(year), '秋分の日', 'Autumnal Equinox Day')
  }
  add(4, 29, '昭和の日', 'Showa Day')
  add(5, 3, '憲法記念日', 'Constitution Memorial Day')
  add(5, 4, 'みどりの日', 'Greenery Day')
  add(5, 5, 'こどもの日', "Children's Day")
  add(7, year >= 2003 ? nthMonday(year, 7, 3) : 20, '海の日', 'Marine Day')
  if (year >= 2016) add(8, 11, '山の日', 'Mountain Day')
  add(9, year >= 2003 ? nthMonday(year, 9, 3) : 15, '敬老の日', 'Respect for the Aged Day')
  add(10, year >= 2000 ? nthMonday(year, 10, 2) : 10, 'スポーツの日', 'Sports Day')
  add(11, 3, '文化の日', 'Culture Day')
  add(11, 23, '勤労感謝の日', 'Labor Thanksgiving Day')

  const result = new Map<string, HolidayEntry>(base)

  // Citizens' Holiday (weekday directly between two national holidays)
  for (const key of base.keys()) {
    const time = Date.parse(`${key}T00:00:00Z`)
    const plus1 = new Date(time + 86_400_000)
    const plus2 = new Date(time + 2 * 86_400_000)
    const plus1Iso = plus1.toISOString().slice(0, 10)
    const plus2Iso = plus2.toISOString().slice(0, 10)
    if (plus1.getUTCDay() !== 0 && !base.has(plus1Iso) && base.has(plus2Iso)) {
      result.set(plus1Iso, { ja: '国民の休日', en: "Citizens' Holiday" })
    }
  }

  // Substitute Holiday (when a national holiday falls on Sunday, next non-holiday weekday)
  for (const key of [...base.keys()].sort()) {
    const time = Date.parse(`${key}T00:00:00Z`)
    if (new Date(time).getUTCDay() !== 0) continue
    let nextTime = time + 86_400_000
    while (result.has(new Date(nextTime).toISOString().slice(0, 10))) {
      nextTime += 86_400_000
    }
    const subIso = new Date(nextTime).toISOString().slice(0, 10)
    if (Number(subIso.slice(0, 4)) === year) {
      result.set(subIso, { ja: '振替休日', en: 'Substitute Holiday' })
    }
  }

  yearCache.set(year, result)
  return result
}

export function japaneseHolidayName(isoDate: string, locale: Locale = 'ja'): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null
  const year = Number(isoDate.slice(0, 4))
  if (year < 1949 || year > 2099) return null
  const entry = buildYearHolidays(year).get(isoDate)
  return entry ? entry[locale] : null
}

export function isJapaneseHoliday(isoDate: string): boolean {
  return japaneseHolidayName(isoDate) !== null
}
