import test from 'node:test'
import assert from 'node:assert/strict'
import { ancestorIds, viewScopeState } from '../src/lib/utils/vendorViewMatrix.ts'

const tasks = new Map([
  ['root', { parent_task_id: null, assignee_id: null }],
  ['child', { parent_task_id: 'root', assignee_id: null }],
  ['assigned', { parent_task_id: 'child', assignee_id: 'vendor' }],
  ['leaf', { parent_task_id: 'assigned', assignee_id: null }],
])
test('assigned scope stays fixed even inside an additional viewing root', () => {
  assert.equal(viewScopeState('assigned', 'vendor', ['root'], tasks), 'assigned')
  assert.equal(viewScopeState('leaf', 'vendor', [], tasks), 'assigned')
  assert.equal(viewScopeState('leaf', 'other', [], tasks), 'none')
})
test('direct and inherited grants remain distinguishable when parent grants are removed', () => {
  assert.equal(viewScopeState('child', 'vendor', ['root'], tasks), 'inherited')
  assert.equal(viewScopeState('child', 'vendor', ['root', 'child'], tasks), 'explicit')
  assert.equal(viewScopeState('child', 'vendor', ['child'], tasks), 'explicit')
  assert.equal(viewScopeState('child', 'vendor', [], tasks), 'none')
})
test('ancestor traversal terminates for malformed hierarchy', () => {
  const cyclic = new Map([['a', { parent_task_id: 'b' }], ['b', { parent_task_id: 'a' }]])
  assert.deepEqual(ancestorIds('a', cyclic), ['a', 'b'])
  assert.deepEqual(ancestorIds('missing', cyclic), ['missing'])
})
