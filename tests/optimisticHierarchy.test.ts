import { test } from 'node:test'
import assert from 'node:assert/strict'
import { changeHierarchyOptimistically } from '../src/lib/utils/optimisticHierarchy.ts'
import { pasteTasksOptimistically } from '../src/lib/utils/optimisticTaskPaste.ts'
import type { Task } from '../src/types/database.ts'

async function fixture() {
  return pasteTasksOptimistically([{ project_id: 'project', name: 'A' }, { project_id: 'project', name: 'B', display_order: 1 }], {
    apply: () => {}, save: async rows => rows, rollback: () => {},
  }, (() => { let n = 0; return () => `task-${n++}` })())
}

test('hierarchy is visible before saving finishes', async () => {
  const before = await fixture()
  let current = before
  let release!: (tasks: Task[]) => void
  const pending = new Promise<Task[]>(resolve => { release = resolve })
  const work = changeHierarchyOptimistically(before, [{ id: before[1].id, parent_task_id: before[0].id, display_order: 1 }], {
    apply: rows => { current = rows }, current: () => current,
    save: () => {
      assert.equal(current[1].parent_task_id, before[0].id)
      return pending
    },
  })
  assert.equal(current[1].parent_task_id, before[0].id)
  release(current)
  await work
})

test('failed hierarchy restores positions while preserving edits and additions during saving', async () => {
  const before = await fixture()
  let current = before
  await assert.rejects(changeHierarchyOptimistically(before, [{ id: before[1].id, parent_task_id: before[0].id, display_order: 1 }], {
    apply: rows => { current = rows }, current: () => current,
    save: async () => {
      current = [...current.map(row => ({ ...row, name: 'edited' })), { ...before[0], id: 'new' }]
      throw new Error('Denied')
    },
  }), /Denied/)
  assert.equal(current[1].parent_task_id, null)
  assert.equal(current[1].name, 'edited')
  assert.equal(current.length, 3)
})
