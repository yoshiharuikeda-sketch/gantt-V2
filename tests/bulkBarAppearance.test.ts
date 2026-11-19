import assert from 'node:assert/strict'
import test from 'node:test'
import { applyBarAppearance, selectBar, barContextTargets, appearanceSnapshot, restoreAppearance } from '../src/lib/utils/bulkBarAppearance.ts'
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
