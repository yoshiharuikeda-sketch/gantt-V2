import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createTasks } from '../src/lib/repositories/taskRepository.ts'

test('bulk creation uses one insert and propagates a database rejection', async () => {
  const rows: Parameters<typeof createTasks>[1] = ['A', 'B'].map((name, index) => ({
    project_id: 'one', name, phase_id: null, parent_task_id: null,
    description: null, assignee_id: null, vendor_id: null,
    start_date: null, end_date: null, progress: 0, status: 'not_started',
    display_order: index, dependencies: [], updated_by: null,
  }))
  let calls = 0
  let reject = false
  const client = {
    from: (table: string) => {
      assert.equal(table, 'tasks')
      return { insert: (values: unknown, options: unknown) => {
        calls++
        assert.deepEqual(values, rows)
        assert.deepEqual(options, { defaultToNull: false })
        return { select: async () => ({ data: reject ? null : rows, error: reject ? { message: 'RLS denied' } : null }) }
      } }
    },
    auth: { getUser: async () => ({ data: { user: null } }) },
  } as unknown as Parameters<typeof createTasks>[0]
  assert.deepEqual(await createTasks(client, rows), rows)
  assert.equal(calls, 1)
  const omitted = JSON.parse(JSON.stringify(rows, (key, value: unknown) => key === 'dependencies' ? undefined : value)) as Parameters<typeof createTasks>[1]
  assert.deepEqual(await createTasks(client, omitted), rows)
  const nullDependencies = JSON.parse(JSON.stringify(rows).replaceAll('"dependencies":[]', '"dependencies":null')) as Parameters<typeof createTasks>[1]
  assert.deepEqual(await createTasks(client, nullDependencies), rows)
  reject = true
  await assert.rejects(createTasks(client, rows), /RLS denied/)
})
