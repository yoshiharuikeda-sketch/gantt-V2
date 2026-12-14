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

test('assigned-only shows personal scope and ancestors without pulling in siblings or other assignees', async () => {
  const { filterAssignedTasks } = await import('../src/lib/utils/taskVisibility.ts')
  const rows = [
    { id: 'parent', parent_task_id: null, assignee_id: null },
    { id: 'own', parent_task_id: 'parent', assignee_id: 'me' },
    { id: 'child', parent_task_id: 'own', assignee_id: null },
    { id: 'other', parent_task_id: 'own', assignee_id: 'other' },
    { id: 'other-child', parent_task_id: 'other', assignee_id: null },
    { id: 'sibling', parent_task_id: 'parent', assignee_id: null },
  ]
  assert.deepEqual(filterAssignedTasks(rows, true, 'editor', 'me', null).map(row => row.id), ['parent', 'own', 'child'])
  assert.equal(filterAssignedTasks(rows, false, 'editor', 'me', null), rows)
  assert.deepEqual(filterAssignedTasks(rows, true, 'editor', null, null), [])
})

test('vendor responsibility uses server scope even with a completed request and a hidden assigned ancestor', async () => {
  const { filterAssignedTasks } = await import('../src/lib/utils/taskVisibility.ts')
  const rows = [
    { id: 'own', parent_task_id: 'hidden', access: { user_id: 'me', scope: true, edit: false, create: false } },
    { id: 'extra', parent_task_id: null, access: { user_id: 'me', scope: false, edit: false, create: false } },
    { id: 'wrong-user', parent_task_id: null, access: { user_id: 'other', scope: true, edit: true, create: true } },
  ]
  assert.deepEqual(filterAssignedTasks(rows, true, 'vendor', 'me', null).map(row => row.id), ['own'])
})

test('company scope preserves hierarchy and cannot inherit across another company or project', async () => {
  const { filterAssignedTasks, retainTaskAncestors } = await import('../src/lib/utils/taskVisibility.ts')
  const rows = [
    { id: 'root', parent_task_id: null, project_id: 'p', assigned_company_id: 'a' },
    { id: 'child', parent_task_id: 'root', project_id: 'p', assigned_company_id: null },
    { id: 'other', parent_task_id: 'root', project_id: 'p', assigned_company_id: 'b' },
    { id: 'foreign', parent_task_id: 'root', project_id: 'q', assigned_company_id: null },
  ]
  assert.deepEqual(filterAssignedTasks(rows, true, 'vendor', 'me', 'a').map(row => row.id), ['root', 'child'])
  const cycle = [{ id: 'a', parent_task_id: 'b' }, { id: 'b', parent_task_id: 'a' }]
  assert.deepEqual(retainTaskAncestors(cycle, row => row.id === 'a'), cycle)
})
