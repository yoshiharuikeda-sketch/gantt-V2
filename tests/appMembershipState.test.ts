import assert from 'node:assert/strict'
import test from 'node:test'
import { appMembershipState } from '../src/lib/app-members/state.ts'

type Db = Parameters<typeof appMembershipState>[0]
function client(active: boolean | null, rpcCode?: string, tableCode?: string) {
  let probes = 0
  const db = {
    rpc: async () => ({ data: active, error: rpcCode ? { code: rpcCode } : null }),
    from: () => ({ select: () => ({ limit: async () => { probes++; return { error: tableCode ? { code: tableCode } : null } } }) }),
  } as unknown as Db
  return { db, probes: () => probes }
}
test('pre-migration database preserves legacy login only when both objects are absent', async () => {
  const mock = client(null, 'PGRST202', 'PGRST205')
  const result = await appMembershipState(mock.db)
  assert.equal(result.active, true)
  assert.equal(result.legacy, true)
  assert.equal(mock.probes(), 1)
})
test('suspended and unregistered accounts remain denied after migration', async () => {
  const mock = client(false)
  assert.equal((await appMembershipState(mock.db)).active, false)
  assert.equal(mock.probes(), 0)
})
test('a missing RPC on a migrated database cannot restore legacy access', async () => {
  const mock = client(null, 'PGRST202')
  const result = await appMembershipState(mock.db)
  assert.equal(result.active, false)
  assert.equal(result.legacy, false)
  assert.ok(result.error)
})
test('network and permission failures never enable legacy access', async () => {
  for (const code of ['42501', 'PGRST301', '']) {
    const mock = client(null, code || 'FETCH_ERROR')
    assert.equal((await appMembershipState(mock.db)).active, false)
    assert.equal(mock.probes(), 0)
  }
  const mock = client(null, 'PGRST202', '42501')
  assert.equal((await appMembershipState(mock.db)).active, false)
})
test('active app members continue to use the migrated authorization', async () => {
  const mock = client(true)
  assert.deepEqual(await appMembershipState(mock.db), { active: true, legacy: false, error: null })
})
