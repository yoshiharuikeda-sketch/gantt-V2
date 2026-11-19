import { test } from 'node:test'
import assert from 'node:assert/strict'
import { changeOrganization, emptyOrganization, readOrganization } from '../src/lib/utils/dashboardOrganization.ts'
const projects = new Set(['project'])
const apply = (value: ReturnType<typeof emptyOrganization>, op: unknown) => changeOrganization(value, op, projects)

test('personal organization supports folders and multiple labels without mutating previous state', () => {
  const initial = emptyOrganization()
  let value = apply(initial, { type: 'category', kind: 'folders', id: 'folder', name: ' 工事 ' })
  for (const id of ['urgent', 'review']) value = apply(value, { type: 'category', kind: 'labels', id, name: id })
  value = apply(value, { type: 'assign', projectId: 'project', folderId: 'folder', labelIds: ['urgent', 'review', 'urgent'] })
  assert.deepEqual(value.assignments[0].labelIds, ['urgent', 'review'])
  assert.equal(value.folders[0].name, '工事')
  assert.deepEqual(initial, emptyOrganization())
  value = apply(value, { type: 'delete', kind: 'folders', id: 'folder' })
  assert.equal(value.assignments[0].folderId, null)
  assert.deepEqual(value.assignments[0].labelIds, ['urgent', 'review'])
  value = apply(value, { type: 'delete', kind: 'labels', id: 'urgent' })
  assert.deepEqual(value.assignments[0].labelIds, ['review'])
})

test('invalid and unauthorized project assignments and duplicate category names are rejected', () => {
  const value = apply(emptyOrganization(), { type: 'category', kind: 'folders', id: 'one', name: '工事' })
  assert.throws(() => apply(value, { type: 'category', kind: 'folders', id: 'two', name: ' 工事 ' }))
  assert.throws(() => apply(value, { type: 'category', kind: 'labels', id: 'two', name: ' ' }))
  assert.throws(() => apply(value, { type: 'assign', projectId: 'other', folderId: 'one', labelIds: [] }))
  assert.throws(() => apply(value, { type: 'assign', projectId: 'project', folderId: 'missing', labelIds: [] }))
  assert.throws(() => apply(value, { type: 'assign', projectId: 'project', folderId: null, labelIds: ['missing'] }))
  assert.deepEqual(readOrganization(undefined), emptyOrganization())
})

test('rename preserves project assignment and clearing categories leaves the project unclassified', () => {
  let value = apply(emptyOrganization(), { type: 'category', kind: 'folders', id: 'one', name: '工事' })
  value = apply(value, { type: 'assign', projectId: 'project', folderId: 'one', labelIds: [] })
  value = apply(value, { type: 'category', kind: 'folders', id: 'one', name: '完了' })
  assert.equal(value.assignments[0].folderId, 'one')
  value = apply(value, { type: 'delete', kind: 'folders', id: 'one' })
  assert.deepEqual(value.assignments, [])
})

test('archive is personal, reversible, and keeps labels and all-project visibility', async () => {
  const { matchesProjectView } = await import('../src/lib/utils/dashboardOrganization.ts')
  let value = apply(emptyOrganization(), { type: 'category', kind: 'labels', id: 'work', name: '仕事' })
  value = apply(value, { type: 'assign', projectId: 'project', folderId: null, labelIds: ['work'] })
  const project = { id: 'project', status: 'active' }
  assert.equal(matchesProjectView(project, value, 'active'), true)
  value = apply(value, { type: 'archive', projectId: 'project', archived: true })
  assert.equal(matchesProjectView(project, value, 'active'), false)
  assert.equal(matchesProjectView(project, value, 'all'), true)
  assert.equal(matchesProjectView(project, value, 'archived'), true)
  assert.equal(matchesProjectView(project, value, 'label:work'), true)
  value = apply(value, { type: 'archive', projectId: 'project', archived: false })
  assert.equal(matchesProjectView(project, value, 'active'), true)
  assert.equal(matchesProjectView({ ...project, status: 'completed' }, value, 'active'), false)
  assert.equal(matchesProjectView(project, value, 'archived'), false)
  assert.throws(() => apply(value, { type: 'archive', projectId: 'outside', archived: true }))
})


test('batch assignment saves all selected projects and preserves their other labels', () => {
  const initial = { folders: [], labels: [{ id: 'old', name: '既存' }, { id: 'new', name: '追加' }],
    assignments: [{ projectId: 'one', folderId: null, labelIds: ['old'] }] }
  const ids = new Set(['one', 'two'])
  const operations = [
    { type: 'assign', projectId: 'one', folderId: null, labelIds: ['old', 'new'] },
    { type: 'assign', projectId: 'two', folderId: null, labelIds: ['new'] },
  ]
  const result = changeOrganization(initial, operations, ids)
  assert.deepEqual(result.assignments.map(item => item.labelIds), [['old', 'new'], ['new']])
  assert.deepEqual(initial.assignments[0].labelIds, ['old'])
  assert.throws(() => changeOrganization(initial, [...operations, { ...operations[0], projectId: 'outside' }], ids))
  assert.deepEqual(initial.assignments, [{ projectId: 'one', folderId: null, labelIds: ['old'] }])
  assert.throws(() => changeOrganization(initial, [], ids))
  assert.throws(() => changeOrganization(initial, [operations], ids))
})
