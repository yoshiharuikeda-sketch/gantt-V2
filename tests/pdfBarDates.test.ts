import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pdfBarDateLabels, type PdfDateBar } from '../src/lib/pdf/barDateLabels.ts'

const measure = (text: string) => text.length * 2
const bounds = { left: 100, right: 500 }
const bar = (startDate: string, endDate: string, x = 200, width = 100): PdfDateBar => ({ startDate, endDate, x, width, y: 20, lane: 0, showDates: true })

test('milestones show one date centered below the symbol and honor date hiding', () => {
  const milestone = { ...bar('2027-03-01', '2027-03-01', 200, 10), singleDate: true }
  assert.deepEqual(pdfBarDateLabels([milestone], measure, bounds), [{ text: '03/01', x: 200, y: 20 }])
  assert.deepEqual(pdfBarDateLabels([{ ...milestone, showDates: false }], measure, bounds), [])
  assert.equal(pdfBarDateLabels([{ ...milestone, singleDate: false }], measure, bounds).length, 2)
})

test('ordinary dates use the screen format and move outside short bars', () => {
  const long = pdfBarDateLabels([bar('2027-03-01', '2027-03-25')], measure, bounds)
  assert.deepEqual(long, [{ text: '03/01', x: 200, y: 20 }, { text: '03/25', x: 290, y: 20 }])
  const short = pdfBarDateLabels([bar('2027-03-01', '2027-03-02', 200, 20)], measure, bounds)
  assert.deepEqual(short, [{ text: '03/01', x: 190, y: 20 }, { text: '03/02', x: 220, y: 20 }])
})

test('collapsed consecutive dates share the screen seam label and omit duplicate ends', () => {
  const labels = pdfBarDateLabels([bar('2027-03-01', '2027-03-25'), bar('2027-03-26', '2027-04-20', 300)], measure, bounds, true)
  assert.deepEqual(labels, [{ text: '3/1', x: 200, y: 20 }, { text: '3/25-26', x: 293, y: 20 }, { text: '4/20', x: 392, y: 20 }])
})

test('hidden dates and different lanes do not merge; edge labels stay within the chart', () => {
  const bars = [bar('2027-03-01', '2027-03-25'), { ...bar('2027-03-26', '2027-04-20', 300), lane: 1 }]
  assert.equal(pdfBarDateLabels(bars, measure, bounds, true).length, 4)
  assert.deepEqual(pdfBarDateLabels([{ ...bars[0], showDates: false }], measure, bounds, true), [])
  const labels = pdfBarDateLabels([bar('2027-03-01', '2027-03-01', 100, 1), bar('2027-04-01', '2027-04-01', 499, 1)], measure, bounds)
  assert.ok(labels.every(label => label.x >= bounds.left && label.x + measure(label.text) <= bounds.right))
})

test('joined date labels avoid nearby endpoints in the same lane', () => {
  const labels = pdfBarDateLabels([bar('2027-03-01', '2027-03-25', 200, 20), bar('2027-03-26', '2027-04-20', 220, 20)], measure, bounds, true)
  for (let i = 0; i < labels.length; i++) {
    for (let j = i + 1; j < labels.length; j++) {
      const a = labels[i], b = labels[j]
      assert.ok(a.x + measure(a.text) <= b.x || b.x + measure(b.text) <= a.x)
    }
  }
})
