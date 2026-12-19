import test from 'node:test'
import assert from 'node:assert/strict'
import { SharedAppearanceClient } from '../src/lib/utils/sharedAppearanceClient.ts'

function fixture(request: typeof fetch) {
  let displayed = ''
  let error: string | null = null
  let saving = false
  const client = new SharedAppearanceClient(value => typeof value === 'string' ? value : 'default',
    (_key, value) => { displayed = value },
    (_key, nextError, _loading, nextSaving) => { error = nextError; saving = nextSaving }, request)
  return { client, view: () => ({ displayed, error, saving }) }
}
const json = (value: unknown, status = 200) => Response.json(value, { status })
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(done => { resolve = done })
  return { promise, resolve }
}

test('loads shared DB settings without account or browser storage keys', async () => {
  const calls: string[] = []
  const { client, view } = fixture(async input => {
    calls.push(String(input))
    return json({ data: { preferences: 'shared', version: 3 } })
  })
  assert.equal(await client.load('project-1'), true)
  assert.equal(view().displayed, 'shared')
  assert.deepEqual(calls, ['/api/projects/project-1/appearance'])
})

test('serializes rapid edits using the last confirmed DB version', async () => {
  const first = deferred<Response>()
  const writes: { preferences: string; version: number }[] = []
  const { client, view } = fixture(async (_input, init) => {
    if (!init?.body) return json({ data: { preferences: 'initial', version: 4 } })
    const body = JSON.parse(String(init.body))
    writes.push(body)
    return writes.length === 1 ? first.promise : json({ data: { preferences: body.preferences, version: body.version + 1 } })
  })
  await client.load('p')
  const a = client.save('p', 'a')
  const b = client.save('p', 'b')
  await Promise.resolve()
  assert.equal(writes.length, 1)
  assert.deepEqual(view(), { displayed: 'b', error: null, saving: true })
  first.resolve(json({ data: { preferences: 'a', version: 5 } }))
  assert.deepEqual(await Promise.all([a, b]), [true, true])
  assert.deepEqual(writes, [{ preferences: 'a', version: 4 }, { preferences: 'b', version: 5 }])
  assert.deepEqual(view(), { displayed: 'b', error: null, saving: false })
})

test('conflict rolls back optimistic edits and cancels queued writes', async () => {
  let writes = 0
  const { client, view } = fixture(async (_input, init) => {
    if (!init?.body) return json({ data: { preferences: 'confirmed', version: 1 } })
    writes++
    return json({ error: 'conflict' }, 409)
  })
  await client.load('p')
  assert.deepEqual(await Promise.all([client.save('p', 'a'), client.save('p', 'b')]), [false, false])
  assert.equal(writes, 1)
  assert.equal(view().displayed, 'confirmed')
  assert.ok(view().error)
  assert.equal(view().saving, false)
})

test('a stale read cannot overwrite a later save', async () => {
  const read = deferred<Response>()
  let reads = 0
  const { client, view } = fixture(async (_input, init) => {
    if (init?.body) return json({ data: { preferences: 'new', version: 2 } })
    return ++reads === 1 ? json({ data: { preferences: 'old', version: 1 } }) : read.promise
  })
  await client.load('p')
  const refresh = client.load('p')
  await client.save('p', 'new')
  read.resolve(json({ data: { preferences: 'old', version: 1 } }))
  assert.equal(await refresh, false)
  assert.equal(view().displayed, 'new')
})

test('failed initial load blocks saves; empty DB starts at version zero', async () => {
  let fail = true
  let writtenVersion = -1
  const { client, view } = fixture(async (_input, init) => {
    if (init?.body) {
      writtenVersion = JSON.parse(String(init.body)).version
      return json({ data: { preferences: 'migrated', version: 1 } })
    }
    return fail ? json({ error: 'DB unavailable' }, 500) : json({ data: null })
  })
  assert.equal(await client.load('p'), false)
  assert.equal(await client.save('p', 'x'), false)
  assert.equal(view().error, 'DB unavailable')
  fail = false
  await client.load('p')
  assert.equal(client.isEmpty('p'), true)
  await client.save('p', 'migrated')
  assert.equal(writtenVersion, 0)
  assert.equal(client.isEmpty('p'), false)
})

