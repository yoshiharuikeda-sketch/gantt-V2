import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_CALENDAR_STYLE, type CalendarStyleSettings } from '../src/lib/utils/calendarStyle.ts'
import {
  MAX_TASK_DURATION_DAYS,
  computeCalendarDuration,
  computeWorkingDuration,
  endDateForWorkingDuration,
  nextWorkingDayOnOrAfter,
  parseDurationInput,
  resolveDurationEditDates,
} from '../src/lib/utils/taskDuration.ts'

test('computeCalendarDuration computes inclusive days and validates input', () => {
  assert.equal(computeCalendarDuration('2026-05-01', '2026-05-01'), 1)
  assert.equal(computeCalendarDuration('2026-05-01', '2026-05-05'), 5)
  assert.equal(computeCalendarDuration('2026-05-05', '2026-05-01'), null)
  assert.equal(computeCalendarDuration(null, '2026-05-05'), null)
  assert.equal(computeCalendarDuration('2026-05-01', null), null)
})

test('computeWorkingDuration respects weekends, holidays, custom holidays, and customWorkdays overrides', () => {
  // 2026-05-01 (Fri) .. 2026-05-07 (Thu):
  // Fri 5/1 = working
  // Sat 5/2 = shaded weekday
  // Sun 5/3 = shaded weekday + JP holiday
  // Mon 5/4 = JP holiday
  // Tue 5/5 = JP holiday
  // Wed 5/6 = JP substitute holiday
  // Thu 5/7 = working
  assert.equal(computeWorkingDuration('2026-05-01', '2026-05-07', DEFAULT_CALENDAR_STYLE), 2)

  // Overriding Saturday 5/2 and Holiday 5/4 to customWorkdays increases working days from 2 to 4
  const overridden: CalendarStyleSettings = {
    ...DEFAULT_CALENDAR_STYLE,
    customHolidays: ['2026-05-07'],
    customWorkdays: ['2026-05-02', '2026-05-04'],
  }
  assert.equal(computeWorkingDuration('2026-05-01', '2026-05-07', overridden), 3)
})

test('parseDurationInput normalizes fullwidth numerals and optional unit suffixes', () => {
  assert.equal(parseDurationInput('5'), 5)
  assert.equal(parseDurationInput(' １２日 '), 12)
  assert.equal(parseDurationInput('3days'), 3)
  assert.equal(parseDurationInput('4 d'), 4)
  assert.equal(parseDurationInput('0'), null)
  assert.equal(parseDurationInput('-2'), null)
  assert.equal(parseDurationInput('abc'), null)
  assert.equal(parseDurationInput(String(MAX_TASK_DURATION_DAYS + 1)), null)
})

test('nextWorkingDayOnOrAfter and endDateForWorkingDuration skip non-working days unless overridden', () => {
  // 2026-05-02 is Saturday; next working day under default Golden Week holidays is 2026-05-07 (Thu)
  assert.equal(nextWorkingDayOnOrAfter('2026-05-02', DEFAULT_CALENDAR_STYLE), '2026-05-07')

  // If 2026-05-03 (Sun / holiday) is marked as a custom workday, snap stops on 2026-05-03
  const sundayOpen: CalendarStyleSettings = {
    ...DEFAULT_CALENDAR_STYLE,
    customWorkdays: ['2026-05-03'],
  }
  assert.equal(nextWorkingDayOnOrAfter('2026-05-02', sundayOpen), '2026-05-03')

  // Starting 2026-05-01 (Fri) for 3 working days lands on 2026-05-08 (Fri)
  assert.equal(endDateForWorkingDuration('2026-05-01', 3, DEFAULT_CALENDAR_STYLE), '2026-05-08')
})

test('resolveDurationEditDates inserts new bars and resizes anchored tasks cleanly', () => {
  // Undated task: Duration (W) snaps Saturday 2026-05-02 anchor to Monday 2026-05-07? Wait: 5/2..5/6 are shaded in GW -> 5/7..5/11
  assert.deepEqual(
    resolveDurationEditDates({
      kind: 'w',
      days: 3,
      currentStart: null,
      currentEnd: null,
      defaultAnchorDate: '2026-05-02',
      calendarStyle: DEFAULT_CALENDAR_STYLE,
    }),
    { start_date: '2026-05-07', end_date: '2026-05-11' },
  )

  // Undated task: Duration (C) starts directly on anchor without skipping shaded days
  assert.deepEqual(
    resolveDurationEditDates({
      kind: 'c',
      days: 3,
      currentStart: null,
      currentEnd: null,
      defaultAnchorDate: '2026-05-02',
      calendarStyle: DEFAULT_CALENDAR_STYLE,
    }),
    { start_date: '2026-05-02', end_date: '2026-05-04' },
  )

  // Existing start_date remains anchored when updating Duration (C) or Duration (W)
  assert.deepEqual(
    resolveDurationEditDates({
      kind: 'c',
      days: 5,
      currentStart: '2026-06-01',
      currentEnd: '2026-06-03',
      defaultAnchorDate: '2026-06-10',
      calendarStyle: DEFAULT_CALENDAR_STYLE,
    }),
    { start_date: '2026-06-01', end_date: '2026-06-05' },
  )

  // Only end_date set: computes start_date backwards
  assert.deepEqual(
    resolveDurationEditDates({
      kind: 'w',
      days: 2,
      currentStart: null,
      currentEnd: '2026-06-08', // Mon
      defaultAnchorDate: '2026-06-10',
      calendarStyle: DEFAULT_CALENDAR_STYLE,
    }),
    { start_date: '2026-06-05', end_date: '2026-06-08' },
  )
})
