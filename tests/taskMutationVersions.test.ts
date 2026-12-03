import { test } from 'node:test'
import assert from 'node:assert/strict'
import { getTaskMutationVersions } from '../src/lib/repositories/taskRepository.ts'

type Row = { id: string; parent_task_id: string | null; version: number }
function client(rows: Row[]) {
  const queried: string[][] = []
  const db = { from: (table: string) => {
    assert.equal(table, 'tasks')
    return { select: (columns: string) => {
      assert.equal(columns, 'id,parent_task_id,version')
      return { in: async (field: string, ids: string[]) => {
        assert.equal(field, 'id')
        queried.push(ids)
        return { data: rows.filter(row => ids.includes(row.id)), error: null }
      } }
    } }
  } } as unknown as Parameters<typeof getTaskMutationVersions>[0]
  return { db, queried }
}

test('versions include the edited child and every visible ancestor, without unrelated tasks', async () => {
  const { db, queried } = client([
    { id: 'child', parent_task_id: 'parent', version: 2 },
    { id: 'parent', parent_task_id: 'root', version: 5 },
    { id: 'root', parent_task_id: null, version: 9 },
    { id: 'unrelated', parent_task_id: null, version: 1 },
  ])
  assert.deepEqual(await getTaskMutationVersions(db, [{ id: 'child', parent_task_id: 'parent' }]), [
    { id: 'child', version: 2 }, { id: 'parent', version: 5 }, { id: 'root', version: 9 },
  ])
  assert.deepEqual(queried, [['child', 'parent'], ['root']])
})

test('deletion returns the surviving parent version; invisible ancestors remain excluded', async () => {
  const { db } = client([{ id: 'parent', parent_task_id: 'hidden-root', version: 6 }])
  assert.deepEqual(await getTaskMutationVersions(db, [{ id: 'deleted', parent_task_id: 'parent' }]), [{ id: 'parent', version: 6 }])
})

test('cycles and repeated seeds do not cause repeated database requests', async () => {
  const { db, queried } = client([{ id: 'a', parent_task_id: 'b', version: 2 }, { id: 'b', parent_task_id: 'a', version: 3 }])
  assert.equal((await getTaskMutationVersions(db, [{ id: 'a', parent_task_id: 'b' }, { id: 'b', parent_task_id: 'a' }])).length, 2)
  assert.equal(queried.length, 1)
})
