import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addDays, differenceInDays, startOfDay } from 'date-fns'
import { ganttPeriodViewport, ganttRangeViewport } from '../src/lib/utils/ganttPeriodViewport.ts'
import { createTimelineAxis, fitAxisWindow } from '../src/lib/utils/timelineAxis.ts'

const today = new Date('2026-11-08T12:00:00')

test('month shows thirty-six days starting three days ago and week shows ten days starting yesterday', () => {
  for (const days of [10, 36] as const) for (const width of [350, 749, 1600]) {
    const pastDays = days === 36 ? 3 : 1
    const next = ganttPeriodViewport(days, width, today, new Date('2026-01-01'), new Date('2027-12-31'))
    assert.ok(Math.abs(width / next.dayWidth - days) < 0.001)
    const todayX = differenceInDays(startOfDay(today), next.start) * next.dayWidth
    assert.ok(Math.abs((todayX - next.scrollLeft) / next.dayWidth - pastDays) < 0.001)
    assert.equal(next.start.getTime(), new Date('2026-01-01').getTime())
    assert.equal(next.end.getTime(), new Date('2027-12-31').getTime())
  }
  assert.ok(ganttPeriodViewport(10, 1600, today, today, today).dayWidth > 80)
})

test('past and future project dates are preserved while the full preset remains scrollable', () => {
  for (const start of [new Date('2026-05-01'), new Date('2027-05-01')]) for (const days of [10, 36] as const) {
    const next = ganttPeriodViewport(days, 749, today, start, start)
    assert.ok(next.start.getTime() <= start.getTime())
    assert.ok(next.end.getTime() >= start.getTime())
    assert.ok(next.scrollLeft >= 0)
    const maximum = (differenceInDays(next.end, next.start) + 1) * next.dayWidth - 749
    assert.ok(next.scrollLeft <= maximum + 0.001)
  }
})

test('preset boundaries include today and preserve exact day counts across month and year changes', () => {
  for (const date of [new Date('2026-01-01T12:00:00'), new Date('2026-12-31T12:00:00')]) {
    for (const days of [10, 36] as const) {
      const pastDays = days === 36 ? 3 : 1
      const next = ganttPeriodViewport(days, 720, date, startOfDay(date), startOfDay(date))
      assert.equal(next.start.getTime(), addDays(startOfDay(date), -pastDays).getTime())
      assert.equal(differenceInDays(next.end, next.start) + 1, days)
      assert.equal(next.scrollLeft, 0)
    }
  }
})

test('custom range includes both endpoints and expands past project bounds, including a single day', () => {
  const baseStart = new Date('2026-01-01T00:00:00'), baseEnd = new Date('2026-12-31T00:00:00')
  const next = ganttRangeViewport(new Date('2025-12-20T00:00:00'), new Date('2026-01-19T00:00:00'), 930, baseStart, baseEnd)
  assert.equal(next.days, 31)
  assert.equal(next.dayWidth, 30)
  assert.equal(next.startDay, 0)
  assert.equal(next.end.getTime(), baseEnd.getTime())
  const single = ganttRangeViewport(new Date('2027-02-03T00:00:00'), new Date('2027-02-03T00:00:00'), 800, baseStart, baseEnd)
  assert.equal(single.days, 1)
  assert.equal(single.dayWidth, 800)
  assert.equal(single.end.getDate(), 3)
})

test('custom range fits folded dates and different viewport widths', () => {
  const start = new Date('2028-02-20T00:00:00'), end = new Date('2028-03-10T00:00:00')
  for (const width of [320, 749, 1600]) {
    const next = ganttRangeViewport(new Date('2028-02-28T00:00:00'), new Date('2028-03-03T00:00:00'), width, start, end)
    assert.equal(next.days, 5)
    const axis = createTimelineAxis(next.start, differenceInDays(next.end, next.start) + 1, 14, [{ start: '2028-02-29', end: '2028-03-01' }])
    const fit = fitAxisWindow(axis, next.startDay, next.startDay + next.days, width)
    const fitted = createTimelineAxis(next.start, axis.days, fit.dayWidth, [{ start: '2028-02-29', end: '2028-03-01' }], fit.foldWidth)
    assert.ok(Math.abs(fitted.xAtDay(next.startDay + next.days) - fitted.xAtDay(next.startDay) - width) < 0.01)
  }
})

test('custom range rejects reversed or invalid dates and unusable viewport widths', () => {
  const start = new Date('2026-01-01'), end = new Date('2026-12-31')
  assert.throws(() => ganttRangeViewport(end, start, 800, start, end))
  assert.throws(() => ganttRangeViewport(new Date('invalid'), end, 800, start, end))
  for (const width of [0, -1, NaN]) assert.throws(() => ganttRangeViewport(start, end, width, start, end))
})
