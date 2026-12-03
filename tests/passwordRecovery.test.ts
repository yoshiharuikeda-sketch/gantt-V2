import assert from 'node:assert/strict'
import test from 'node:test'
import { watchPasswordRecovery } from '../src/lib/supabase/passwordRecovery.ts'

type Auth = Parameters<typeof watchPasswordRecovery>[0]
function fixture() {
  let listener: (event: string, session: object | null) => void = () => {}
  let resolve: (value: { data: { session: object | null }, error: object | null }) => void = () => {}
  let reject: (error: Error) => void = () => {}
  let unsubscribed = false
  const pending = new Promise<{ data: { session: object | null }, error: object | null }>((yes, no) => { resolve = yes; reject = no })
  const auth = {
    getSession: () => pending,
    onAuthStateChange: (callback: typeof listener) => {
      listener = callback
      return { data: { subscription: { unsubscribe: () => { unsubscribed = true } } } }
    },
  } as unknown as Auth
  const states: string[] = []
  const stop = watchPasswordRecovery(auth, () => states.push('ready'), () => states.push('error'))
  return { resolve, reject, emit: (session: object | null) => listener('PASSWORD_RECOVERY', session), states, stop, unsubscribed: () => unsubscribed }
}
const flush = () => new Promise(resolve => setImmediate(resolve))

test('session established before subscription still enables password reset', async () => {
  const f = fixture()
  f.resolve({ data: { session: {} }, error: null })
  await flush()
  assert.deepEqual(f.states, ['ready'])
  f.stop()
})

test('missing session, auth error and rejected lookup do not enable reset', async () => {
  for (const mode of ['missing', 'error', 'reject']) {
    const f = fixture()
    if (mode === 'reject') f.reject(new Error('offline'))
    else f.resolve({ data: { session: mode === 'error' ? {} : null }, error: mode === 'error' ? {} : null })
    await flush()
    assert.deepEqual(f.states, ['error'])
    f.stop()
  }
})

test('recovery event is not overridden by a stale empty lookup', async () => {
  const f = fixture()
  f.emit(null)
  assert.deepEqual(f.states, [])
  f.emit({})
  f.resolve({ data: { session: null }, error: null })
  await flush()
  assert.deepEqual(f.states, ['ready'])
  f.stop()
})

test('unmount unsubscribes and ignores a pending lookup', async () => {
  const f = fixture()
  f.stop()
  f.resolve({ data: { session: {} }, error: null })
  await flush()
  assert.deepEqual(f.states, [])
  assert.equal(f.unsubscribed(), true)
})
