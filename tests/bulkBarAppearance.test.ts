import assert from 'node:assert/strict'
import test from 'node:test'
import { applyBarAppearance, selectBar, barContextTargets, appearanceSnapshot, restoreAppearance, sharedBarAppearance, resetBarAppearance } from '../src/lib/utils/bulkBarAppearance.ts'
import { readBarPreferences } from '../src/lib/utils/barAppearance.ts'

test('direct selection replaces and modifier selection toggles without duplicates', () => {
  assert.deepEqual(selectBar(['a', 'b'], 'c', false), ['c'])
  assert.deepEqual(selectBar(['a'], 'b', true), ['a', 'b'])
  assert.deepEqual(selectBar(['a', 'b'], 'a', true), ['b'])
  assert.deepEqual(selectBar(['a'], 'a', false), ['a'])
})

test('bulk appearance changes only selected IDs and specified fields without mutating preferences', () => {
  const preferences = readBarPreferences({ defaults: { color: '#123456', style: 'rounded' }, tasks: {
    a: { style: 'line', labelColor: '#abcdef' }, b: { style: 'striped' }, child: { color: '#111111' },
  } })
  const original = structuredClone(preferences)
  const next = applyBarAppearance(preferences, ['a', 'b', 'a'], { color: '#ff0000' })
  assert.deepEqual(next.tasks.a, { style: 'line', labelColor: '#abcdef', color: '#ff0000' })
  assert.deepEqual(next.tasks.b, { style: 'striped', color: '#ff0000' })
  assert.deepEqual(next.tasks.child, preferences.tasks.child)
  assert.deepEqual(next.defaults, preferences.defaults)
  assert.deepEqual(preferences, original)
})

test('inherit resets only the chosen fields, including overrides on groups', () => {
  const preferences = readBarPreferences({ groupDefaults: { color: '#222222' }, tasks: {
    group: { color: '#ff0000', hidden: true, style: 'line' }, task: { color: null, labelAlign: 'right' },
  } })
  const next = applyBarAppearance(preferences, ['group', 'task'], { labelColor: null }, ['color'])
  assert.deepEqual(next.tasks.group, { hidden: true, style: 'line', labelColor: null })
  assert.deepEqual(next.tasks.task, { labelAlign: 'right', labelColor: null })
  assert.deepEqual(next.groupDefaults, preferences.groupDefaults)
  assert.deepEqual(applyBarAppearance(preferences, [], { color: '#ffffff' }), preferences)
})


test('right-click applies to the selection only when the clicked bar is selected', () => {
  assert.deepEqual(barContextTargets(['a', 'b'], 'a'), ['a', 'b'])
  assert.deepEqual(barContextTargets(['a', 'b'], 'c'), ['c'])
  assert.deepEqual(barContextTargets([], 'c'), ['c'])
  const preferences = readBarPreferences({ tasks: { a: { color: '#111111' }, b: { color: '#222222' }, c: { color: '#333333' } } })
  const next = applyBarAppearance(preferences, barContextTargets(['a', 'b'], 'b'), { color: '#ff0000' })
  assert.equal(next.tasks.a.color, '#ff0000')
  assert.equal(next.tasks.b.color, '#ff0000')
  assert.equal(next.tasks.c.color, '#333333')
})

test('appearance undo restores mixed colors and inheritance, redo reapplies the entire batch', () => {
  const original = readBarPreferences({ tasks: { a: { color: '#111111', style: 'line' }, b: { labelAlign: 'right' } } })
  const before = appearanceSnapshot(original)
  const changed = applyBarAppearance(original, ['a', 'b'], { color: '#ff0000' })
  const after = appearanceSnapshot(changed)
  const latest = { ...changed, todayLine: { color: '#abcdef', style: 'dotted' as const, mode: 'today' as const } }
  const undone = restoreAppearance(latest, before)
  assert.deepEqual(undone.tasks, original.tasks)
  assert.equal(Object.hasOwn(undone.tasks.b, 'color'), false)
  assert.deepEqual(undone.todayLine, latest.todayLine)
  const redone = restoreAppearance(undone, after)
  assert.deepEqual(redone.tasks, changed.tasks)
  assert.deepEqual(redone.todayLine, latest.todayLine)
  redone.tasks.a.color = '#000000'
  assert.equal(after.tasks.a.color, '#ff0000')
  assert.deepEqual(before.tasks, original.tasks)
})


