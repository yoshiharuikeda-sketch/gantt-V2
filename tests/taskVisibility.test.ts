import test from 'node:test'
import assert from 'node:assert/strict'
import { filterCompletedTasks } from '../src/lib/utils/taskVisibility.ts'
import { collapsedRows } from '../src/lib/utils/collapsedTasks.ts'

const rows = [
  { id: 'parent', parent_task_id: null, display_order: 0, status: 'in_progress', progress: 100 },
  { id: 'done', parent_task_id: 'parent', display_order: 1, status: 'completed', progress: 0 },
  { id: 'active', parent_task_id: 'parent', display_order: 2, status: 'blocked', progress: 100 },
  { id: 'done-parent', parent_task_id: null, display_order: 3, status: 'completed', progress: 100 },
  { id: 'active-child', parent_task_id: 'done-parent', display_order: 4, status: 'not_started', progress: 0 },
]

test('hides by completed status, preserves unfinished descendants and original data', () => {
  const before = structuredClone(rows)
  assert.deepEqual(filterCompletedTasks(rows, true).map(row => row.id), ['parent', 'active', 'active-child'])
  assert.deepEqual(rows, before)
  assert.strictEqual(filterCompletedTasks(rows, false), rows)
})

test('completed bars are excluded from collapsed groups and unfinished orphans remain visible', () => {
  const visible = filterCompletedTasks(rows, true)
  const collapsed = collapsedRows(visible, new Set(['parent', 'done-parent']))
  assert.deepEqual(collapsed.map(row => row.task.id), ['parent', 'active-child'])
  assert.deepEqual(collapsed[0].leaves.map(row => row.id), ['active'])
  assert.equal(collapsed[1].task.depth, 0)
})
