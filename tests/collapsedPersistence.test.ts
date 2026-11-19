import { test } from 'node:test'
import assert from 'node:assert/strict'
import { useUiStore } from '../src/store/uiStore.ts'

test('folded tasks survive reloads and remain isolated by user and project', () => {
  const values = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  } })
  const store = useUiStore.getState()
  store.loadCollapsedPhases('alice', 'one')
  store.togglePhaseCollapse('parent')
  store.loadCollapsedPhases('alice', 'two')
  assert.equal(useUiStore.getState().collapsedPhaseIds.size, 0)
  store.loadCollapsedPhases('bob', 'one')
  assert.equal(useUiStore.getState().collapsedPhaseIds.size, 0)
  store.loadCollapsedPhases('alice', 'one')
  assert.deepEqual([...useUiStore.getState().collapsedPhaseIds], ['parent'])
  store.togglePhaseCollapse('parent')
  store.loadCollapsedPhases('alice', 'one')
  assert.equal(useUiStore.getState().collapsedPhaseIds.size, 0)
  values.set('gantt-collapsed:alice:one', '{invalid')
  assert.doesNotThrow(() => store.loadCollapsedPhases('alice', 'one'))
})
