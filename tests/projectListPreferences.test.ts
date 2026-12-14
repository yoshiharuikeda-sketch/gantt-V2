import { test } from 'node:test'
import assert from 'node:assert/strict'
import { emptyOrganization } from '../src/lib/utils/dashboardOrganization.ts'
import {
  filterAndSortProjects,
  readProjectListDensity,
  readProjectListSortKey,
  readProjectListViewMode,
} from '../src/lib/utils/projectListPreferences.ts'

test('project list preference parsers normalize invalid values safely', () => {
  assert.equal(readProjectListDensity('compact'), 'compact')
  assert.equal(readProjectListDensity('balanced'), 'balanced')
  assert.equal(readProjectListDensity('invalid'), 'balanced')
  assert.equal(readProjectListDensity(null), 'balanced')

  assert.equal(readProjectListViewMode('list'), 'list')
  assert.equal(readProjectListViewMode('card'), 'card')
  assert.equal(readProjectListViewMode('table'), 'card')

  assert.equal(readProjectListSortKey('number'), 'number')
  assert.equal(readProjectListSortKey('name'), 'name')
  assert.equal(readProjectListSortKey('updated'), 'updated')
  assert.equal(readProjectListSortKey('other'), 'updated')
})

test('filterAndSortProjects combines status, label, keyword search, and sorting', () => {
  const organization = {
    ...emptyOrganization(),
    archivedProjectIds: ['p3'],
    labels: [{ id: 'est', name: '見積' }, { id: 'jez', name: 'JEZ' }],
    assignments: [
      { projectId: 'p1', folderId: null, labelIds: ['est', 'jez'] },
      { projectId: 'p2', folderId: null, labelIds: ['jez'] },
      { projectId: 'p3', folderId: null, labelIds: ['est'] },
    ],
  }
  const rows = [
    { id: 'p1', name: 'Beta Line', status: 'active', project_number: 'JET048', client_name: 'Yieh Phui', updated_at: '2026-12-10T00:00:00Z' },
    { id: 'p2', name: 'Alpha Line', status: 'active', project_number: 'JET005', client_name: 'CSC Steel', updated_at: '2026-12-11T00:00:00Z' },
    { id: 'p3', name: 'Archived Job', status: 'completed', project_number: 'JET001', client_name: 'POSCO', updated_at: '2026-12-12T00:00:00Z' },
    { id: 'p4', name: 'No Number Job', status: 'active', project_number: null, client_name: null, updated_at: '2026-12-09T00:00:00Z' },
  ]

  // Active default sorted by updated_at desc
  assert.deepEqual(
    filterAndSortProjects(rows, organization, { status: 'active', labelId: null, query: '', sort: 'updated' }).map(r => r.id),
    ['p2', 'p1', 'p4'],
  )

  // Status + label combined
  assert.deepEqual(
    filterAndSortProjects(rows, organization, { status: 'active', labelId: 'est', query: '', sort: 'updated' }).map(r => r.id),
    ['p1'],
  )

  // Archived + label
  assert.deepEqual(
    filterAndSortProjects(rows, organization, { status: 'archived', labelId: 'est', query: '', sort: 'updated' }).map(r => r.id),
    ['p3'],
  )

  // Search by client name or project number (case-insensitive)
  assert.deepEqual(
    filterAndSortProjects(rows, organization, { status: 'all', labelId: null, query: 'csc', sort: 'updated' }).map(r => r.id),
    ['p2'],
  )
  assert.deepEqual(
    filterAndSortProjects(rows, organization, { status: 'all', labelId: null, query: 'jet048', sort: 'updated' }).map(r => r.id),
    ['p1'],
  )

  // Sort by project_number (numeric order, null last)
  assert.deepEqual(
    filterAndSortProjects(rows, organization, { status: 'all', labelId: null, query: '', sort: 'number' }).map(r => r.id),
    ['p3', 'p2', 'p1', 'p4'],
  )

  // Sort by name
  assert.deepEqual(
    filterAndSortProjects(rows, organization, { status: 'all', labelId: null, query: '', sort: 'name' }).map(r => r.id),
    ['p2', 'p3', 'p1', 'p4'],
  )
})
