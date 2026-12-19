import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_VISIBLE_COLUMNS,
  normalizeVisibleColumns,
  parseStoredColumnPreferences,
  reorderVisibleColumns,
  toggleVisibleColumn,
} from '../src/lib/utils/columnPreferences.ts'

test('normalizeVisibleColumns keeps name first, deduplicates, and ignores unknown keys', () => {
  assert.deepEqual(
    normalizeVisibleColumns(['status', 'name', 'unknown_col', 'status', 'vendor']),
    ['name', 'status', 'vendor'],
  )
  assert.deepEqual(normalizeVisibleColumns([]), ['name'])
})

test('toggleVisibleColumn hides and shows non-name columns while keeping name fixed', () => {
  const hiddenStatus = toggleVisibleColumn(DEFAULT_VISIBLE_COLUMNS, 'status', false)
  assert.equal(hiddenStatus.includes('status'), false)
  assert.equal(hiddenStatus[0], 'name')

  // Cannot hide the name column
  const cannotHideName = toggleVisibleColumn(hiddenStatus, 'name', false)
  assert.deepEqual(cannotHideName, hiddenStatus)

  // Re-showing restores the column without duplicates
  const restored = toggleVisibleColumn(hiddenStatus, 'status', true)
  assert.equal(restored.filter(c => c === 'status').length, 1)
})

test('reorderVisibleColumns moves columns cleanly while keeping name fixed at index 0', () => {
  const base = ['name', 'phase_id', 'status', 'start_date', 'end_date'] as const
  assert.deepEqual(
    reorderVisibleColumns(base, 'end_date', 'phase_id'),
    ['name', 'end_date', 'phase_id', 'status', 'start_date'],
  )
  assert.deepEqual(
    reorderVisibleColumns(base, 'phase_id', 'start_date'),
    ['name', 'status', 'start_date', 'phase_id', 'end_date'],
  )
  // Moving name or dropping onto name is a no-op
  assert.deepEqual(reorderVisibleColumns(base, 'name', 'status'), [...base])
  assert.deepEqual(reorderVisibleColumns(base, 'status', 'name'), [...base])
})

test('parseStoredColumnPreferences restores saved order and WBS setting safely', () => {
  const parsed = parseStoredColumnPreferences(
    JSON.stringify({ columns: ['name', 'end_date', 'status'], showWbs: false, aligned: true, durationSingleAligned: true }),
  )
  assert.deepEqual(parsed, {
    columns: ['name', 'end_date', 'status'],
    showWbs: false,
    knownCustomKeys: [],
    needsMigration: false,
  })
  const migratedDuration = parseStoredColumnPreferences(
    JSON.stringify({ columns: ['name', 'end_date', 'duration_w', 'duration_c', 'status'], showWbs: true, aligned: true, durationAligned: true }),
  )
  assert.deepEqual(migratedDuration, {
    columns: ['name', 'end_date', 'duration', 'status'],
    showWbs: true,
    knownCustomKeys: [],
    needsMigration: true,
  })
  assert.equal(parseStoredColumnPreferences('{broken'), null)
  assert.equal(parseStoredColumnPreferences(null), null)
})