test('projects keep independent versions and values', async () => {
  const { client, view } = fixture(async (input, init) => {
    const name = String(input).includes('/a/') ? 'a' : 'b'
    if (!init?.body) return json({ data: { preferences: name, version: name === 'a' ? 2 : 8 } })
    const body = JSON.parse(String(init.body))
    assert.equal(body.version, name === 'a' ? 2 : 8)
    return json({ data: { preferences: body.preferences, version: body.version + 1 } })
  })
  await client.load('a')
  await client.load('b')
  assert.equal(await client.save('a', 'a2'), true)
  assert.equal(await client.save('b', 'b2'), true)
  assert.equal(view().displayed, 'b2')
})

test('default transport preserves the global fetch receiver for reads and writes', async () => {
  const originalFetch = globalThis.fetch
  const methods: string[] = []
  globalThis.fetch = function (this: unknown, _input, init) {
    if (this !== globalThis) throw new TypeError('Illegal invocation')
    methods.push(init?.method ?? 'GET')
    return Promise.resolve(json({ data: { preferences: 'shared', version: init?.method === 'PUT' ? 2 : 1 } }))
  }
  try {
    const client = new SharedAppearanceClient(value => value, () => {}, () => {})
    assert.equal(await client.load('p'), true)
    assert.equal(await client.save('p', 'shared'), true)
    assert.deepEqual(methods, ['GET', 'PUT'])
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('retained unsaved appearance survives automatic reload and can retry the latest undo intent', async () => {
  let value = 'original', version = 1, fail = false, displayed = '', error: string | null = null
  const client = new SharedAppearanceClient(v => String(v), (_key, v) => { displayed = v },
    (_key, next) => { error = next }, async (_input, init) => {
      if (!init?.method) return json({ data: { preferences: value, version } })
      if (fail) return json({ error: 'offline' }, 503)
      value = JSON.parse(String(init.body)).preferences; version++
      return json({ data: { preferences: value, version } })
    }, true)
  await client.load('p'); fail = true
  assert.equal(await client.save('p', 'changed'), false)
  assert.equal(displayed, 'changed'); assert.equal(await client.load('p'), false)
  assert.equal(displayed, 'changed'); assert.equal(error, 'offline')
  assert.equal(await client.save('p', 'original'), false)
  fail = false; assert.equal(await client.retry('p'), true)
  assert.equal(displayed, 'original'); assert.equal(value, 'original'); assert.equal(error, null)
})

test('appearance retry rejects unrelated remote changes without replacing unsaved local settings', async () => {
  let remote = 'original', displayed = '', error: string | null = null
  const client = new SharedAppearanceClient(v => String(v), (_key, v) => { displayed = v },
    (_key, next) => { error = next }, async (_input, init) => init?.method
      ? json({ error: 'offline' }, 503) : json({ data: { preferences: remote, version: 1 } }), true)
  await client.load('p'); await client.save('p', 'local'); remote = 'someone else'
  assert.equal(await client.retry('p'), false); assert.match(error ?? '', /競合/)
  assert.equal(displayed, 'local')
})

test('appearance retry exposes 401 authExpired and discard clears stuck conflict errors', async () => {
  let remote = 'original', version = 1, unauthorized = false
  let displayed = '', error: string | null = null, authExpired = false
  const savingLog: boolean[] = []
  const client = new SharedAppearanceClient(
    v => String(v),
    (_key, v) => { displayed = v },
    (_key, next, _loading, saving, expired) => {
      error = next
      savingLog.push(saving)
      authExpired = Boolean(expired)
    },
    async (_input, init) => {
      if (unauthorized) return json({ error: 'Unauthorized' }, 401)
      if (!init?.method) return json({ data: { preferences: remote, version } })
      remote = JSON.parse(String(init.body)).preferences
      version++
      return json({ data: { preferences: remote, version } })
    },
    true,
  )
  await client.load('p')
  unauthorized = true
  assert.equal(await client.save('p', 'local'), false)
  assert.equal(authExpired, true)
  assert.match(error ?? '', /有効期限/)

  unauthorized = false
  remote = 'someone else'
  assert.equal(await client.retry('p'), false)
  assert.equal(savingLog.includes(true), true)
  assert.equal(authExpired, false)
  assert.match(error ?? '', /競合/)

  assert.equal(await client.discard('p'), true)
  assert.equal(error, null)
  assert.equal(displayed, 'someone else')
})
