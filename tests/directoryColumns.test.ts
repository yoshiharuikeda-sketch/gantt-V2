import assert from 'node:assert/strict'
import test from 'node:test'
import { DIRECTORY_COLUMNS, readHiddenDirectoryColumns } from '../src/lib/utils/directoryColumns.ts'

test('a new account defaults to all columns without changing the supplied data', () => {
  for (const value of [undefined, null, {}, 'employee_number']) assert.deepEqual(readHiddenDirectoryColumns(value), [])
  const saved = ['employee_number', 'name_kana']
  assert.deepEqual(readHiddenDirectoryColumns(saved), saved)
  assert.deepEqual(saved, ['employee_number', 'name_kana'])
})
test('unknown and duplicate saved column keys are ignored', () => {
  assert.deepEqual(readHiddenDirectoryColumns(['employee_number', 'unknown', 'employee_number', null]), ['employee_number'])
})
test('invalid preferences cannot hide the entire table', () => {
  assert.deepEqual(readHiddenDirectoryColumns(DIRECTORY_COLUMNS.map(column => column.key)), [])
})
test('preferences for one user do not mutate another user defaults', () => {
  const first = readHiddenDirectoryColumns(['name_kana', 'employee_category'])
  const second = readHiddenDirectoryColumns(undefined)
  first.push('employee_number')
  assert.deepEqual(second, [])
})
