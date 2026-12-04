import assert from 'node:assert/strict'
import test from 'node:test'
import {
  DIRECTORY_COLUMNS,
  columnsForDirectoryKind,
  getVisibleDirectoryColumns,
  matchesDirectoryQuery,
  readHiddenDirectoryColumns,
} from '../src/lib/utils/directoryColumns.ts'

test('a new account defaults to all columns without changing the supplied data', () => {
  for (const value of [undefined, null, {}, 'employee_number']) assert.deepEqual(readHiddenDirectoryColumns(value), [])
  const saved = ['employee_number', 'name_kana']
  assert.deepEqual(readHiddenDirectoryColumns(saved), saved)
  assert.deepEqual(saved, ['employee_number', 'name_kana'])
})
test('unknown, removed, and duplicate saved column keys are ignored', () => {
  assert.deepEqual(readHiddenDirectoryColumns(['employee_number', 'active', 'kind', 'unknown', 'employee_number', null]), ['employee_number'])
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
test('internal and external tabs expose only relevant columns without status or kind', () => {
  const internalKeys = columnsForDirectoryKind('internal').map(column => column.key)
  const externalKeys = columnsForDirectoryKind('external').map(column => column.key)
  assert.equal(internalKeys.includes('active' as never), false)
  assert.equal(internalKeys.includes('kind' as never), false)
  assert.deepEqual(externalKeys, ['name', 'company_name', 'primary_department', 'email', 'actions'])
  assert.deepEqual(
    getVisibleDirectoryColumns('external', externalKeys).map(column => column.key),
    externalKeys,
  )
})
test('directory search matches department, name, kana, email, company, and multi-term queries', () => {
  const contact = {
    name: '山田太郎',
    name_kana: 'ヤマダタロウ',
    primary_department: '第一設計部',
    email: 'taro@example.com',
    company_name: 'サンプル建設',
  }
  assert.equal(matchesDirectoryQuery(contact, ''), true)
  assert.equal(matchesDirectoryQuery(contact, '設計部'), true)
  assert.equal(matchesDirectoryQuery(contact, '第一設計部　山田'), true)
  assert.equal(matchesDirectoryQuery(contact, 'ヤマダ サンプル'), true)
  assert.equal(matchesDirectoryQuery(contact, 'TARO@EXAMPLE.COM'), true)
  assert.equal(matchesDirectoryQuery(contact, '営業部'), false)
})
