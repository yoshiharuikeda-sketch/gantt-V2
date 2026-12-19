import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_CALENDAR_STYLE } from '../src/lib/utils/calendarStyle.ts'
import {
  EMPTY_FILTER_TOKEN,
  EMPTY_SHEET_FILTER_STATE,
  applySheetFilters,
  createSheetFilterContext,
  getSheetColumnFilterOptions,
  hasActiveSheetFilters,
  parseStoredSheetFilters,
} from '../src/lib/utils/sheetFilter.ts'
import type { MemberWithProfile, ProjectVendorCompany, Task } from '../src/types/index.ts'

function makeTask(overrides: Partial<Task> & Pick<Task, 'id' | 'name'>): Task {
  return {
    project_id: 'p1',
    phase_id: null,
    parent_task_id: null,
    description: null,
    assignee_id: null,
    assigned_company_id: null,
    vendor_id: null,
    start_date: null,
    end_date: null,
    progress: 0,
    delay_days: null,
    duration_mode: 'calendar',
    status: 'not_started',
    display_order: 1,
    dependencies: [],
    version: 1,
    updated_by: null,
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-10T00:00:00Z',
    ...overrides,
  }
}

const companies: ProjectVendorCompany[] = [
  { id: 'comp-a', project_id: 'p1', name: '協力A社', view_task_ids: null, created_at: '2026-12-01T00:00:00Z' },
]

const members: MemberWithProfile[] = [
  {
    id: 'm1',
    project_id: 'p1',
    user_id: 'user-1',
    role: 'editor',
    vendor_phase_ids: null,
    invited_by: null,
    joined_at: '2026-12-01T00:00:00Z',
    profiles: {
      id: 'user-1',
      email: 'tanaka@example.com',
      display_name: '田中太郎',
      avatar_url: null,
      vendor_company_name: null,
      vendor_contact_info: null,
      created_at: '2026-12-01T00:00:00Z',
    },
  },
]

const sampleTasks: Task[] = [
  makeTask({
    id: 'phase-1',
    name: '設計フェーズ',
    status: 'in_progress',
    assigned_company_id: 'comp-a',
    start_date: '2026-12-01',
    end_date: '2026-12-10',
    progress: 50,
    delay_days: 2,
  }),
  makeTask({
    id: 'task-1',
    parent_task_id: 'phase-1',
    name: '基本設計',
    status: 'in_progress',
    assignee_id: 'user-1',
    start_date: '2026-12-01',
    end_date: '2026-12-05',
    duration_mode: 'working',
    progress: 40,
    delay_days: -1,
    custom_fields: { custom_1: '優先高' },
  }),
  makeTask({
    id: 'task-2',
    parent_task_id: 'phase-1',
    name: '詳細設計',
    status: 'completed',
    start_date: '2026-12-06',
    end_date: '2026-12-10',
    progress: 100,
    delay_days: 0,
    custom_fields: { custom_1: '通常' },
  }),
  makeTask({
    id: 'task-3',
    name: '単独確認',
    status: 'blocked',
    delay_days: 5,
  }),
]

test('parseStoredSheetFilters safely parses valid JSON and falls back on corrupt input', () => {
  assert.deepEqual(parseStoredSheetFilters(null), EMPTY_SHEET_FILTER_STATE)
  assert.deepEqual(parseStoredSheetFilters('{broken'), EMPTY_SHEET_FILTER_STATE)
  assert.deepEqual(
    parseStoredSheetFilters(JSON.stringify({ query: '設計', columns: { status: ['in_progress', 123] } })),
    { query: '設計', columns: { status: ['in_progress'] } },
  )
})

test('applySheetFilters filters by column values, inherited vendor, and keyword query', () => {
  const ctx = createSheetFilterContext({
    allTasks: sampleTasks,
    vendorCompanies: companies,
    members,
    calendarStyle: DEFAULT_CALENDAR_STYLE,
    locale: 'ja',
  })

  // Status filter
  const inProgress = applySheetFilters(
    sampleTasks,
    { query: '', columns: { status: ['in_progress'] } },
    ctx,
  )
  assert.deepEqual(inProgress.map(t => t.id), ['phase-1', 'task-1'])

  // Vendor column: task-2 inherits comp-a from phase-1, whereas task-1 stops inheritance because assignee_id is set
  const compATasks = applySheetFilters(
    sampleTasks,
    { query: '', columns: { vendor: ['company:comp-a'] } },
    ctx,
  )
  assert.deepEqual(compATasks.map(t => t.id), ['phase-1', 'task-2'])

  // Keyword query across custom columns and assignees
  const byAssignee = applySheetFilters(sampleTasks, { query: '田中', columns: {} }, ctx)
  assert.deepEqual(byAssignee.map(t => t.id), ['task-1'])

  const byCustom = applySheetFilters(sampleTasks, { query: '優先高', columns: {} }, ctx)
  assert.deepEqual(byCustom.map(t => t.id), ['task-1'])

  // Delay filter treats phase-1 (which has children) as blank rather than numeric 2
  const blankDelay = applySheetFilters(
    sampleTasks,
    { query: '', columns: { delay_days: [EMPTY_FILTER_TOKEN] } },
    ctx,
  )
  assert.deepEqual(blankDelay.map(t => t.id), ['phase-1'])
})

test('getSheetColumnFilterOptions orders values cleanly and respects other active filters', () => {
  const ctx = createSheetFilterContext({
    allTasks: sampleTasks,
    vendorCompanies: companies,
    members,
    calendarStyle: DEFAULT_CALENDAR_STYLE,
    locale: 'ja',
  })

  const statusOptions = getSheetColumnFilterOptions(sampleTasks, 'status', EMPTY_SHEET_FILTER_STATE, ctx)
  assert.deepEqual(
    statusOptions.map(opt => [opt.value, opt.count]),
    [
      ['in_progress', 2],
      ['completed', 1],
      ['blocked', 1],
    ],
  )

  const delayOptions = getSheetColumnFilterOptions(sampleTasks, 'delay_days', EMPTY_SHEET_FILTER_STATE, ctx)
  assert.deepEqual(
    delayOptions.map(opt => opt.label),
    ['-1', '0', '+5', '(空白)'],
  )

  // Filtering status=['completed'] narrows phase_id options to tasks that are completed
  const phaseOptionsWhenCompleted = getSheetColumnFilterOptions(
    sampleTasks,
    'phase_id',
    { query: '', columns: { status: ['completed'] } },
    ctx,
  )
  assert.deepEqual(phaseOptionsWhenCompleted.map(opt => [opt.label, opt.count]), [['設計フェーズ', 1]])

  // Hidden columns do not count as active filters when visibleColumns is supplied
  assert.equal(
    hasActiveSheetFilters({ query: '', columns: { custom_1: ['優先高'] } }, ['name', 'status']),
    false,
  )
  assert.equal(
    hasActiveSheetFilters({ query: '', columns: { custom_1: ['優先高'] } }, ['name', 'custom_1']),
    true,
  )
})
