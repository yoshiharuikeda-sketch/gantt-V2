import { test } from 'node:test'
import assert from 'node:assert/strict'
import { canEditVendorCompany, parseVendorCompany } from '../src/lib/utils/vendorCompany.ts'
import { applyCompanyDeletionToState, isVendorCompanyDeletionBlocked } from '../src/lib/utils/vendorCompanyCleanup.ts'
import type { UserRole } from '../src/types/database.ts'

test('only project owners can edit vendor companies; other actors and internal targets are rejected', () => {
  const roles: UserRole[] = ['owner', 'editor', 'viewer', 'limited_viewer', 'vendor']
  for (const actor of [...roles, null]) for (const target of roles) {
    assert.equal(canEditVendorCompany(actor, target), actor === 'owner' && target === 'vendor')
  }
})

test('company names are trimmed, empty names clear the value, and invalid or oversized data is rejected', () => {
  assert.equal(parseVendorCompany('  株式会社サンプル  '), '株式会社サンプル')
  assert.equal(parseVendorCompany('  '), null)
  assert.equal(parseVendorCompany('あ'.repeat(200))?.length, 200)
  for (const value of [null, undefined, 12, {}, ['会社名'], 'あ'.repeat(201)]) assert.throws(() => parseVendorCompany(value))
})

test('company deletion button stays enabled when 0 members and 0 active guests, and cleanup clears assigned tasks', () => {
  assert.equal(isVendorCompanyDeletionBlocked({ memberCount: 0, hasActiveGuest: false, deleting: false }), false)
  assert.equal(isVendorCompanyDeletionBlocked({ memberCount: 1, hasActiveGuest: false, deleting: false }), true)
  assert.equal(isVendorCompanyDeletionBlocked({ memberCount: 0, hasActiveGuest: true, deleting: false }), true)
  assert.equal(isVendorCompanyDeletionBlocked({ memberCount: 0, hasActiveGuest: false, deleting: true }), true)

  const result = applyCompanyDeletionToState(
    [{ id: 'c1', name: 'A' }, { id: 'c2', name: 'B' }],
    [{ id: 't1', assigned_company_id: 'c1' }, { id: 't2', assigned_company_id: 'c2' }, { id: 't3', assigned_company_id: null }],
    'c1',
  )
  assert.deepEqual(result.companies, [{ id: 'c2', name: 'B' }])
  assert.deepEqual(result.tasks, [
    { id: 't1', assigned_company_id: null },
    { id: 't2', assigned_company_id: 'c2' },
    { id: 't3', assigned_company_id: null },
  ])
})
