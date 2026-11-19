import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readTodayLineAppearance, todayLineDashArray, DEFAULT_TODAY_LINE, validTodayLineStyle } from '../src/lib/utils/todayLineAppearance.ts'
import { readBarPreferences } from '../src/lib/utils/barAppearance.ts'

test('today line colors and each line type survive saved project preferences', () => {
  for (const style of ['solid', 'dotted', 'dashdot']) {
    const todayLine = { color: '#ff0000', style }
    const preferences = readBarPreferences(JSON.parse(JSON.stringify({ todayLine, tasks: { task: { color: '#123456' } } })))
    assert.deepEqual(preferences.todayLine, todayLine)
    assert.equal(preferences.tasks.task.color, '#123456')
  }
})

test('invalid saved colors and styles fall back independently and old settings stay compatible', () => {
  assert.deepEqual(readTodayLineAppearance(null), DEFAULT_TODAY_LINE)
  assert.deepEqual(readTodayLineAppearance({ color: 'red', style: 'dashdot' }), { ...DEFAULT_TODAY_LINE, style: 'dashdot' })
  assert.deepEqual(readTodayLineAppearance({ color: '#abcdef', style: '__proto__' }), { color: '#abcdef', style: 'solid' })
  assert.equal(validTodayLineStyle('toString'), false)
  assert.equal(readBarPreferences({ tasks: {} }).todayLine, undefined)
})

test('solid, dotted and chain lines render with distinct dash patterns', () => {
  assert.equal(todayLineDashArray('solid'), undefined)
  assert.equal(todayLineDashArray('dotted'), '1 5')
  assert.equal(todayLineDashArray('dashdot'), '10 4 1 4')
})

test('progress line choice survives preferences while legacy choices remain date lines', () => {
  const todayLine = { ...DEFAULT_TODAY_LINE, mode: 'progress' }
  assert.deepEqual(readBarPreferences({ todayLine }).todayLine, todayLine)
  assert.equal(readTodayLineAppearance({ mode: 'broken' }).mode, undefined)
})
