import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseCompanyName, parseCompanyScope } from '../src/lib/utils/projectVendorCompany.ts'
import { companyViewScopeState } from '../src/lib/utils/vendorViewMatrix.ts'

const company = '00000000-0000-0000-0000-000000000001'
const root = '00000000-0000-0000-0000-000000000002'

test('company names must be nonempty; scopes accept only task IDs and deduplicate', () => {
  assert.equal(parseCompanyName(' A社 '), 'A社')
  for (const value of [null, 1, '', ' ', 'a'.repeat(201)]) assert.throws(() => parseCompanyName(value))
  assert.deepEqual(parseCompanyScope([root, root]), [root])
  assert.deepEqual(parseCompanyScope([]), [])
  assert.equal(parseCompanyScope(null), null)
  for (const value of ['all', {}, [null], ['wrong']]) assert.throws(() => parseCompanyScope(value))
})

test('company assignments and added read scopes inherit without matching personal assignments', () => {
  const tasks = new Map([
    [root, { parent_task_id: null, assigned_company_id: company }],
    ['child', { parent_task_id: root, assigned_company_id: null }],
    ['other', { parent_task_id: null, assigned_company_id: null }],
    ['leaf', { parent_task_id: 'other', assigned_company_id: null }],
  ])
  assert.equal(companyViewScopeState(root, company, [], tasks), 'assigned')
  assert.equal(companyViewScopeState('child', company, [], tasks), 'assigned')
  assert.equal(companyViewScopeState('child', 'another-company', [], tasks), 'none')
  assert.equal(companyViewScopeState('other', company, ['other'], tasks), 'explicit')
  assert.equal(companyViewScopeState('leaf', company, ['other'], tasks), 'inherited')
  assert.equal(companyViewScopeState('other', company, [], tasks), 'none')
})
