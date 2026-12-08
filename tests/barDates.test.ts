import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readBarPreferences, resolveBarAppearance } from '../src/lib/utils/barAppearance.ts'
import { applyBarAppearance, sharedBarAppearance, resetBarAppearance } from '../src/lib/utils/bulkBarAppearance.ts'

test('date visibility persists and individual hiding overrides defaults', () => {
  const preferences = readBarPreferences(JSON.parse(JSON.stringify({ defaults: { showDates: true }, groupDefaults: { showDates: true }, tasks: { hidden: { showDates: false }, invalid: { showDates: 'yes' } } })))
  assert.equal(resolveBarAppearance(preferences, { id: 'normal', status: 'in_progress' }).showDates, true)
  assert.equal(resolveBarAppearance(preferences, { id: 'hidden', status: 'in_progress' }).showDates, false)
  assert.equal(resolveBarAppearance(preferences, { id: 'group', status: 'in_progress' }, 'phase').showDates, true)
  assert.equal(preferences.tasks.invalid.showDates, undefined)
  const reset = resetBarAppearance(preferences, ['hidden'])
  assert.equal(resolveBarAppearance(reset, { id: 'hidden', status: 'in_progress' }).showDates, true)
})

test('bulk date visibility detects mixed settings and supports restoring inheritance', () => {
  const preferences = readBarPreferences({ defaults: { showDates: true }, tasks: { b: { showDates: false } } })
  assert.ok(sharedBarAppearance(preferences, ['a', 'b']).mixed.includes('showDates'))
  const hidden = applyBarAppearance(preferences, ['a', 'b'], { showDates: false })
  assert.equal(sharedBarAppearance(hidden, ['a', 'b']).value.showDates, false)
  assert.ok(!sharedBarAppearance(hidden, ['a', 'b']).mixed.includes('showDates'))
  const inherited = applyBarAppearance(hidden, ['a', 'b'], {}, ['showDates'])
  assert.equal(sharedBarAppearance(inherited, ['a', 'b']).value.showDates, true)
})
