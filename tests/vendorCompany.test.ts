import { test } from 'node:test'
import assert from 'node:assert/strict'
import { canEditVendorCompany, parseVendorCompany } from '../src/lib/utils/vendorCompany.ts'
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
