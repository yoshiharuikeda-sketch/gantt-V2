import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readBarPreferences, type BarPreferences } from '../src/lib/utils/barAppearance.ts'
import { readCollapsedPhaseIds, toggleCollapsedPhase, withLegacyCollapsedPhases } from '../src/lib/utils/collapsedPreferences.ts'
import { SharedAppearanceClient } from '../src/lib/utils/sharedAppearanceClient.ts'

const initial = () => readBarPreferences({ defaults: { color: '#123456', style: 'line' }, tasks: { child: { labelColor: '#abcdef' } } })

test('folded row IDs survive API parsing and JSON round trips', () => {
  const preferences = toggleCollapsedPhase(initial(), 'parent')
  const restored = readBarPreferences(JSON.parse(JSON.stringify(preferences)))
  assert.deepEqual(restored.collapsedPhaseIds, ['parent'])
  assert.equal(restored.defaults.color, '#123456')
  assert.equal(restored.tasks.child.labelColor, '#abcdef')
  assert.deepEqual(toggleCollapsedPhase(restored, 'parent').collapsedPhaseIds, [])
})

test('invalid row IDs are discarded and duplicates and excessive arrays are bounded', () => {
  assert.deepEqual(readCollapsedPhaseIds(['parent', 4, '', null, 'parent', 'x'.repeat(101)]), ['parent'])
  assert.deepEqual(readCollapsedPhaseIds({}), [])
  assert.equal(readCollapsedPhaseIds(Array.from({ length: 6000 }, (_, i) => String(i))).length, 5000)
  assert.deepEqual(readBarPreferences({ collapsedPhaseIds: 'invalid' }).collapsedPhaseIds, [])
})

test('legacy folds import independently of existing DB bar settings', () => {
  const current = initial()
  assert.equal(current.collapsedPhaseIds, undefined)
  const migrated = withLegacyCollapsedPhases(current, ['parent', 'nested'])
  assert.deepEqual(migrated.collapsedPhaseIds, ['parent', 'nested'])
  assert.equal(migrated.defaults.color, '#123456')
  assert.equal(current.collapsedPhaseIds, undefined)
})

test('existing shared folds, including an explicitly expanded chart, take precedence over local settings', () => {
  for (const ids of [[], ['shared-parent']]) {
    const current = { ...initial(), collapsedPhaseIds: ids }
    assert.equal(withLegacyCollapsedPhases(current, ['local-parent']), current)
  }
  const current = initial()
  assert.equal(withLegacyCollapsedPhases(current, 'corrupt'), current)
})

test('another account and a fresh client load shared folds while projects remain separate', async () => {
  const database = new Map<string, { preferences: BarPreferences; version: number }>()
  const request: typeof fetch = async (input, init) => {
    const key = String(input)
    if (!init?.body) return Response.json({ data: database.get(key) ?? null })
    const body = JSON.parse(String(init.body))
    if ((database.get(key)?.version ?? 0) !== body.version) return Response.json({ error: 'conflict' }, { status: 409 })
    const data = { preferences: readBarPreferences(body.preferences), version: body.version + 1 }
    database.set(key, data)
    return Response.json({ data })
  }
  const client = () => {
    const displayed = new Map<string, BarPreferences>()
    const persistence = new SharedAppearanceClient(readBarPreferences, (key, value) => displayed.set(key, value), () => {}, request)
    return { persistence, displayed }
  }
  const alice = client()
  await alice.persistence.load('one')
  await alice.persistence.save('one', toggleCollapsedPhase(initial(), 'parent'))
  const bob = client()
  await bob.persistence.load('one')
  assert.deepEqual(bob.displayed.get('one')?.collapsedPhaseIds, ['parent'])
  await bob.persistence.load('two')
  assert.equal(bob.displayed.get('two')?.collapsedPhaseIds, undefined)
  await bob.persistence.save('one', toggleCollapsedPhase(bob.displayed.get('one')!, 'parent'))
  const freshBrowser = client()
  await freshBrowser.persistence.load('one')
  assert.deepEqual(freshBrowser.displayed.get('one')?.collapsedPhaseIds, [])
})
