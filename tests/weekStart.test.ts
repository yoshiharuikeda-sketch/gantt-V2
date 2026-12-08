import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_CALENDAR_STYLE, readCalendarStyleSettings } from '../src/lib/utils/calendarStyle.ts'
import { readBarPreferences } from '../src/lib/utils/barAppearance.ts'
import { createTimelineAxis } from '../src/lib/utils/timelineAxis.ts'
import { timelineBoundaryLines, timelineColumns } from '../src/lib/utils/timelineColumns.ts'
import { parsePdfSettings, readPdfPresets } from '../src/lib/pdf/exportSettings.ts'

test('Monday is the default for new, legacy and invalid saved calendar settings', () => {
  assert.equal(DEFAULT_CALENDAR_STYLE.weekStartsOn, 1)
  for (const value of [undefined, null, {}, { weekStartsOn: 2 }, { weekStartsOn: '0' }]) {
    assert.equal(readCalendarStyleSettings(value).weekStartsOn, 1)
  }
  const preferences = readBarPreferences(JSON.parse(JSON.stringify({ calendarStyle: { ...DEFAULT_CALENDAR_STYLE, weekStartsOn: 0 } })))
  assert.equal(preferences.calendarStyle?.weekStartsOn, 0)
})

test('weekly columns and daily boundary lines share the chosen week start across year boundaries', () => {
  const axis = createTimelineAxis(new Date('2026-12-27T00:00:00'), 14, 20, [])
  assert.deepEqual(timelineColumns(axis, 'week').map(c => [c.start, c.end]), [
    ['2026-12-21', '2026-12-27'], ['2026-12-28', '2027-01-03'], ['2027-01-04', '2027-01-10'],
  ])
  assert.deepEqual(timelineColumns(axis, 'week', 'ja', 0).map(c => [c.start, c.end]), [
    ['2026-12-27', '2027-01-02'], ['2027-01-03', '2027-01-09'],
  ])
  assert.deepEqual(timelineBoundaryLines(axis, 'day', true, 0).filter(l => l.level === 'week').map(l => l.key), ['week:2027-01-03'])
  assert.deepEqual(timelineBoundaryLines(axis, 'day', true).filter(l => l.level === 'week').map(l => l.key), ['week:2026-12-28', 'week:2027-01-04'])
  assert.deepEqual(timelineColumns(axis, 'day', 'ja', 0), timelineColumns(axis, 'day', 'ja', 1))
})

test('folded dates still use calendar weeks rather than compressed seven-day groups', () => {
  const axis = createTimelineAxis(new Date('2026-12-06T00:00:00'), 14, 20, [{ start: '2026-12-08', end: '2026-12-10' }])
  const columns = timelineColumns(axis, 'week', 'en', 0)
  assert.deepEqual(columns.map(c => c.start), ['2026-12-06', '2026-12-13'])
  assert.equal(columns[1].x, axis.xAtDay(7))
  assert.equal(columns.reduce((width, c) => width + c.width, 0), axis.width)
})

test('PDF settings preserve Sunday and accept legacy settings as Monday; invalid choices are rejected', () => {
  const base = { sourceId: 'current', startDate: '2026-12-01', endDate: '2026-12-20', columns: ['name'], taskIds: ['task'], paper: 'A4', logo: null }
  const sunday = { ...base, calendarStyle: { ...DEFAULT_CALENDAR_STYLE, weekStartsOn: 0 } }
  assert.equal(parsePdfSettings(sunday).calendarStyle?.weekStartsOn, 0)
  const presets = readPdfPresets(JSON.parse(JSON.stringify([{ id: 'sun', name: 'Sunday', settings: sunday }])))
  assert.equal(presets[0].settings.calendarStyle?.weekStartsOn, 0)
  const legacy: Partial<typeof DEFAULT_CALENDAR_STYLE> = { ...DEFAULT_CALENDAR_STYLE }
  delete legacy.weekStartsOn
  assert.equal(parsePdfSettings({ ...base, calendarStyle: legacy }).calendarStyle?.weekStartsOn, 1)
  for (const weekStartsOn of [2, -1, '0', null]) assert.throws(() => parsePdfSettings({ ...sunday, calendarStyle: { ...sunday.calendarStyle, weekStartsOn } }))
})
