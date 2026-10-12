import { test } from 'node:test'
import assert from 'node:assert/strict'
import { collapsedRows, intervalLanes } from '../src/lib/utils/collapsedTasks.ts'

const tasks = [
  { id: 'a', parent_task_id: null, display_order: 0 },
  { id: 'b', parent_task_id: 'a', display_order: 1 },
  { id: 'c', parent_task_id: 'b', display_order: 2 },
  { id: 'd', parent_task_id: 'a', display_order: 3 },
  { id: 'e', parent_task_id: null, display_order: 4 },
]

test('collapsed parent hides descendants and summarizes leaves only', () => {
  const rows = collapsedRows(tasks, new Set(['a', 'b']))
  assert.deepEqual(rows.map(r => r.task.id), ['a', 'e'])
  assert.deepEqual(rows[0].leaves.map(t => t.id), ['c', 'd'])
  assert.deepEqual(collapsedRows(tasks, new Set(['b'])).map(r => r.task.id), ['a', 'b', 'd', 'e'])
  assert.equal(collapsedRows(tasks, new Set()).length, 5)
})

test('summary never includes tasks outside supplied permission scope', () => {
  const rows = collapsedRows(tasks.filter(t => t.id !== 'c'), new Set(['a']))
  assert.deepEqual(rows[0].leaves.map(t => t.id), ['b', 'd'])
})

test('inclusive overlapping dates use separate lanes; gaps reuse lanes', () => {
  const { bars, laneCount } = intervalLanes([
    { start_date: '2026-09-01', end_date: '2026-09-03' },
    { start_date: '2026-09-03', end_date: '2026-09-03' },
    { start_date: '2026-09-04', end_date: '2026-09-05' },
    { start_date: null, end_date: null },
    { start_date: '2026-09-09', end_date: '2026-09-08' },
  ])
  assert.equal(laneCount, 2)
  assert.deepEqual(bars.map(b => b.lane), [0, 1, 0])
})
