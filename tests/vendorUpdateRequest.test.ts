import { test } from 'node:test'
import assert from 'node:assert/strict'
import { derivePermissions } from '../src/types/rbac.ts'
import { parseVendorUpdateRequest } from '../src/lib/utils/vendorUpdateRequest.ts'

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
