import { test } from 'node:test'
import assert from 'node:assert/strict'
import { inAssignedScope, canEditAssignedTask, canCreateAssignedTask, vendorTaskLockReason } from '../src/lib/utils/taskResponsibility.ts'

const root = { id: 'phase', parent_task_id: null, assignee_id: 'vendor' }
const child = { id: 'child', parent_task_id: 'phase', assignee_id: null }
const nested = { id: 'nested', parent_task_id: 'child', assignee_id: null }
const outside = { id: 'outside', parent_task_id: null, assignee_id: null }
const tasks = [root, child, nested, outside]

test('assigned viewers can edit descendants, but not the phase or outsiders', () => {
  for (const role of ['viewer', 'limited_viewer']) {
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
  assert.equal(canEditAssignedTask('viewer', 'vendor', nested, scoped), true)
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
  assert.equal(canEditAssignedTask('viewer', 'vendor', child, visible), true)
})


test('vendor writes fail closed without server access metadata even when assigned', () => {
  assert.equal(canEditAssignedTask('vendor', 'vendor', child, tasks), false)
  assert.equal(canCreateAssignedTask('vendor', 'vendor', root, tasks), false)
})

test('revoked write metadata preserves assigned scope and internal edits', () => {
  const unlocked = { ...child, access: { user_id: 'vendor', edit: true, create: true, scope: true } }
  const locked = { ...unlocked, access: { ...unlocked.access, edit: false, create: false } }
  assert.equal(canEditAssignedTask('vendor', 'vendor', unlocked, [unlocked]), true)
  assert.equal(canCreateAssignedTask('vendor', 'vendor', unlocked, [unlocked]), true)
  assert.equal(canEditAssignedTask('vendor', 'vendor', locked, [locked]), false)
  assert.equal(canCreateAssignedTask('vendor', 'vendor', locked, [locked]), false)
  assert.equal(inAssignedScope(locked.id, 'vendor', [locked]), true)
  assert.equal(canEditAssignedTask('owner', 'owner', locked, [locked]), true)
  assert.equal(canEditAssignedTask('editor', 'editor', locked, [locked]), true)
  assert.equal(canCreateAssignedTask('vendor', 'other', unlocked, [unlocked]), false)
})


test('authorized vendor can create and edit children at every descendant level', () => {
  const requested = tasks.map(task => ({ ...task, access: {
    user_id: 'vendor', scope: task.id !== outside.id,
    create: task.id !== outside.id, edit: task.id !== root.id && task.id !== outside.id,
  } }))
  for (const task of requested) {
    assert.equal(canCreateAssignedTask('vendor', 'vendor', task, requested), task.id !== outside.id)
    assert.equal(canEditAssignedTask('vendor', 'vendor', task, requested), task.id !== root.id && task.id !== outside.id)
  }
  const locked = requested.map(task => ({ ...task, access: { ...task.access, edit: false, create: false } }))
  for (const task of locked) {
    assert.equal(canCreateAssignedTask('vendor', 'vendor', task, locked), false)
    assert.equal(canEditAssignedTask('vendor', 'vendor', task, locked), false)
  }
})

test('company-assigned roots remain protected from a personally assigned ancestor', () => {
  const companyRoot = { ...child, assigned_company_id: 'company-a' }
  assert.equal(canEditAssignedTask('limited_viewer', 'vendor', companyRoot, [...tasks, companyRoot]), false)
  const requested = { ...companyRoot, access: { user_id: 'member-b', scope: true, edit: false, create: true } }
  assert.equal(canEditAssignedTask('vendor', 'member-b', requested, [requested]), false)
  assert.equal(canCreateAssignedTask('vendor', 'member-b', requested, [requested]), true)
})


test('vendor locks distinguish protected roots from view-only tasks and omit editable/non-vendor rows', () => {
  const access = (edit: boolean, create: boolean) => ({ user_id: 'vendor', edit, create })
  const assigned = { ...root, access: access(false, true) }
  const editable = { ...child, access: access(true, true) }
  const viewOnly = { ...outside, access: access(false, false) }
  const rows = [assigned, editable, viewOnly]
  assert.equal(vendorTaskLockReason('vendor', 'vendor', assigned, rows), 'assigned')
  assert.equal(vendorTaskLockReason('vendor', 'vendor', viewOnly, rows), 'view-only')
  assert.equal(vendorTaskLockReason('vendor', 'vendor', editable, rows), null)
  assert.equal(vendorTaskLockReason('vendor', 'other', editable, rows), 'view-only')
  assert.equal(vendorTaskLockReason('vendor', 'vendor', child, rows), 'view-only')
  for (const role of ['owner', 'editor', 'viewer', 'limited_viewer', undefined]) {
    assert.equal(vendorTaskLockReason(role, 'vendor', viewOnly, rows), null)
  }
})

test('vendor hierarchy stays below the same assigned root', async () => {
  const { canMoveVendorHierarchy } = await import('../src/lib/utils/taskResponsibility.ts')
  const access = { user_id: 'vendor', edit: true, create: true }
  const rows = [
    { id: 'a', parent_task_id: null, assignee_id: null, assigned_company_id: 'company', access: { ...access, edit: false } },
    { id: 'b', parent_task_id: null, assignee_id: null, assigned_company_id: 'company', access: { ...access, edit: false } },
    { id: 'c', parent_task_id: 'a', assignee_id: null, access },
    { id: 'd', parent_task_id: 'a', assignee_id: null, access },
    { id: 'e', parent_task_id: 'c', assignee_id: null, access },
  ]
  const move = (id: string, parent_task_id: string | null) => canMoveVendorHierarchy('vendor', rows, [{ id, parent_task_id }])
  assert.equal(move('d', 'c'), true)
  assert.equal(move('e', 'a'), true)
  assert.equal(move('c', null), false)
  assert.equal(move('c', 'b'), false)
  assert.equal(move('a', 'b'), false)
  assert.equal(canMoveVendorHierarchy(null, rows, [{ id: 'd', parent_task_id: 'c' }]), false)
})
