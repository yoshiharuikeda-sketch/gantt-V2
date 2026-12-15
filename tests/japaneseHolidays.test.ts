import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isJapaneseHoliday, japaneseHolidayName } from '../src/lib/utils/japaneseHolidays.ts'
import {
  DEFAULT_CALENDAR_STYLE,
  applyCustomHolidayRange,
  calendarShadeCss,
  dayShadeKind,
  readCalendarStyleSettings,
  shadeColorForKind,
  toggleShadedWeekday,
  weekdayShortLabel,
} from '../src/lib/utils/calendarStyle.ts'
import { readBarPreferences } from '../src/lib/utils/barAppearance.ts'
import { createTimelineAxis } from '../src/lib/utils/timelineAxis.ts'
import { timelineBoundaryLines, timelineShadeBands } from '../src/lib/utils/timelineColumns.ts'

test('Japanese national holidays include fixed, happy-monday, equinox, substitute, and citizens holidays', () => {
  assert.equal(japaneseHolidayName('2026-01-01', 'ja'), '元日')
  assert.equal(japaneseHolidayName('2026-01-01', 'en'), "New Year's Day")
  assert.equal(japaneseHolidayName('2026-01-12', 'ja'), '成人の日')
  assert.equal(japaneseHolidayName('2026-03-20', 'ja'), '春分の日')
  // 2026-05-03 is Sunday, May 4 & 5 are holidays -> substitute holiday moves to May 6
  assert.equal(japaneseHolidayName('2026-05-06', 'ja'), '振替休日')
  // 2026-09-21 Respect for the Aged Day, 2026-09-23 Autumnal Equinox -> 2026-09-22 Citizens' Holiday
  assert.equal(japaneseHolidayName('2026-09-21', 'ja'), '敬老の日')
  assert.equal(japaneseHolidayName('2026-09-22', 'ja'), '国民の休日')
  assert.equal(japaneseHolidayName('2026-09-23', 'ja'), '秋分の日')
  assert.equal(isJapaneseHoliday('2026-12-08'), false)
  assert.equal(japaneseHolidayName('not-a-date'), null)
})

