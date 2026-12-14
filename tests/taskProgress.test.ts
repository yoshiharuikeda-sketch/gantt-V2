import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createClient } from '@supabase/supabase-js'
import type { Database } from '../src/types/database.ts'
import { updateTask } from '../src/lib/repositories/taskRepository.ts'

function fixture(hasChildren: boolean, queryFails = false) {
  const writes: unknown[] = []
  const client = createClient<Database>('https://db.example.invalid', 'test-anon', {
    global: { fetch: async (input, options) => {
      const url = new URL(String(input))
      if (options?.method === 'PATCH') {
        const update: unknown = JSON.parse(String(options.body))
        writes.push(update)
        return new Response(JSON.stringify({ id: 'parent', project_id: 'project', ...update as object }), { headers: { 'Content-Type': 'application/json' } })
      }
      if (url.searchParams.get('id') === 'eq.parent') return Response.json({ id: 'parent', project_id: 'project', start_date: null, end_date: null, progress: 0, delay_days: null })
      assert.equal(url.searchParams.get('parent_task_id'), 'eq.parent')
      return new Response(JSON.stringify(queryFails ? { message: 'DB unavailable' } : hasChildren ? [{ id: 'child' }] : []), {
        status: queryFails ? 500 : 200, headers: { 'Content-Type': 'application/json' },
      })
    } },
  })
  return { client, writes }
}

test('phase progress updates are rejected before any write, including zero', async () => {
  for (const progress of [0, 50, 100]) {
    const { client, writes } = fixture(true)
    await assert.rejects(updateTask(client, 'parent', { progress }, 3), /フェーズタスク/)
    assert.equal(writes.length, 0)
  }
})

test('leaf progress and unrelated phase fields remain editable', async () => {
  const leaf = fixture(false)
  await updateTask(leaf.client, 'parent', { progress: 40 }, 3)
  assert.deepEqual(leaf.writes, [{ progress: 40, version: 4, progress_reported_at: (leaf.writes[0] as { progress_reported_at: string }).progress_reported_at }])
  assert.ok(Number.isFinite(Date.parse((leaf.writes[0] as { progress_reported_at: string }).progress_reported_at)))
  const phase = fixture(true)
  await updateTask(phase.client, 'parent', { name: '変更した名前' }, 3)
  assert.deepEqual(phase.writes, [{ name: '変更した名前', version: 4 }])
})

test('a failed phase check does not allow progress writes', async () => {
  const { client, writes } = fixture(false, true)
  await assert.rejects(updateTask(client, 'parent', { progress: 40 }, 3), /DB unavailable/)
  assert.equal(writes.length, 0)
})

test('delay updates preserve signed whole days and reject invalid values before writing', async () => {
  for (const delay_days of [-3, 0, 2, null]) {
    const { client, writes } = fixture(false)
    await updateTask(client, 'parent', { delay_days }, 3)
    assert.deepEqual(writes, [{ delay_days, version: 4, progress_reported_at: delay_days === null ? null : (writes[0] as { progress_reported_at: string }).progress_reported_at }])
    const phase = fixture(true)
    await assert.rejects(updateTask(phase.client, 'parent', { delay_days }, 3), /フェーズタスク/)
    assert.equal(phase.writes.length, 0)
  }
  for (const delay_days of [1.5, Infinity, 2147483648]) {
    const { client, writes } = fixture(false)
    await assert.rejects(updateTask(client, 'parent', { delay_days }, 3), /整数/)
    assert.equal(writes.length, 0)
  }
})
