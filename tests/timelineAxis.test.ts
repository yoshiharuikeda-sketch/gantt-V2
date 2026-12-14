import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addDays, format } from 'date-fns'
import { axisDateAtX, axisDragDelta, createDragDateRange, createTimelineAxis, fitAxisWindow, readFoldedRanges, FOLD_WIDTH } from '../src/lib/utils/timelineAxis.ts'
import { timelineColumns } from '../src/lib/utils/timelineColumns.ts'
import { barLabelLayout, readBarPreferences } from '../src/lib/utils/barAppearance.ts'

const start = new Date('2026-11-01T00:00:00')
const folded = [{ start: '2026-11-10', end: '2026-11-19' }]

test('overlapping and adjacent periods merge, invalid saved ranges are discarded', () => {
  assert.deepEqual(readFoldedRanges([{ start: '2026-11-15', end: '2026-11-20' }, ...folded,
    { start: '2026-11-21', end: '2026-11-21' }, { start: '2026-02-30', end: '2026-03-02' }, { start: '2026-11-25', end: '2026-11-01' }, null]), [{ start: '2026-11-10', end: '2026-11-21' }])
  assert.deepEqual(readFoldedRanges(undefined), [])
  assert.deepEqual(readBarPreferences(JSON.parse(JSON.stringify({ foldedRanges: folded }))).foldedRanges, folded)
  assert.equal(readBarPreferences({}).foldedRanges, undefined)
})

test('day, week and month scale preserve the same folded calendar dates', () => {
  for (const dayWidth of [2, 14, 80]) {
    const axis = createTimelineAxis(start, 30, dayWidth, folded)
    assert.equal(axis.width, 20 * dayWidth + FOLD_WIDTH)
    assert.equal(axis.folds.length, 1)
    assert.equal(axis.xAtDay(9), 9 * dayWidth)
    assert.equal(axis.xAtDay(19), 9 * dayWidth + FOLD_WIDTH)
    for (const day of [0, 8, 9, 14, 19, 29, 30]) assert.ok(Math.abs(axis.dayAtX(axis.xAtDay(day)) - day) < 0.00001)
    assert.equal(axis.isHidden('2026-11-10'), true)
    assert.equal(axis.isHidden('2026-11-20'), false)
  }
})

test('folded bars disappear and crossing bars compress without changing source dates', () => {
  const axis = createTimelineAxis(start, 30, 20, folded)
  assert.equal(axis.bar('2026-11-11', '2026-11-18'), null)
  assert.deepEqual(axis.bar('2026-11-01', '2026-11-30'), { x: 0, width: 20 * 20 + FOLD_WIDTH })
  assert.deepEqual(axis.bar('2026-11-20', '2026-11-20'), { x: 9 * 20 + FOLD_WIDTH, width: 20 })
  const unchanged = { start: '2026-11-01', end: '2026-11-30' }
  axis.bar(unchanged.start, unchanged.end)
  assert.deepEqual(unchanged, { start: '2026-11-01', end: '2026-11-30' })
})

test('month headers shrink and fully folded months are replaced by a marker', () => {
  const axis = createTimelineAxis(start, 61, 2, folded)
  const months = timelineColumns(axis, 'month')
  assert.deepEqual(months.map(c => [c.start, c.end, c.width]), [['2026-11-01', '2026-11-30', 52], ['2026-12-01', '2026-12-31', 62]])
  const fullMonth = createTimelineAxis(start, 61, 2, [{ start: '2026-11-01', end: '2026-11-30' }])
  assert.equal(timelineColumns(fullMonth, 'month').length, 1)
  assert.equal(timelineColumns(fullMonth, 'month')[0].start, '2026-12-01')
  assert.equal(fullMonth.folds[0].width, FOLD_WIDTH)
  assert.equal(timelineColumns(axis, 'day').length, 51)
  assert.ok(timelineColumns(axis, 'week').every(column => column.width > 0))
})

