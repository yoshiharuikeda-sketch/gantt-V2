import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cellTextStyle, readCellTextStyles, updateCellTextStyles } from '../src/lib/utils/cellTextStyle.ts'
import { readBarPreferences } from '../src/lib/utils/barAppearance.ts'
import { changedValues } from '../src/lib/utils/changedValues.ts'

test('saved cell styles only accept known columns, safe colors and boolean flags', () => {
  const raw = JSON.parse('{"a":{"name":{"color":"#ff0000","bold":true,"strike":true,"fontSize":99},"start_date":{"color":"url(evil)","bold":"yes"},"unknown":{"bold":true}},"__proto__":{"name":{"bold":true}}}')
  assert.deepEqual(readCellTextStyles(raw), { a: { name: { color: '#ff0000', bold: true, strike: true } } })
  const preferences = readBarPreferences({ cellTextStyles: raw })
  assert.deepEqual(readBarPreferences(JSON.parse(JSON.stringify(preferences))).cellTextStyles, preferences.cellTextStyles)
  assert.deepEqual(cellTextStyle(undefined, { taskId: 'a', col: 'name' }), {})
})

test('formatting a range preserves other cells and reset clears only the selection', () => {
  const before = { a: { name: { color: '#ff0000' }, end_date: { strike: true } }, b: { name: { bold: true } } }
  const cells = [{ taskId: 'a', col: 'name' as const }, { taskId: 'b', col: 'name' as const }]
  const after = updateCellTextStyles(before, cells, { bold: true })
  assert.deepEqual(after.a.name, { color: '#ff0000', bold: true })
  assert.deepEqual(after.a.end_date, before.a.end_date)
  assert.deepEqual(before.a.name, { color: '#ff0000' })
  assert.deepEqual(updateCellTextStyles(after, cells, null), { a: { end_date: { strike: true } } })
  const concurrent = { ...after, c: { name: { strike: true } } }
  assert.deepEqual(changedValues(concurrent, after, before), { ...before, c: concurrent.c })
})
