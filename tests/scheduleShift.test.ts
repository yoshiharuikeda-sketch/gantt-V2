import test from 'node:test'
import assert from 'node:assert/strict'
import { isScheduleAnchor, planScheduleShift } from '../src/lib/utils/scheduleShift.ts'
import { readBarPreferences } from '../src/lib/utils/barAppearance.ts'

const row = (id: string, start_date: string | null, end_date = start_date, patch = {}) => ({ id, parent_task_id: null,
  start_date, end_date, status: 'not_started', progress: 0, ...patch })
const rows = [row('anchor', '2028-02-29'), row('before', '2028-02-01', '2028-03-10'),
  row('same', '2028-02-29', '2028-03-05'), row('after', '2028-03-10', '2028-04-15'),
  row('complete', '2028-03-01', '2028-03-03', { status: 'completed' }),
  row('progress', '2028-03-02', '2028-03-04', { progress: 100 }), row('undated', null),
  row('end-only', null, '2028-03-05'), row('start-only', '2028-03-05', null),
  row('group', '2028-01-01', '2028-04-15'), row('child', '2028-03-12', '2028-03-13', { parent_task_id: 'group' })]

test('entire schedule moves by the anchor delta, preserving durations, parents and unset ends', () => {
  const before = structuredClone(rows)
  const plan = planScheduleShift(rows, 'anchor', '2028-03-31', { scope: 'all', includeCompleted: true })
  assert.equal(plan.delta, 31)
  assert.equal(plan.changes.length, 9)
  assert.deepEqual(plan.changes.find(row => row.id === 'anchor'), { id: 'anchor', start_date: '2028-03-31', end_date: '2028-03-31' })
  assert.deepEqual(plan.changes.find(row => row.id === 'end-only'), { id: 'end-only', start_date: null, end_date: '2028-04-05' })
  assert.equal(plan.changes.find(row => row.id === 'start-only')?.end_date, null)
  assert.ok(!plan.changes.some(row => row.id === 'group' || row.id === 'undated'))
  assert.deepEqual(rows, before)
})

test('from-anchor uses original start dates, includes the same day and excludes overlapping earlier tasks', () => {
  const plan = planScheduleShift(rows, 'anchor', '2028-02-01', { scope: 'from-anchor', includeCompleted: false })
  assert.equal(plan.delta, -28)
  assert.equal(plan.excludedCompleted, 2)
  assert.ok(!plan.changes.some(row => ['before', 'complete', 'progress'].includes(row.id)))
  assert.ok(plan.changes.some(row => row.id === 'same'))
  assert.ok(plan.changes.some(row => row.id === 'end-only'))
  assert.equal(plan.changes.find(row => row.id === 'anchor')?.start_date, '2028-02-01')
})

test('the anchor always moves even if completed; zero delta makes no changes', () => {
  const tasks = [row('anchor', '2026-12-31', undefined, { status: 'completed' })]
  assert.equal(planScheduleShift(tasks, 'anchor', '2027-01-01', { scope: 'all', includeCompleted: false }).changes.length, 1)
  assert.equal(planScheduleShift(tasks, 'anchor', '2026-12-31', { scope: 'all', includeCompleted: true }).changes.length, 0)
})

test('invalid, removed, non-milestone and parent anchors are rejected, including invalid targets and overflow', () => {
  assert.ok(!isScheduleAnchor(rows, 'before'))
  assert.ok(!isScheduleAnchor([row('group', '2028-02-29'), row('child', null, null, { parent_task_id: 'group' })], 'group'))
  for (const [anchor, date] of [['missing', '2028-03-01'], ['before', '2028-03-01'], ['anchor', '2028-02-30'], ['anchor', '']]) {
    assert.throws(() => planScheduleShift(rows, anchor, date, { scope: 'all', includeCompleted: true }))
  }
  assert.throws(() => planScheduleShift([row('anchor', '9999-12-30'), row('last', '9999-12-31')], 'anchor', '9999-12-31', { scope: 'all', includeCompleted: true }))
})

test('schedule anchor survives preference storage and invalid values are discarded', () => {
  assert.equal(readBarPreferences(JSON.parse(JSON.stringify({ scheduleAnchorTaskId: 'anchor' }))).scheduleAnchorTaskId, 'anchor')
  assert.equal(readBarPreferences({ scheduleAnchorTaskId: null }).scheduleAnchorTaskId, null)
  for (const value of [42, {}, '', 'x'.repeat(101)]) assert.equal(readBarPreferences({ scheduleAnchorTaskId: value }).scheduleAnchorTaskId, undefined)
})

test('working-mode tasks preserve working days when shifted across weekends', () => {
  // Anchor on Wed 2026-06-03, working task Thu 2026-06-04 .. Fri 2026-06-05 (2wd)
  // Shifting anchor +2 days -> Thu..Fri shifts to Sat 6/6 (snapped to Mon 6/8..Tue 6/9)
  const workingRows = [
    row('anchor', '2026-06-03'),
    row('cal', '2026-06-04', '2026-06-05', { duration_mode: 'calendar' }),
    row('work', '2026-06-04', '2026-06-05', { duration_mode: 'working' }),
  ]
  const plan = planScheduleShift(workingRows, 'anchor', '2026-06-05', { scope: 'all', includeCompleted: true })
  assert.deepEqual(plan.changes.find(c => c.id === 'cal'), { id: 'cal', start_date: '2026-06-06', end_date: '2026-06-07' })
  assert.deepEqual(plan.changes.find(c => c.id === 'work'), { id: 'work', start_date: '2026-06-08', end_date: '2026-06-09' })
})
