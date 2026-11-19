import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildEmptyTaskPaste } from '../src/lib/utils/taskClipboard.ts'

test('task row clipboard retains dates and progress in the displayed column order', () => {
  const rows = buildEmptyTaskPaste('Contract\t2026-11-30\t2026-11-30\t\t25\nLMS\t2027-12-20\t2027-12-20\t\t0',
    'project', null, 30, ['name', 'start_date', 'end_date', 'assignee', 'progress'])
  assert.deepEqual(rows.map(row => [row.name, row.start_date, row.end_date, row.progress]), [
    ['Contract', '2026-11-30', '2026-11-30', 25], ['LMS', '2027-12-20', '2027-12-20', 0],
  ])
})

test('pasting at the last visible empty row keeps every copied task', () => {
  const names = Array.from({ length: 35 }, (_, index) => `Task ${index + 1}`)
  const rows = buildEmptyTaskPaste(names.join('\n'), 'project', 'phase', 29)
  assert.deepEqual(rows.map(row => row.name), names)
  assert.deepEqual(rows.map(row => row.display_order), names.map((_, index) => 29 + index))
  assert.ok(rows.every(row => row.project_id === 'project' && row.phase_id === 'phase'))
  assert.ok(rows.every(row => Array.isArray(row.dependencies) && row.dependencies.length === 0))
})

test('Windows and old Mac line endings preserve separate rows and skip blank names', () => {
  const rows = buildEmptyTaskPaste('First\r\n\r\nSecond\rThird\r\n', 'project', null, 2)
  assert.deepEqual(rows.map(row => [row.name, row.display_order]), [['First', 2], ['Second', 4], ['Third', 5]])
  assert.deepEqual(buildEmptyTaskPaste('\r\n\t\r\n', 'project', null, 0), [])
})
