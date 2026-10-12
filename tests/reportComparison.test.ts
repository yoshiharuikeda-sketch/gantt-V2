import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compareReportTasks, dateShift, type ReportTask } from '../src/lib/utils/reportComparison.ts'

const task = (id: string, extra: Partial<ReportTask> = {}): ReportTask => ({
  id, name: id, parent_task_id: null, display_order: 0, start_date: '2026-09-01', end_date: '2026-09-10', progress: 20, status: 'in_progress', ...extra,
})
test('compares stable IDs, progress points, completions and schedule independently', () => {
  const result = compareReportTasks([task('a'), task('b')], [task('a', { name: 'renamed', progress: 55 }), task('b', { progress: 100, status: 'completed', end_date: '2026-09-15' })])
  assert.equal(result.rows[0].delta, 35)
  assert.equal(result.rows[0].scheduleChanged, false)
  assert.equal(result.rows[1].endShift, 5)
  assert.deepEqual(result.summary, { progressed: 2, completed: 1, delayed: 1, added: 0, removed: 0 })
})
test('added and removed tasks are not counted as progress or newly completed', () => {
  const result = compareReportTasks([task('gone')], [task('new', { progress: 100, status: 'completed' })])
  assert.deepEqual(result.summary, { progressed: 0, completed: 0, delayed: 0, added: 1, removed: 1 })
  assert.ok(result.rows.every(row => row.delta === null && row.changed))
})
test('parent progress is excluded from counts to avoid double counting', () => {
  const before = [task('parent'), task('child', { parent_task_id: 'parent' })]
  const result = compareReportTasks(before, before.map(item => ({ ...item, progress: 100, status: 'completed' })))
  assert.equal(result.summary.completed, 1)
  assert.equal(result.summary.progressed, 1)
  assert.equal(result.rows[1].task.depth, 1)
})
test('no changes, regressed progress, changed hierarchy and missing dates', () => {
  assert.equal(compareReportTasks([task('a')], [task('a')]).rows[0].changed, false)
  const row = compareReportTasks([task('a')], [task('a', { progress: 10, end_date: null, parent_task_id: 'missing' })]).rows[0]
  assert.equal(row.delta, -10)
  assert.equal(row.endShift, null)
  assert.equal(row.scheduleChanged, true)
  assert.equal(row.changed, true)
  assert.equal(dateShift(null, '2026-09-10'), null)
  assert.equal(dateShift('invalid', '2026-09-10'), null)
  assert.equal(dateShift('2026-09-10', '2026-09-08'), -2)
})
