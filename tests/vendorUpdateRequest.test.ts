import { test } from 'node:test'
import assert from 'node:assert/strict'
import { derivePermissions } from '../src/types/rbac.ts'
import { parseVendorUpdateRequest, parseVendorUpdateRequestDelete, canDeleteVendorUpdateHistory } from '../src/lib/utils/vendorUpdateRequest.ts'

const project = '00000000-0000-0000-0000-000000000001'
const vendor = '00000000-0000-0000-0000-000000000002'
const valid = { project_id: project, name: ' 月次報告 ', company_ids: [vendor] }

test('named requests normalize input and deduplicate recipients', () => {
  assert.deepEqual(parseVendorUpdateRequest({ ...valid, company_ids: [vendor, vendor], message: ' 確認 ' }), {
    projectId: project, name: '月次報告', companyIds: [vendor], message: '確認', dueDate: undefined,
  })
})

test('invalid names, recipients, dates and oversized messages are rejected', () => {
  for (const input of [null, {}, { ...valid, name: ' ' }, { ...valid, name: 'a'.repeat(101) },
    { ...valid, company_ids: [] }, { ...valid, company_ids: ['wrong'] }, { ...valid, project_id: 'wrong' },
    { ...valid, company_ids: Array(101).fill(vendor) }, { ...valid, message: 'a'.repeat(4001) },
    { ...valid, due_date: '2026-02-30' }, { ...valid, due_date: '2026-13-01' }, { ...valid, due_date: 1 }]) {
    assert.throws(() => parseVendorUpdateRequest(input))
  }
  assert.equal(parseVendorUpdateRequest({ ...valid, due_date: '2028-02-29' }).dueDate, '2028-02-29')
})


test('project edit controls follow vendor grants and stay locked for unknown metadata', () => {
  const task = { id: 'child', phase_id: null, assignee_id: null,
    access: { user_id: vendor, edit: true, create: true, scope: true } }
  assert.equal(derivePermissions('vendor', null, [task], vendor).canEdit, true)
  assert.equal(derivePermissions('vendor', null, [{ ...task, access: { ...task.access, edit: false, create: false } }], vendor).canEdit, false)
  assert.equal(derivePermissions('vendor', null, [{ ...task, access: undefined }], vendor).canEdit, false)
  assert.equal(derivePermissions('vendor', null, [task]).canEdit, false)
  assert.equal(derivePermissions('owner', null, []).canEdit, true)
  assert.equal(derivePermissions('editor', null, []).canEdit, true)
})

test('previous update uses the latest completion, excluding pending and cancelled requests', async () => {
  const { latestCompletedUpdate } = await import('../src/lib/utils/vendorUpdateRequest.ts')
  assert.equal(latestCompletedUpdate([]), null)
  assert.equal(latestCompletedUpdate([
    { status: 'completed', responded_at: '2026-12-10T00:00:00Z' },
    { status: 'cancelled', responded_at: '2026-12-12T00:00:00Z' },
    { status: 'pending', responded_at: null },
    { status: 'completed', responded_at: '2026-12-11T00:00:00Z' },
  ]), '2026-12-11T00:00:00Z')
})

test('pending indicators and completion controls use only the target company pending recipient', async () => {
  const { pendingCompanyUpdates } = await import('../src/lib/utils/vendorUpdateRequest.ts')
  const request = { name: '月次報告', due_date: '2026-12-18', recipients: [
    { id: 'a', company_id: 'company-a', status: 'pending' },
    { id: 'b', company_id: 'company-b', status: 'completed' },
    { id: 'c', company_id: 'company-c', status: 'cancelled' },
    { id: 'legacy', company_id: null, status: 'pending' },
  ] }
  assert.deepEqual(pendingCompanyUpdates([request], 'company-a'), [{ id: 'a', name: '月次報告', due_date: '2026-12-18' }])
  for (const company of ['company-b', 'company-c', 'other', null, undefined]) assert.deepEqual(pendingCompanyUpdates([request], company), [])
  assert.deepEqual(pendingCompanyUpdates([{ ...request, recipients: [{ ...request.recipients[0], status: 'completed' }] }], 'company-a'), [])
})

test('only project owners can delete update request history and request IDs are validated and deduplicated', () => {
  const reqA = '00000000-0000-0000-0000-000000000010'
  const reqB = '00000000-0000-0000-0000-000000000011'
  for (const role of ['owner', 'editor', 'viewer', 'limited_viewer', 'vendor', null, undefined]) {
    assert.equal(canDeleteVendorUpdateHistory(role), role === 'owner')
  }
  assert.deepEqual(parseVendorUpdateRequestDelete({ projectId: project, requestIds: [reqA, reqA, reqB] }), {
    projectId: project,
    requestIds: [reqA, reqB],
  })
  for (const bad of [
    null,
    {},
    { projectId: 'bad', requestIds: [reqA] },
    { projectId: project, requestIds: [] },
    { projectId: project, requestIds: ['bad'] },
    { projectId: project, requestIds: Array(201).fill(reqA) },
  ]) {
    assert.throws(() => parseVendorUpdateRequestDelete(bad))
  }
})