test('calendar dates outside the timeline and fully folded timelines remain safe and restorable', () => {
  const axis = createTimelineAxis(start, 30, 5, [{ start: '2026-01-01', end: '2026-12-31' }])
  assert.equal(axis.width, FOLD_WIDTH)
  assert.equal(timelineColumns(axis, 'day').length, 0)
  assert.equal(axis.folds[0].range.start, '2026-01-01')
  assert.equal(axis.bar('2026-11-01', '2026-11-30'), null)
  const restored = createTimelineAxis(start, 30, 5, [])
  assert.equal(restored.width, 150)
  assert.equal(restored.xAtDay(-2), -10)
  assert.equal(restored.dayAtX(160), 32)
  const outside = createTimelineAxis(start, 30, 5, [{ start: '2027-01-01', end: '2027-01-10' }])
  assert.equal(outside.width, 150)
})

test('full view and calendar windows fit visible days plus partial folded markers', () => {
  const axis = createTimelineAxis(start, 30, 1, folded)
  for (const [from, to] of [[0, 30], [5, 23], [12, 29]]) {
    const fit = fitAxisWindow(axis, from, to, 800)
    const fitted = createTimelineAxis(start, 30, fit.dayWidth, folded, fit.foldWidth)
    assert.ok(Math.abs(fitted.xAtDay(to) - fitted.xAtDay(from) - 800) < 0.001)
  }
  const allHidden = fitAxisWindow(axis, 10, 15, 800)
  assert.ok(Number.isFinite(allHidden.dayWidth) && allHidden.dayWidth > 0)
})

test('dragging across a folded gap maps to real calendar days in both directions', () => {
  const axis = createTimelineAxis(start, 30, 20, folded)
  const before = axis.xAtDay(8), after = axis.xAtDay(20)
  assert.equal(axisDragDelta(axis, before, after), 12)
  assert.equal(axisDragDelta(axis, after, before), -12)
  assert.equal(axisDragDelta(axis, before, before), 0)
  assert.equal(format(axis.dateAtX(after), 'yyyy-MM-dd'), format(addDays(start, 20), 'yyyy-MM-dd'))
})

test('labels avoid the collapsed marker and retain their alignment', () => {
  const viewport = { left: 0, right: 800, gaps: [{ left: 300, right: 312 }] }
  assert.deepEqual(barLabelLayout(1000, 'left', 0, 0, viewport), { width: 300, left: 0, textAlign: 'left' })
  assert.deepEqual(barLabelLayout(1000, 'right', 0, 0, viewport), { width: 488, left: 312, textAlign: 'right' })
  assert.deepEqual(barLabelLayout(1000, 'center', 0, 0, viewport), { width: 488, left: 312, textAlign: 'center' })
})

test('axisDateAtX and createDragDateRange map column bounds and drag directions', () => {
  const axis = createTimelineAxis(start, 30, 40, [])
  assert.equal(axisDateAtX(axis, 0), '2026-11-01')
  assert.equal(axisDateAtX(axis, 39), '2026-11-01')
  assert.equal(axisDateAtX(axis, 40), '2026-11-02')
  assert.equal(axisDateAtX(axis, -5), '2026-10-31')

  const forward = createDragDateRange(axisDateAtX(axis, 35), axisDateAtX(axis, 165))
  assert.deepEqual(forward, { start: '2026-11-01', end: '2026-11-05' })

  const backward = createDragDateRange(axisDateAtX(axis, 165), axisDateAtX(axis, 10))
  assert.deepEqual(backward, { start: '2026-11-01', end: '2026-11-05' })

  const singleDay = createDragDateRange(axisDateAtX(axis, 85), axisDateAtX(axis, 115))
  assert.deepEqual(singleDay, { start: '2026-11-03', end: '2026-11-03' })

  const foldedAxis = createTimelineAxis(start, 30, 20, folded)
  assert.deepEqual(
    createDragDateRange(axisDateAtX(foldedAxis, foldedAxis.xAtDay(8) + 15), axisDateAtX(foldedAxis, foldedAxis.xAtDay(20) + 10)),
    { start: '2026-11-09', end: '2026-11-21' },
  )
})
