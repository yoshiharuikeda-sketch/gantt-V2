import test from 'node:test'
import assert from 'node:assert/strict'
import type { Task } from '../src/types/database.ts'
import { buildTaskPanelWbs, hasTaskInput } from '../src/lib/utils/taskRowWbs.ts'

const blank = (id: string, display_order: number, patch: Partial<Task> = {}): Task => ({
  id, project_id: 'p', phase_id: 'legacy-scope', parent_task_id: null, display_order,
  name: '', description: null, start_date: null, end_date: null, assignee_id: null, vendor_id: null,
  progress: 0, status: 'not_started', dependencies: [], version: 3, updated_by: 'user',
  created_at: '2026-11-17', updated_at: '2026-11-17', ...patch,
})

test('blank saved rows and whitespace do not consume WBS numbers; metadata is not input', () => {
  const tasks = [blank('a', 0, { name: 'A' }), blank('empty', 1), blank('spaces', 2, { name: '　 ', description: ' ' }), blank('b', 3, { name: 'B' })]
  assert.deepEqual([...buildTaskPanelWbs(tasks)], [['a', '1'], ['b', '2']])
  assert.equal(hasTaskInput(tasks[1]), false)
})

test('each meaningful field retains a number even with an empty name', () => {
  for (const patch of [{ name: 'Name' }, { description: 'note' }, { start_date: '2026-11-17' }, { end_date: '2026-11-18' },
    { assignee_id: 'person' }, { assigned_company_id: 'company' }, { vendor_id: 'vendor' }, { progress: 1 },
    { status: 'blocked' as const }, { dependencies: ['other'] }]) {
    const task = blank('a', 0, patch)
    assert.equal(hasTaskInput(task), true)
    assert.equal(buildTaskPanelWbs([task]).get('a'), '1')
  }
})

test('typing, clearing, and undoing automatically renumber following rows without mutating tasks', () => {
  const tasks = [blank('a', 0, { name: 'A' }), blank('empty', 1), blank('b', 2, { name: 'B' })]
  const before = structuredClone(tasks)
  assert.equal(buildTaskPanelWbs(tasks).get('b'), '2')
  const typed = tasks.map(task => task.id === 'empty' ? { ...task, name: 'New' } : task)
  assert.deepEqual([...buildTaskPanelWbs(typed)], [['a', '1'], ['empty', '2'], ['b', '3']])
  const cleared = typed.map(task => task.id === 'empty' ? { ...task, name: '' } : task)
  assert.deepEqual([...buildTaskPanelWbs(cleared)], [['a', '1'], ['b', '2']])
  assert.equal(buildTaskPanelWbs(typed).get('empty'), '2')
  assert.deepEqual(tasks, before)
})

test('unnamed parents keep hierarchy while blank leaves are skipped among siblings', () => {
  const tasks = [blank('parent', 0), blank('empty-child', 1, { parent_task_id: 'parent' }), blank('child', 2, { parent_task_id: 'parent', name: 'Child' }), blank('empty-root', 3), blank('last', 4, { name: 'Last' })]
  assert.deepEqual([...buildTaskPanelWbs(tasks)], [['parent', '1'], ['child', '1.1'], ['last', '2']])
})