test('calendar style settings persist cleanly and reject invalid entries', () => {
  const custom = {
    showWeekdays: false,
    shadedWeekdays: [3, 0, 3, 9, -1],
    shadeHolidays: false,
    customHolidays: ['2026-12-29', '2026-02-30', '2026-12-29', '2026-08-13'],
    shadeInWeekView: false,
    shadeInMonthView: false,
    emphasizeBoundaries: false,
    shadePattern: 'cross' as const,
    satColor: '#3b82f6',
    sunColor: '#ef4444',
    weekdayColor: 'not-hex',
  }
  const prefs = readBarPreferences(JSON.parse(JSON.stringify({ calendarStyle: custom })))
  assert.deepEqual(prefs.calendarStyle, {
    weekStartsOn: 1,
    showWeekdays: false,
    shadedWeekdays: [0, 3],
    shadeHolidays: false,
    customHolidays: ['2026-08-13', '2026-12-29'],
    customWorkdays: [],
    shadeInWeekView: false,
    shadeInMonthView: false,
    emphasizeBoundaries: false,
    shadePattern: 'cross',
    satColor: '#3b82f6',
    sunColor: '#ef4444',
    weekdayColor: DEFAULT_CALENDAR_STYLE.weekdayColor,
  })
  assert.deepEqual(readCalendarStyleSettings(null), DEFAULT_CALENDAR_STYLE)
  assert.deepEqual(toggleShadedWeekday([0, 6], 3), [0, 3, 6])
  assert.deepEqual(toggleShadedWeekday([0, 3, 6], 6), [0, 3])
  assert.equal(weekdayShortLabel(6, 'ja'), '土')
  assert.equal(weekdayShortLabel(6, 'en'), 'Sat')
  assert.equal(shadeColorForKind('sat', DEFAULT_CALENDAR_STYLE), DEFAULT_CALENDAR_STYLE.satColor)
  assert.equal(calendarShadeCss('#93c5fd', 'solid').backgroundImage, undefined)
  assert.ok(calendarShadeCss('#93c5fd', 'diagonal').backgroundImage?.includes('repeating-linear-gradient'))
  assert.ok(calendarShadeCss('#93c5fd', 'cross').backgroundImage?.includes('45deg'))
  assert.equal(calendarShadeCss('#93c5fd', 'dots').backgroundSize, '6px 6px')

  const added = applyCustomHolidayRange(['2026-12-28'], '2026-12-31', '2026-12-29', 'add')
  assert.deepEqual(added, ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31'])
  const removed = applyCustomHolidayRange(added, '2026-12-29', '2026-12-30', 'remove')
  assert.deepEqual(removed, ['2026-12-28', '2026-12-31'])
})

test('dayShadeKind respects selected weekdays, holidays, and custom dates', () => {
  // 2026-05-06 is Wednesday (3) and a Japanese substitute holiday
  assert.equal(dayShadeKind('2026-05-06', 3, DEFAULT_CALENDAR_STYLE), 'sun')
  assert.equal(dayShadeKind('2026-05-06', 3, { ...DEFAULT_CALENDAR_STYLE, shadeHolidays: false }), null)
  // Custom weekday (Wednesday)
  assert.equal(dayShadeKind('2026-05-13', 3, { ...DEFAULT_CALENDAR_STYLE, shadedWeekdays: [3] }), 'weekday')
  // Custom holiday date
  assert.equal(dayShadeKind('2026-12-29', 2, { ...DEFAULT_CALENDAR_STYLE, customHolidays: ['2026-12-29'] }), 'sun')
  // Saturday & Sunday
  assert.equal(dayShadeKind('2026-12-05', 6, DEFAULT_CALENDAR_STYLE), 'sat')
  assert.equal(dayShadeKind('2026-12-06', 0, DEFAULT_CALENDAR_STYLE), 'sun')
  // Explicit workday override un-shades weekends, JP holidays, and custom holidays
  assert.equal(dayShadeKind('2026-12-05', 6, { ...DEFAULT_CALENDAR_STYLE, customWorkdays: ['2026-12-05'] }), null)
  assert.equal(dayShadeKind('2026-05-06', 3, { ...DEFAULT_CALENDAR_STYLE, customWorkdays: ['2026-05-06'] }), null)
})

test('timelineShadeBands respects zoom level, shadeInWeekView, and folded ranges', () => {
  const axis = createTimelineAxis(new Date(2026, 11, 1), 14, 14, [{ start: '2026-12-05', end: '2026-12-06' }])
  // 2026-12-05..06 is folded, 2026-12-12..13 is visible weekend
  const weekOn = timelineShadeBands(axis, 'week', { ...DEFAULT_CALENDAR_STYLE, shadeInWeekView: true })
  assert.deepEqual(weekOn.map(b => b.date), ['2026-12-12', '2026-12-13'])
  const weekOff = timelineShadeBands(axis, 'week', { ...DEFAULT_CALENDAR_STYLE, shadeInWeekView: false })
  assert.deepEqual(weekOff, [])
  const narrowMonthAxis = createTimelineAxis(new Date(2026, 11, 1), 14, 2, [])
  assert.deepEqual(timelineShadeBands(narrowMonthAxis, 'month', DEFAULT_CALENDAR_STYLE), [])
  const mediumMonthAxis = createTimelineAxis(new Date(2026, 11, 1), 14, 5, [])
  assert.deepEqual(timelineShadeBands(mediumMonthAxis, 'month', DEFAULT_CALENDAR_STYLE), [])
  for (const dayWidth of [5, 4, 2]) {
    const monthAxis = createTimelineAxis(new Date(2026, 11, 1), 14, dayWidth, [])
    const monthOnly = { ...DEFAULT_CALENDAR_STYLE, shadeInWeekView: false, shadeInMonthView: true }
    assert.ok(timelineShadeBands(monthAxis, 'month', monthOnly).length > 0)
    assert.deepEqual(timelineShadeBands(monthAxis, 'week', monthOnly), [])
    const weekOnly = { ...DEFAULT_CALENDAR_STYLE, shadeInWeekView: true, shadeInMonthView: false }
    assert.ok(timelineShadeBands(monthAxis, 'week', weekOnly).length > 0)
    assert.deepEqual(timelineShadeBands(monthAxis, 'month', weekOnly), [])
    assert.ok(timelineShadeBands(monthAxis, 'day', { ...monthOnly, shadeInMonthView: false }).length > 0)
  }
})

test('timelineBoundaryLines emits week, month, and year boundaries per zoom level', () => {
  // Spans Dec 28, 2025 .. Jan 10, 2026
  const axis = createTimelineAxis(new Date(2025, 11, 28), 14, 28, [])
  const dayLines = timelineBoundaryLines(axis, 'day', true)
  assert.ok(dayLines.some(l => l.level === 'week'))
  assert.ok(dayLines.some(l => l.level === 'year' && l.key === 'year:2026-01-01'))
  const weekLines = timelineBoundaryLines(axis, 'week', true)
  assert.ok(!weekLines.some(l => l.level === 'week'))
  assert.ok(weekLines.some(l => l.level === 'year'))
  const disabled = timelineBoundaryLines(axis, 'day', false)
  assert.deepEqual(disabled, [])
})
