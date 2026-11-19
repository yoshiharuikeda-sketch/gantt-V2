import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Task } from '../src/types/database.ts'
import { clearCellsOptimistically, settleCellClear } from '../src/lib/utils/optimisticCellClear.ts'

const task = (id: string): Task => ({
  id, project_id: 'project', phase_id: null, parent_task_id: null,
  name: id, description: null, assignee_id: null, vendor_id: null,
  start_date: '2026-11-01', end_date: '2026-11-30', progress: 50,
  status: 'in_progress', display_order: 0, dependencies: [], version: 1,
  updated_by: null, created_at: '', updated_at: '',
})

test('all cells clear before the first pending request completes; one failure restores only its row', async () => {
  const before = [task('a'), task('b')]
  let current = before
  let release!: (value: Task) => void
  const pending = new Promise<Task>(resolve => { release = resolve })
  const work = clearCellsOptimistically(before.map(task => ({ task, changes: { start_date: null, progress: 0 } })), {
    apply: tasks => { current = tasks },
    save: patch => {
      assert.ok(current.every(task => task.start_date === null && task.progress === 0))
      if (patch.task.id === 'a') return pending
      return Promise.reject(new Error('Denied'))
    },
    settle: (patch, saved) => { current = current.map(task => task.id === patch.task.id ? settleCellClear(task, patch, saved) : task) },
  })
  assert.deepEqual(current.map(task => task.start_date), [null, null])
  release({ ...before[0], start_date: null, progress: 0, version: 2 })
  assert.equal(await work, 1)
  assert.equal(current[0].start_date, null)
  assert.deepEqual(current[1], before[1])
})

test('late save or rollback preserves edits made while the clear was saving', () => {
  const before = task('a')
  const patch = { task: before, changes: { start_date: null, progress: 0 } }
  const edited = { ...before, name: 'new name', start_date: '2026-12-01', progress: 0 }
  const rolledBack = settleCellClear(edited, patch)
  assert.equal(rolledBack.start_date, '2026-12-01')
  assert.equal(rolledBack.name, 'new name')
  assert.equal(rolledBack.progress, 50)
  const saved = settleCellClear(edited, patch, { ...before, start_date: null, progress: 0, version: 2 })
  assert.equal(saved.start_date, '2026-12-01')
  assert.equal(saved.name, 'new name')
  assert.equal(saved.version, 2)
  assert.deepEqual(settleCellClear({ ...edited, version: 3 }, patch, { ...before, version: 2 }), { ...edited, version: 3 })
})

test('clearing multiple names is immediate and keeps the rows and other cells', async () => {
  const before = [task('a'), task('b')]
  let current = before
  let release!: () => void
  const pending = new Promise<void>(resolve => { release = resolve })
  const work = clearCellsOptimistically(before.map(task => ({ task, changes: { name: '' } })), {
    apply: tasks => { current = tasks },
    save: async ({ task, changes }) => {
      await pending
      return { ...task, ...changes, version: 2 }
    },
    settle: (patch, saved) => { current = current.map(task => task.id === patch.task.id ? settleCellClear(task, patch, saved) : task) },
  })
  assert.deepEqual(current, before.map(task => ({ ...task, name: '' })))
  release()
  assert.equal(await work, 0)
  assert.deepEqual(current, before.map(task => ({ ...task, name: '', version: 2 })))
  const patch = { task: before[0], changes: { name: '' } }
  assert.deepEqual(settleCellClear({ ...before[0], name: '' }, patch), before[0])
  assert.equal(settleCellClear({ ...before[0], name: 'new edit' }, patch).name, 'new edit')
})
