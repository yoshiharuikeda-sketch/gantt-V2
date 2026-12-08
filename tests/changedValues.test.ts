import test from 'node:test'
import assert from 'node:assert/strict'
import { changedValues } from '../src/lib/utils/changedValues.ts'

test('appearance undo preserves unrelated remote settings and nested overrides', () => {
  const before = { defaults: { color: 'red', style: 'line' }, tasks: { a: { color: 'red', showDates: true } }, calendar: 'monday' }
  const after = { ...before, defaults: { color: 'blue', style: 'line' } }
  const current = { ...after, defaults: { color: 'blue', style: 'arrow' }, tasks: { a: { color: 'green', showDates: false } }, calendar: 'sunday' }
  assert.deepEqual(changedValues(current, after, before), { ...current, defaults: { color: 'red', style: 'arrow' } })
})

test('removing and restoring an override handles deleted properties and atomic arrays', () => {
  assert.deepEqual(changedValues({ tasks: { a: {}, b: { color: 'green' } }, folds: ['new'] },
    { tasks: { a: { color: 'red' } }, folds: ['old'] }, { tasks: {}, folds: [] }),
  { tasks: { b: { color: 'green' } }, folds: [] })
  assert.deepEqual(changedValues({ tasks: { b: { color: 'green' } } },
    { tasks: {} }, { tasks: { a: { color: 'red' } } }), { tasks: { b: { color: 'green' }, a: { color: 'red' } } })
})