test('shared controls identify mixed fields without changing the selected settings', () => {
  const preferences = readBarPreferences({ defaults: { color: '#123456' }, groupDefaults: { color: '#654321', style: 'line' }, tasks: {
    a: { labelAlign: 'left' }, b: { labelAlign: 'right', labelColor: '#ffffff' }, other: { color: '#ff0000' },
  } })
  const before = structuredClone(preferences)
  const shared = sharedBarAppearance(preferences, ['a', 'b'])
  assert.deepEqual(shared.mixed, ['labelColor', 'labelAlign'])
  assert.equal(shared.value.color, '#123456')
  const mixedKinds = sharedBarAppearance(preferences, ['a', 'group'], ['group'])
  assert.ok(mixedKinds.mixed.includes('color'))
  assert.ok(mixedKinds.mixed.includes('style'))
  const changed = applyBarAppearance(preferences, ['a', 'b'], { color: '#00ff00' })
  assert.deepEqual(sharedBarAppearance(changed, ['a', 'b']).mixed, ['labelColor', 'labelAlign'])
  assert.equal(changed.tasks.a.labelAlign, 'left')
  assert.equal(changed.tasks.b.labelAlign, 'right')
  assert.deepEqual(preferences, before)
})

test('shared controls detect mixed line patterns and end caps and apply bulk updates cleanly', () => {
  const preferences = readBarPreferences({
    defaults: { style: 'line', linePattern: 'solid', lineEndCap: 'none' },
    tasks: {
      a: { linePattern: 'wavy', lineEndCap: 'arrow' },
      b: { linePattern: 'dotted', lineEndCap: 'arrow' },
    },
  })
  const shared = sharedBarAppearance(preferences, ['a', 'b'])
  assert.deepEqual(shared.mixed, ['linePattern'])
  assert.equal(shared.value.lineEndCap, 'arrow')
  const updated = applyBarAppearance(preferences, ['a', 'b'], { linePattern: 'dashed', lineEndCap: 'bar' })
  assert.deepEqual(sharedBarAppearance(updated, ['a', 'b']).mixed, [])
  assert.equal(updated.tasks.a.linePattern, 'dashed')
  assert.equal(updated.tasks.b.lineEndCap, 'bar')
})

test('resetting the shared form removes all selected overrides and preserves unrelated settings', () => {
  const preferences = readBarPreferences({ defaults: { color: '#123456' }, tasks: {
    a: { color: '#ffffff', labelAlign: 'left' }, b: { style: 'line' }, other: { color: '#ff0000' },
  } })
  const reset = resetBarAppearance(preferences, ['a', 'b'])
  assert.equal(reset.tasks.a, undefined)
  assert.equal(reset.tasks.b, undefined)
  assert.deepEqual(reset.tasks.other, preferences.tasks.other)
  assert.deepEqual(reset.defaults, preferences.defaults)
  assert.equal(preferences.tasks.a.color, '#ffffff')
})

test('bar pattern differences are detected and bulk updates and undo preserve inheritance', () => {
  const preferences = readBarPreferences({ defaults: { color: null, style: 'standard' }, tasks: { a: { barPattern: 'outline' }, b: { barPattern: 'striped' } } })
  assert.deepEqual(sharedBarAppearance(preferences, ['a', 'b']).mixed, ['barPattern'])
  const before = appearanceSnapshot(preferences)
  const next = applyBarAppearance(preferences, ['a', 'b'], { barPattern: 'light' })
  assert.deepEqual(sharedBarAppearance(next, ['a', 'b']).mixed, [])
  assert.deepEqual(restoreAppearance(next, before), preferences)
})
