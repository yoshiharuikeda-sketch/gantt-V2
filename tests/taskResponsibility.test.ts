import { test } from 'node:test'
import assert from 'node:assert/strict'
import { inAssignedScope, canEditAssignedTask } from '../src/lib/utils/taskResponsibility.ts'

const root = { id: 'phase', parent_task_id: null, assignee_id: 'vendor' }
const child = { id: 'child', parent_task_id: 'phase', assignee_id: null }
const nested = { id: 'nested', parent_task_id: 'child', assignee_id: null }
const outside = { id: 'outside', parent_task_id: null, assignee_id: null }
const tasks = [root, child, nested, outside]

test('assigned vendors and viewers can edit descendants, but not the phase or outsiders', () => {
  for (const role of ['vendor', 'viewer', 'limited_viewer']) {
    assert.equal(canEditAssignedTask(role, 'vendor', child, tasks), true)
    assert.equal(canEditAssignedTask(role, 'vendor', nested, tasks), true)
    assert.equal(canEditAssignedTask(role, 'vendor', root, tasks), false)
    assert.equal(canEditAssignedTask(role, 'vendor', outside, tasks), false)
    assert.equal(canEditAssignedTask(role, 'other', child, tasks), false)
  }
})
test('last child deletion keeps the assigned root in scope for creating children', () => {
  assert.equal(inAssignedScope(root.id, 'vendor', [root]), true)
  assert.equal(inAssignedScope(root.id, 'vendor', [{ ...root, assignee_id: null }]), false)
})
test('assignment changes revoke the previous user and nested assigned phases stay protected', () => {
  assert.equal(canEditAssignedTask('vendor', 'vendor', child, [{ ...root, assignee_id: 'other' }, child]), false)
  assert.equal(canEditAssignedTask('vendor', 'vendor', { ...child, assignee_id: 'other' }, tasks), false)
  assert.equal(canEditAssignedTask('owner', 'admin', root, tasks), true)
})
test('missing ancestors and cycles fail closed', () => {
  assert.equal(inAssignedScope(child.id, 'vendor', [child]), false)
  assert.equal(inAssignedScope('a', 'vendor', [
    { id: 'a', parent_task_id: 'b', assignee_id: null },
    { id: 'b', parent_task_id: 'a', assignee_id: null },
  ]), false)
})

 test('an assigned leaf allows child creation but not editing itself or siblings', () => {
  const assigned = { ...child, assignee_id: 'vendor' }
  const sibling = { ...outside, parent_task_id: root.id }
  const scoped = [{ ...root, assignee_id: null }, assigned, nested, sibling]
  assert.equal(inAssignedScope(assigned.id, 'vendor', scoped), true)
  assert.equal(canEditAssignedTask('vendor', 'vendor', assigned, scoped), false)
  assert.equal(canEditAssignedTask('vendor', 'vendor', nested, scoped), true)
  assert.equal(canEditAssignedTask('vendor', 'vendor', sibling, scoped), false)
  assert.equal(canEditAssignedTask('vendor', 'vendor', scoped[0], scoped), false)
})

test('server access keeps edit permission with a hidden assigned ancestor without granting access to other users', () => {
  const visibleChild = { ...child, access: { user_id: 'vendor', edit: true, create: true } }
  assert.equal(canEditAssignedTask('vendor', 'vendor', visibleChild, [visibleChild]), true)
  assert.equal(inAssignedScope(child.id, 'vendor', [visibleChild]), true)
  assert.equal(canEditAssignedTask('vendor', 'other', visibleChild, [visibleChild]), false)
  const readOnly = { ...outside, access: { user_id: 'vendor', edit: false, create: false } }
  assert.equal(canEditAssignedTask('vendor', 'vendor', readOnly, [readOnly]), false)
  assert.equal(inAssignedScope(outside.id, 'vendor', [readOnly]), false)
})

test('additional read-only roots and descendants never grant edit or child creation', () => {
  const readOnlyRoot = { ...outside, access: { user_id: 'vendor', edit: false, create: false } }
  const readOnlyChild = { id: 'extra-child', parent_task_id: outside.id, assignee_id: null }
  const visible = [...tasks.filter(t => t.id !== outside.id), readOnlyRoot, readOnlyChild]
  for (const task of [readOnlyRoot, readOnlyChild]) {
    assert.equal(canEditAssignedTask('vendor', 'vendor', task, visible), false)
    assert.equal(inAssignedScope(task.id, 'vendor', visible), false)
  }
  assert.equal(canEditAssignedTask('vendor', 'vendor', child, visible), true)
})
