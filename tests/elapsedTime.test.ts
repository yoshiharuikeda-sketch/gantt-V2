import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseISO } from 'date-fns'
import { createTimelineAxis } from '../src/lib/utils/timelineAxis.ts'
import {
  DEFAULT_ELAPSED_TIME,
  addCalendarMonths,
  elapsedPdfSpans,
  elapsedTimelineColumns,
  readElapsedTimeSettings,
} from '../src/lib/utils/elapsedTime.ts'

test('readElapsedTimeSettings validates unit, enabled flag and ISO calendar dates', () => {
  assert.deepEqual(readElapsedTimeSettings(null), DEFAULT_ELAPSED_TIME)
  assert.deepEqual(
    readElapsedTimeSettings({ enabled: true, unit: 'week', startDate: '2026-04-01' }),
    { enabled: true, unit: 'week', startDate: '2026-04-01' },
  )
  assert.deepEqual(
    readElapsedTimeSettings({ enabled: 'yes', unit: 'year', startDate: '2026-02-30' }),
    { enabled: false, unit: 'day', startDate: null },
  )
})

test('day unit starts at 1 on startDate and uses negative numbers before startDate without zero', () => {
  const axis = createTimelineAxis(parseISO('2026-04-08'), 5, 40, [])
  const cols = elapsedTimelineColumns(axis, { enabled: true, unit: 'day', startDate: '2026-04-10' })
  assert.deepEqual(cols.map(c => c.label), ['-2日', '-1日', '1日', '2日', '3日'])
  assert.deepEqual(cols.map(c => c.isOrigin), [false, false, true, false, false])
  assert.equal(cols[2].x, 80)
  assert.equal(cols[2].width, 40)
})

test('week unit groups 7-day spans anchored on startDate with negative weeks before startDate', () => {
  const axis = createTimelineAxis(parseISO('2026-04-03'), 21, 14, [])
  const cols = elapsedTimelineColumns(axis, { enabled: true, unit: 'week', startDate: '2026-04-10' })
  assert.deepEqual(cols.map(c => ({ label: c.label, start: c.start, end: c.end, isOrigin: c.isOrigin })), [
    { label: '-1週', start: '2026-04-03', end: '2026-04-09', isOrigin: false },
    { label: '1週', start: '2026-04-10', end: '2026-04-16', isOrigin: true },
    { label: '2週', start: '2026-04-17', end: '2026-04-23', isOrigin: false },
  ])
})

test('month unit anchors on startDate day-of-month and clamps month ends without drift', () => {
  assert.equal(addCalendarMonths('2026-01-31', 1), '2026-02-28')
  assert.equal(addCalendarMonths('2026-01-31', 2), '2026-03-31')
  assert.equal(addCalendarMonths('2026-01-15', -1), '2025-12-15')

  const axis = createTimelineAxis(parseISO('2025-12-31'), 95, 4, [])
  const cols = elapsedTimelineColumns(axis, { enabled: true, unit: 'month', startDate: '2026-01-31' })
  assert.deepEqual(cols.map(c => ({ fullLabel: c.fullLabel, start: c.start, end: c.end, isOrigin: c.isOrigin })), [
    { fullLabel: '-1ヶ月', start: '2025-12-31', end: '2026-01-30', isOrigin: false },
    { fullLabel: '1ヶ月', start: '2026-01-31', end: '2026-02-27', isOrigin: true },
    { fullLabel: '2ヶ月', start: '2026-02-28', end: '2026-03-30', isOrigin: false },
    { fullLabel: '3ヶ月', start: '2026-03-31', end: '2026-04-29', isOrigin: false },
  ])
  // The clipped 5-day tail (20px) switches to the compact label so it stays legible.
  assert.equal(cols[3].label, '3M')
})

test('day unit steps cleanly when zoomed out and hides folded date ranges', () => {
  const axis = createTimelineAxis(parseISO('2026-04-01'), 30, 4, [{ start: '2026-04-11', end: '2026-04-20' }])
  const cols = elapsedTimelineColumns(axis, { enabled: true, unit: 'day', startDate: '2026-04-01' })
  assert.ok(cols.every(c => c.step >= 10))
  // 2026-04-11..2026-04-20 (indices 10..19) is completely folded so that span is omitted.
  assert.deepEqual(cols.map(c => c.label), ['1日', '21日'])
})

test('stepped spans omit label on left-clipped stub to keep labels aligned with real dates', () => {
  const axis = createTimelineAxis(parseISO('2026-04-03'), 20, 4, [])
  const cols = elapsedTimelineColumns(axis, { enabled: true, unit: 'day', startDate: '2026-04-01' })
  assert.equal(cols[0].label, '')
  assert.equal(cols[1].label, '11日')
  assert.equal(cols[1].x, 8 * 4)
})

test('elapsedPdfSpans computes offsets for day, week and month ranges', () => {
  const daySpans = elapsedPdfSpans('2026-02-01', '2026-02-05', 40, { enabled: true, unit: 'day', startDate: '2026-02-03' })
  assert.deepEqual(daySpans.map(s => ({ offset: s.offset, days: s.days, label: s.label, isOrigin: s.isOrigin })), [
    { offset: 0, days: 1, label: '-2日', isOrigin: false },
    { offset: 1, days: 1, label: '-1日', isOrigin: false },
    { offset: 2, days: 1, label: '1日', isOrigin: true },
    { offset: 3, days: 1, label: '2日', isOrigin: false },
    { offset: 4, days: 1, label: '3日', isOrigin: false },
  ])
  assert.deepEqual(elapsedPdfSpans('2026-02-01', '2026-02-05', 40, { enabled: false, unit: 'day', startDate: '2026-02-03' }), [])
  assert.deepEqual(elapsedPdfSpans('2026-02-01', '2026-02-05', 40, { enabled: true, unit: 'day', startDate: null }), [])
})
