import { test } from 'node:test'
import assert from 'node:assert/strict'
import { classifyInviteResult, normalizeInviteEmail } from '../src/lib/utils/memberInvite.ts'

test('unknown users returned as JSON or RPC errors become pending, never success', () => {
  assert.equal(classifyInviteResult({ error: 'User not found' }, null), 'pending')
  assert.equal(classifyInviteResult(null, { message: 'User not found' }), 'pending')
})
test('duplicate and authorization failures are not success', () => {
  assert.equal(classifyInviteResult({ error: 'Already a member' }, null), 'duplicate')
  assert.equal(classifyInviteResult(null, { message: 'Forbidden' }), 'error')
  assert.equal(classifyInviteResult({ error: 'Invalid role' }, null), 'error')
})
test('success requires explicit success and member id', () => {
  assert.equal(classifyInviteResult({ success: true, member_id: 'member' }, null), 'success')
  for (const value of [null, {}, { success: true }, { member_id: 'member' }]) {
    assert.equal(classifyInviteResult(value, null), 'error')
  }
})
test('email is normalized and invalid input rejected', () => {
  assert.equal(normalizeInviteEmail(' Vendor+Test@Example.COM '), 'vendor+test@example.com')
  assert.equal(normalizeInviteEmail('a_b@example.com'), 'a_b@example.com')
  for (const value of [null, {}, '', 'not-email', 'a@b', 'a b@example.com']) {
    assert.equal(normalizeInviteEmail(value), null)
  }
})
