import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readBarPreferences, resolveBarAppearance } from '../src/lib/utils/barAppearance.ts'
import { appearanceSnapshot, applyBarAppearance, resetBarAppearance, restoreAppearance, sharedBarAppearance } from '../src/lib/utils/bulkBarAppearance.ts'
import { milestoneExtent } from '../src/lib/utils/milestoneAppearance.ts'

test('milestone defaults persist separately from task and group defaults and allow individual overrides', () => {
  const preferences = readBarPreferences(JSON.parse(JSON.stringify({ defaults: { color: '#112233', style: 'line' }, milestoneDefaults: { color: '#445566', milestoneShape: 'circle', milestoneSize: 'large' }, tasks: { custom: { milestoneShape: 'triangle', milestoneSize: 'small' } } })))
  const ordinary = resolveBarAppearance(preferences, { id: 'other', status: 'not_started' })
  assert.equal(ordinary.color, '#112233')
  assert.equal(ordinary.milestoneShape, undefined)
  const milestone = resolveBarAppearance(preferences, { id: 'other', status: 'not_started' }, 'milestone')
  assert.equal(milestone.color, '#445566')
  assert.equal(milestone.milestoneShape, 'circle')
  assert.equal(milestone.milestoneSize, 'large')
  const custom = resolveBarAppearance(preferences, { id: 'custom', status: 'not_started' }, 'milestone')
  assert.equal(custom.milestoneShape, 'triangle')
  assert.equal(custom.milestoneSize, 'small')
  assert.equal(resolveBarAppearance(resetBarAppearance(preferences, ['custom']), { id: 'custom', status: 'not_started' }, 'milestone').milestoneShape, 'circle')
})

test('invalid marker values are discarded and legacy milestones retain their original extent', () => {
  const preferences = readBarPreferences({ milestoneDefaults: { milestoneShape: '__proto__', milestoneSize: 18 }, tasks: { bad: { milestoneShape: 'star', milestoneSize: 'huge' } } })
  assert.deepEqual(preferences.milestoneDefaults, {})
  assert.deepEqual(preferences.tasks.bad, {})
  assert.equal(milestoneExtent({}), 14 * Math.SQRT2)
  assert.ok(milestoneExtent({ milestoneSize: 'small' }) < milestoneExtent({ milestoneSize: 'normal' }))
  assert.ok(milestoneExtent({ milestoneSize: 'large' }) > milestoneExtent({ milestoneSize: 'normal' }))
  assert.equal(milestoneExtent({ milestoneSize: 'large' }, 8), 8)
})

test('bulk marker edits detect inheritance and undo restores milestone defaults without changing other settings', () => {
  const preferences = readBarPreferences({ defaults: {}, milestoneDefaults: { milestoneShape: 'circle' }, tasks: { b: { milestoneShape: 'square' } } })
  assert.ok(sharedBarAppearance(preferences, ['a', 'b'], [], ['a', 'b']).mixed.includes('milestoneShape'))
  const updated = applyBarAppearance(preferences, ['a', 'b'], { milestoneSize: 'large' })
  assert.equal(sharedBarAppearance(updated, ['a', 'b'], [], ['a', 'b']).value.milestoneSize, 'large')
  const restored = restoreAppearance({ ...updated, milestoneDefaults: { milestoneShape: 'triangle' } }, appearanceSnapshot(preferences))
  assert.deepEqual(restored.milestoneDefaults, preferences.milestoneDefaults)
  const legacy = readBarPreferences({ defaults: {}, tasks: {} })
  const without = restoreAppearance(updated, appearanceSnapshot(legacy))
  assert.equal(Object.hasOwn(without, 'milestoneDefaults'), false)
})
