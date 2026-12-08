import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pdfCalendarTicks, pdfYearSpans } from '../src/lib/pdf/calendarTicks.ts'
import { parsePdfSettings, readPdfPresets } from '../src/lib/pdf/exportSettings.ts'

test('month label intervals override automatic spacing and survive preset storage', () => {
  for (const interval of [1, 2, 3, 6, 12]) {
    const ticks = pdfCalendarTicks('2027-01-01', '2027-12-31', 300, 'ja', 1, interval)
    assert.equal(ticks.length, 12 / interval)
    assert.equal(ticks.reduce((sum, tick) => sum + tick.days, 0), 365)
    const settings = parsePdfSettings({ startDate: '2027-01-01', endDate: '2027-12-31', sourceId: 'current', columns: ['name'], taskIds: ['t'], paper: 'A4', logo: null, monthLabelInterval: interval })
    const presets = readPdfPresets(JSON.parse(JSON.stringify([{ id: 'p', name: '設定', settings }])))
    assert.equal(presets[0].settings.monthLabelInterval, interval)
    for (const bad of [0, -1, 4, 1.5, '2', null]) assert.throws(() => parsePdfSettings({ ...settings, monthLabelInterval: bad }))
  }
})

test('weekly PDF ticks align to the chosen weekday across year boundaries', () => {
  for (const weekday of [0, 1] as const) {
    const ticks = pdfCalendarTicks('2026-12-30', '2027-02-10', 300, 'ja', weekday)
    for (const tick of ticks.slice(1)) {
      const date = new Date(Date.parse('2026-12-30') + tick.offset * 86_400_000)
      assert.equal(date.getUTCDay(), weekday)
    }
    assert.equal(ticks.reduce((sum, tick) => sum + tick.days, 0), 43)
    assert.equal(ticks[0].label, weekday === 1 ? '12/28' : '12/27')
  }
})

test('monthly PDF ticks use calendar boundaries and preserve leap days and clipped ranges', () => {
  const ticks = pdfCalendarTicks('2028-01-15', '2028-04-12', 250, 'ja')
  assert.deepEqual(ticks.map(t => t.label), ['1月', '2月', '3月', '4月'])
  assert.deepEqual(ticks.map(t => t.days), [17, 29, 31, 12])
  const long = pdfCalendarTicks('2026-02-15', '2030-12-31', 300, 'en')
  assert.ok(long.length <= 6)
  assert.ok(long.slice(1).every(t => t.label === 'Jan'))
})

test('year headings align with calendar years and clip to the export period', () => {
  assert.deepEqual(pdfYearSpans('2027-12-20', '2028-03-01'), [
    { year: 2027, offset: 0, days: 12 },
    { year: 2028, offset: 12, days: 61 },
  ])
})

test('short PDF periods retain daily ticks', () => {
  const ticks = pdfCalendarTicks('2026-12-01', '2026-12-07', 300, 'ja')
  assert.equal(ticks.length, 7)
  assert.ok(ticks.every(t => t.days === 1))
})
