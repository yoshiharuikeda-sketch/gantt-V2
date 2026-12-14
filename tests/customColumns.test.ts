import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  MAX_CUSTOM_COLUMNS,
  MAX_CUSTOM_COLUMN_NAME_LENGTH,
  MAX_CUSTOM_FIELD_VALUE_LENGTH,
  addCustomColumn,
  getColumnLabel,
  isCustomColKey,
  readCustomColumns,
  readTaskCustomFields,
  removeCustomColumn,
  renameCustomColumn,
  updateTaskCustomField,
} from '../src/lib/utils/customColumns.ts'
import { reconcileVisibleCustomColumns } from '../src/lib/utils/columnPreferences.ts'
import { buildEmptyTaskPaste } from '../src/lib/utils/taskClipboard.ts'
import { validCellColumn } from '../src/lib/utils/cellTextStyle.ts'

test('addCustomColumn, renameCustomColumn, removeCustomColumn enforce limit of 3 columns', () => {
  const one = addCustomColumn([], '  発注先  ')
  const two = addCustomColumn(one, '分類')
  const three = addCustomColumn(two, 'x'.repeat(60))

  assert.equal(three.length, MAX_CUSTOM_COLUMNS)
  assert.equal(three[0].name, '発注先')
  assert.equal(three[2].name.length, MAX_CUSTOM_COLUMN_NAME_LENGTH)
  assert.ok(isCustomColKey(three[0].key))
  assert.notEqual(three[0].key, three[1].key)

  assert.throws(() => addCustomColumn(three, '4つ目'))
  assert.throws(() => addCustomColumn(one, '   '))

  const renamed = renameCustomColumn(three, three[1].key, '工程分類')
  assert.equal(renamed[1].name, '工程分類')

  const removed = removeCustomColumn(renamed, renamed[0].key)
  assert.equal(removed.length, 2)
  assert.equal(removed.some(col => col.key === renamed[0].key), false)
})

test('readCustomColumns deduplicates and caps invalid or excess entries', () => {
  const parsed = readCustomColumns([
    null,
    { key: 'invalid', name: 'NG' },
    { key: 'custom_a1', name: '  最初 ' },
    { key: 'custom_a1', name: '重複' },
    { key: 'custom_b2', name: '   ' },
    { key: 'custom_c3', name: '2番目' },
    { key: 'custom_d4', name: '3番目' },
    { key: 'custom_e5', name: '4番目' },
  ])
  assert.deepEqual(parsed, [
    { key: 'custom_a1', name: '最初' },
    { key: 'custom_c3', name: '2番目' },
    { key: 'custom_d4', name: '3番目' },
  ])
})

test('readTaskCustomFields and updateTaskCustomField store, trim, and remove custom values cleanly', () => {
  const initial = readTaskCustomFields({
    custom_a1: '発注済',
    bad_key: 'ignored',
    custom_empty: '',
    custom_num: 123,
  })
  assert.deepEqual(initial, { custom_a1: '発注済' })

  const updated = updateTaskCustomField(initial, 'custom_b2', 'y'.repeat(1200))
  assert.equal(updated.custom_a1, '発注済')
  assert.equal(updated.custom_b2.length, MAX_CUSTOM_FIELD_VALUE_LENGTH)

  const cleared = updateTaskCustomField(updated, 'custom_a1', '')
  assert.equal('custom_a1' in cleared, false)
  assert.equal(cleared.custom_b2.length, MAX_CUSTOM_FIELD_VALUE_LENGTH)
})

test('getColumnLabel and validCellColumn support custom column keys', () => {
  const customColumns = [{ key: 'custom_a1' as const, name: '工事区分' }]
  assert.equal(getColumnLabel('custom_a1', 'ja', customColumns), '工事区分')
  assert.equal(getColumnLabel('name', 'en', customColumns), 'Task Name')
  assert.equal(validCellColumn('custom_a1'), true)
  assert.equal(validCellColumn('unknown_col'), false)
})

test('reconcileVisibleCustomColumns auto-shows newly created columns and keeps user-hidden columns hidden', () => {
  const colA = { key: 'custom_a1' as const, name: 'A' }
  const colB = { key: 'custom_b2' as const, name: 'B' }

  const first = reconcileVisibleCustomColumns(['name', 'status'], [colA], [])
  assert.deepEqual(first, {
    columns: ['name', 'status', 'custom_a1'],
    knownCustomKeys: ['custom_a1'],
    changed: true,
  })

  // User hid custom_a1; colB is newly created
  const second = reconcileVisibleCustomColumns(['name', 'status'], [colA, colB], ['custom_a1'])
  assert.deepEqual(second, {
    columns: ['name', 'status', 'custom_b2'],
    knownCustomKeys: ['custom_a1', 'custom_b2'],
    changed: true,
  })

  // colB was deleted from the project
  const third = reconcileVisibleCustomColumns(second.columns, [colA], ['custom_a1', 'custom_b2'])
  assert.deepEqual(third, {
    columns: ['name', 'status'],
    knownCustomKeys: ['custom_a1'],
    changed: true,
  })
})

test('buildEmptyTaskPaste populates custom_fields across columns', () => {
  const rows = buildEmptyTaskPaste(
    '基礎工事\t区分A\t備考1',
    'project-1',
    'phase-1',
    5,
    ['name', 'custom_a1', 'custom_b2'],
  )
  assert.equal(rows.length, 1)
  assert.equal(rows[0].name, '基礎工事')
  assert.deepEqual(rows[0].custom_fields, { custom_a1: '区分A', custom_b2: '備考1' })
})
