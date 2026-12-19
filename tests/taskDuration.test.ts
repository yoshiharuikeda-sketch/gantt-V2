import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_CALENDAR_STYLE, type CalendarStyleSettings } from '../src/lib/utils/calendarStyle.ts'
import {
  MAX_TASK_DURATION_DAYS,
  computeCalendarDuration,
  computeWorkingDuration,
  endDateForWorkingDuration,
  formatTaskDuration,
  nextWorkingDayOnOrAfter,
  parseDurationExpression,
  parseDurationInput,
  planWorkingDurationHolidayRecalc,
  previousWorkingDayOnOrBefore,
  resolveDurationEditDates,
  shiftWorkingTaskDates,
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

test('parseDurationExpression distinguishes calendar days, week shorthand (1w=7d), and working-day suffixes (wd)', () => {
  assert.deepEqual(parseDurationExpression('5'), { mode: 'calendar', days: 5 })
  assert.deepEqual(parseDurationExpression('1w'), { mode: 'calendar', days: 7 })
  assert.deepEqual(parseDurationExpression(' ２ｗ '), { mode: 'calendar', days: 14 })
  assert.deepEqual(parseDurationExpression('1週間'), { mode: 'calendar', days: 7 })
  assert.deepEqual(parseDurationExpression('5wd'), { mode: 'working', days: 5 })
  assert.deepEqual(parseDurationExpression(' ５ｗｄ '), { mode: 'working', days: 5 })
  assert.deepEqual(parseDurationExpression('3実'), { mode: 'working', days: 3 })
  assert.deepEqual(parseDurationExpression('4(+w)'), { mode: 'working', days: 4 })
  assert.equal(parseDurationExpression('0w'), null)
  assert.equal(parseDurationExpression('0wd'), null)
  assert.equal(parseDurationExpression('1000w'), null)
})

test('formatTaskDuration displays plain calendar days for calendar/phase and wd suffix for working-mode leaves', () => {
  assert.equal(formatTaskDuration({ start_date: '2026-05-01', end_date: '2026-05-05', duration_mode: 'calendar' }, DEFAULT_CALENDAR_STYLE), '5')
  assert.equal(formatTaskDuration({ start_date: '2026-05-01', end_date: '2026-05-08', duration_mode: 'working' }, DEFAULT_CALENDAR_STYLE), '3wd')
  assert.equal(formatTaskDuration({ start_date: '2026-05-01', end_date: '2026-05-08', duration_mode: 'working' }, DEFAULT_CALENDAR_STYLE, { isPhase: true }), '8')
  assert.equal(formatTaskDuration({ start_date: null, end_date: null, duration_mode: 'working' }, DEFAULT_CALENDAR_STYLE), null)
})

test('shiftWorkingTaskDates preserves working days across weekends in both directions', () => {
  assert.equal(previousWorkingDayOnOrBefore('2026-06-07', DEFAULT_CALENDAR_STYLE), '2026-06-05')
  // Thu 2026-06-04 .. Fri 2026-06-05 (2wd) moved +2 calendar days (lands on Sat 6/6) -> snaps forward to Mon 6/8 .. Tue 6/9
  assert.deepEqual(
    shiftWorkingTaskDates({
      startDate: '2026-06-04',
      endDate: '2026-06-05',
      daysDelta: 2,
      calendarStyle: DEFAULT_CALENDAR_STYLE,
    }),
    { start_date: '2026-06-08', end_date: '2026-06-09' },
  )
  // Mon 2026-06-08 .. Tue 2026-06-09 (2wd) moved -1 calendar day (lands on Sun 6/7) -> snaps backward to Fri 6/5 .. Mon 6/8
  assert.deepEqual(
    shiftWorkingTaskDates({
      startDate: '2026-06-08',
      endDate: '2026-06-09',
      daysDelta: -1,
      calendarStyle: DEFAULT_CALENDAR_STYLE,
    }),
    { start_date: '2026-06-05', end_date: '2026-06-08' },
  )
})

test('planWorkingDurationHolidayRecalc separates completed vs incomplete working-mode tasks and ignores calendar tasks', () => {
  const prevStyle: CalendarStyleSettings = { ...DEFAULT_CALENDAR_STYLE, customWorkdays: [] }
  const nextStyle: CalendarStyleSettings = { ...DEFAULT_CALENDAR_STYLE, customWorkdays: ['2026-06-06'] } // Sat 6/6 becomes working

  const plan = planWorkingDurationHolidayRecalc(
    [
      { id: 'phase', parent_task_id: null, name: 'Phase', start_date: '2026-06-05', end_date: '2026-06-10', status: 'in_progress', progress: 0, version: 1, duration_mode: 'working' },
      { id: 'cal', parent_task_id: 'phase', name: 'Cal', start_date: '2026-06-05', end_date: '2026-06-08', status: 'in_progress', progress: 0, version: 1, duration_mode: 'calendar' },
      { id: 'open-w', parent_task_id: 'phase', name: 'Open W', start_date: '2026-06-05', end_date: '2026-06-08', status: 'in_progress', progress: 0, version: 2, duration_mode: 'working' },
      { id: 'done-w', parent_task_id: 'phase', name: 'Done W', start_date: '2026-06-05', end_date: '2026-06-08', status: 'completed', progress: 100, version: 3, duration_mode: 'working' },
    ],
    prevStyle,
    nextStyle,
  )

  assert.equal(plan.incompleteChanges.length, 1)
  assert.equal(plan.incompleteChanges[0].id, 'open-w')
  assert.deepEqual({ start: plan.incompleteChanges[0].start_date, end: plan.incompleteChanges[0].end_date }, { start: '2026-06-05', end: '2026-06-06' })
  assert.equal(plan.completedChanges.length, 1)
  assert.equal(plan.completedChanges[0].id, 'done-w')
})
