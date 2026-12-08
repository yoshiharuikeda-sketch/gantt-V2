import { test } from 'node:test'
import assert from 'node:assert/strict'
import { collapsedBarDateLabels, placeJoinedDates } from '../src/lib/utils/collapsedBarDates.ts'

const bar = (startDate: string, endDate: string, x: number, width = 100) => ({ startDate, endDate, x, width, lane: 0, showDates: true })

test('joined dates center on the seam when neighboring labels leave enough room', () => {
  assert.deepEqual(placeJoinedDates([
    { x: 10, width: 25, lane: 0, joined: false },
    { x: 100, width: 40, lane: 0, joined: true },
    { x: 160, width: 25, lane: 0, joined: false },
  ]), [10, 80, 160])
})

test('joined dates move only as far as necessary to avoid same-lane labels', () => {
  const labels = [
    { x: 100, width: 40, lane: 0, joined: true },
    { x: 115, width: 25, lane: 0, joined: false },
    { x: 80, width: 40, lane: 1, joined: false },
  ]
  assert.deepEqual(placeJoinedDates(labels), [71, 115, 80])
  assert.deepEqual(placeJoinedDates(labels.slice(0, 1).concat(labels.slice(2))), [80, 80])
})

test('consecutive tasks combine only the touching end and start dates', () => {
  assert.deepEqual(collapsedBarDateLabels([bar('2027-03-01', '2027-03-25', 0), bar('2027-03-26', '2027-04-20', 100)]), [
    { start: '3/1', join: '3/25-26' }, { end: '4/20' },
  ])
})

test('separated dates, different lanes and individual hiding retain ordinary labels', () => {
  const first = bar('2027-03-01', '2027-03-25', 0)
  for (const next of [bar('2027-04-01', '2027-04-20', 140), { ...bar('2027-03-26', '2027-04-20', 100), lane: 1 }, bar('2027-03-26', '2027-04-20', 160)]) {
    assert.equal(collapsedBarDateLabels([first, next])[0].end, '3/25')
  }
  const labels = collapsedBarDateLabels([first, { ...bar('2027-03-26', '2027-04-20', 100), showDates: false }])
  assert.deepEqual(labels, [{ start: '3/1', end: '3/25' }, {}])
})

test('month and year boundaries remain unambiguous', () => {
  assert.equal(collapsedBarDateLabels([bar('2027-03-01', '2027-03-31', 0), bar('2027-04-01', '2027-04-20', 100)])[0].join, '3/31-4/1')
  assert.equal(collapsedBarDateLabels([bar('2027-12-01', '2027-12-31', 0), bar('2028-01-01', '2028-01-20', 100)])[0].join, '2027/12/31-2028/1/1')
})
