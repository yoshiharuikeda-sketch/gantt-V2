import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createTaskMutationQueue } from '../src/lib/utils/taskMutationQueue.ts'

test('editing a newly displayed row waits for creation and uses the saved version', async () => {
  let release!: (response: Response) => void
  const created = new Promise<Response>(resolve => { release = resolve })
  const calls: RequestInit[] = []
  const request = createTaskMutationQueue(async (_url, init) => {
    calls.push(init ?? {})
    return calls.length === 1 ? created : Response.json({ data: { id: 'new', version: 3 } })
  })
  const first = request('/api/tasks', { method: 'POST', body: JSON.stringify({ tasks: [{ id: 'new' }] }) })
  const second = request('/api/tasks', { method: 'PATCH', body: JSON.stringify({ id: 'new', version: 1, name: 'edited' }) })
  assert.equal(calls.length, 1)
  release(Response.json({ data: [{ id: 'new', version: 2 }] }))
  await Promise.all([first, second])
  assert.equal(calls.length, 2)
  assert.deepEqual(JSON.parse(String(calls[1].body)), { id: 'new', version: 2, name: 'edited' })
})

test('writes to different rows keep submission order', async () => {
  const calls: string[] = []
  const request = createTaskMutationQueue(async (_url, init) => {
    calls.push(JSON.parse(String(init?.body)).id)
    return Response.json({ data: null })
  })
  await Promise.all(['a', 'b'].map(id => request('/api/tasks', { method: 'PATCH', body: JSON.stringify({ id }) })))
  assert.deepEqual(calls, ['a', 'b'])
})

test('a failed creation prevents dependent writes and releases its queue', async () => {
  let calls = 0
  const request = createTaskMutationQueue(async () => { calls++; return new Response('', { status: 400 }) })
  const first = request('/api/tasks', { method: 'POST', body: JSON.stringify({ id: 'new' }) })
  await assert.rejects(request('/api/tasks?id=new', { method: 'DELETE' }), /直前/)
  await first
  assert.equal(calls, 1)
  await request('/api/tasks?id=new', { method: 'DELETE' })
  assert.equal(calls, 2)
})

function deferredResponse() {
  let release!: (response: Response) => void
  const promise = new Promise<Response>(resolve => { release = resolve })
  return { promise, release }
}

test('hierarchy waits for a child edit and includes trigger-updated ancestor versions', async () => {
  const editing = deferredResponse()
  const calls: { url: string; body: Record<string, unknown> }[] = []
  const request = createTaskMutationQueue(async (url, init) => {
    calls.push({ url: String(url), body: JSON.parse(String(init?.body)) })
    return calls.length === 1 ? editing.promise : Response.json({ data: [] })
  })
  const edit = request('/api/tasks', { method: 'PATCH', body: JSON.stringify({ id: 'child', version: 1, start_date: '2026-11-27' }) })
  const hierarchy = request('/api/tasks/hierarchy', { method: 'POST', body: JSON.stringify({
    projectId: 'project', positions: [], versions: [{ id: 'child', version: 1 }, { id: 'parent', version: 4 }],
  }) })
  assert.equal(calls.length, 1)
  editing.release(Response.json({ data: { id: 'child', version: 2 }, versions: [{ id: 'child', version: 2 }, { id: 'parent', version: 5 }] }))
  await Promise.all([edit, hierarchy])
  assert.equal(calls[1].url, '/api/tasks/hierarchy')
  assert.deepEqual(calls[1].body.versions, [{ id: 'child', version: 2 }, { id: 'parent', version: 5 }])
})

test('confirmed versions survive completion and do not depend on Realtime delivery', async () => {
  const calls: Record<string, unknown>[] = []
  const request = createTaskMutationQueue(async (_url, init) => {
    calls.push(JSON.parse(String(init?.body)))
    return Response.json({ data: { id: 'child', version: 2 }, versions: [{ id: 'parent', version: 8 }] })
  })
  await request('/api/tasks', { method: 'PATCH', body: JSON.stringify({ id: 'child', version: 1 }) })
  await request('/api/tasks', { method: 'PATCH', body: JSON.stringify({ id: 'parent', version: 6 }) })
  assert.equal(calls[1].version, 8)
})

test('editing after hierarchy waits for its saved versions', async () => {
  const saving = deferredResponse()
  const calls: Record<string, unknown>[] = []
  const request = createTaskMutationQueue(async (_url, init) => {
    calls.push(JSON.parse(String(init?.body)))
    return calls.length === 1 ? saving.promise : Response.json({ data: { id: 'child', version: 4 } })
  })
  const hierarchy = request('/api/tasks/hierarchy', { method: 'POST', body: JSON.stringify({ versions: [{ id: 'child', version: 2 }] }) })
  const edit = request('/api/tasks', { method: 'PATCH', body: JSON.stringify({ id: 'child', version: 2, name: 'edited' }) })
  assert.equal(calls.length, 1)
  saving.release(Response.json({ data: [{ id: 'child', version: 3 }] }))
  await Promise.all([hierarchy, edit])
  assert.equal(calls[1].version, 3)
})

test('another editor conflict is returned without reloading versions or retrying', async () => {
  let calls = 0
  const request = createTaskMutationQueue(async (_url, init) => {
    calls++
    const body = JSON.parse(String(init?.body))
    if (calls === 1) return Response.json({ data: { id: 'child', version: 2 } })
    assert.deepEqual(body.versions, [{ id: 'child', version: 2 }, { id: 'other', version: 7 }])
    // Another editor advanced the DB to version 8 after our screen's version 7.
    return Response.json({ error: 'CONFLICT' }, { status: 409 })
  })
  await request('/api/tasks', { method: 'PATCH', body: JSON.stringify({ id: 'child', version: 1 }) })
  const response = await request('/api/tasks/hierarchy', { method: 'POST', body: JSON.stringify({ versions: [{ id: 'child', version: 1 }, { id: 'other', version: 7 }] }) })
  assert.equal(response.status, 409)
  assert.equal(calls, 2)
})

test('newer versions observed in the UI are never replaced by older confirmed versions', async () => {
  const calls: Record<string, unknown>[] = []
  const request = createTaskMutationQueue(async (_url, init) => {
    calls.push(JSON.parse(String(init?.body)))
    return Response.json({ data: { id: 'child', version: 2 } })
  })
  await request('/api/tasks', { method: 'PATCH', body: JSON.stringify({ id: 'child', version: 1 }) })
  await request('/api/tasks', { method: 'PATCH', body: JSON.stringify({ id: 'child', version: 5 }) })
  assert.equal(calls[1].version, 5)
})
