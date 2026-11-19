import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addDays, differenceInDays, startOfDay } from 'date-fns'
import { ganttPeriodViewport } from '../src/lib/utils/ganttPeriodViewport.ts'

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
