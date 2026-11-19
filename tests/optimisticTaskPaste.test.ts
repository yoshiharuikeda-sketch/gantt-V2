import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Task } from '../src/types/database.ts'
import { pasteTasksOptimistically } from '../src/lib/utils/optimisticTaskPaste.ts'

for (const count of [1, 3]) {
  test(`${count} pasted rows appear before the server responds and retain their IDs`, async () => {
    let visible: Task[] = []
    let release!: (tasks: Task[]) => void
    const pending = new Promise<Task[]>(resolve => { release = resolve })
    let nextId = 0
    const work = pasteTasksOptimistically(Array.from({ length: count }, (_, i) => ({ project_id: 'project', name: `Task ${i}`, display_order: i })), {
      apply: rows => { visible = rows },
      save: rows => {
        assert.equal(visible.length, count)
        assert.deepEqual(visible, rows)
        return pending
      },
      rollback: () => assert.fail('Unexpected rollback'),
    }, () => `id-${nextId++}`)
    assert.equal(visible.length, count)
    const ids = visible.map(row => row.id)
    release(visible.map(row => ({ ...row, version: 2 })))
    await work
    assert.deepEqual(visible.map(row => row.id), ids)
    assert.ok(visible.every(row => row.version === 2))
  })
}

test('a rejected paste removes only that paste and reports failure', async () => {
  let visible: Task[] = []
  await assert.rejects(pasteTasksOptimistically([{ project_id: 'project', name: 'A' }], {
    apply: rows => { visible.push(...rows) },
    save: async () => { throw new Error('Denied') },
    rollback: ids => { visible = visible.filter(task => !ids.includes(task.id)) },
  }, () => 'new-id'), /Denied/)
  assert.deepEqual(visible, [])
})
