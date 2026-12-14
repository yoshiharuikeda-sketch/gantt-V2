import test from 'node:test'
import assert from 'node:assert/strict'
import { phaseDelayValue, phaseProgressTasks, phaseProgressValue, planPhaseDelay, planPhaseProgress } from '../src/lib/utils/phaseProgress.ts'
import type { Task } from '../src/types/database.ts'
const task = (id: string, patch: Partial<Task> = {}): Task => ({ id, project_id: 'p', parent_task_id: 'phase', phase_id: null, name: id, description: null, assignee_id: null, vendor_id: null, start_date: '2026-12-01', end_date: '2026-12-05', progress: 0, status: 'not_started', display_order: 0, dependencies: [], version: 1, updated_by: null, created_at: '', updated_at: '', ...patch })
const phase = task('phase', { parent_task_id: null, start_date: null, end_date: null })
const now = new Date('2026-12-14T00:00:00Z')
test('70 percent allocates equal durations as 100 and 40, recalculating each delay once', () => {
  const rows = [phase, task('b', { display_order: 2 }), task('a', { display_order: 1 })]
  const changes = planPhaseProgress(rows, 'phase', 70, now)
  assert.deepEqual(changes.map(t => [t.id, t.progress, t.delay_days]), [['a', 100, 9], ['b', 40, 12]])
  assert.ok(changes.every(t => t.progress_reported_at === now.toISOString()))
  const next = rows.map(t => ({ ...t, ...changes.find(c => c.id === t.id) }))
  assert.equal(phaseProgressValue(next, 'phase'), 70)
  assert.equal(phaseProgressValue(rows, 'phase'), 0)
})
test('durations are inclusive, nested phases are not counted twice and side tasks are excluded', () => {
  const rows = [phase, task('group', { start_date: null, parent_task_id: 'phase' }), task('a', { parent_task_id: 'group', end_date: '2026-12-02' }), task('b', { display_order: 2, end_date: '2026-12-08' }), task('side', { is_side_task: true, start_date: null })]
  assert.deepEqual(planPhaseProgress(rows, 'phase', 60, now).map(t => [t.id, t.progress]), [['a', 100], ['b', 50]])
  assert.deepEqual(planPhaseProgress(rows, 'phase', 0, now).map(t => t.progress), [0, 0])
  assert.deepEqual(planPhaseProgress(rows, 'phase', 100, now).map(t => t.progress), [100, 100])
})
test('missing or reversed dates, side-only phases and malformed inputs cannot produce partial allocations', () => {
  for (const child of [task('a', { end_date: null }), task('a', { end_date: '2026-11-30' }), task('a', { is_side_task: true })]) {
    assert.equal(phaseProgressValue([phase, child], 'phase'), null)
    assert.throws(() => planPhaseProgress([phase, child], 'phase', 70, now))
  }
  for (const value of [-1, 101, NaN, 3.5]) assert.throws(() => planPhaseProgress([phase, task('a')], 'phase', value))
  assert.deepEqual(phaseProgressTasks([phase, task('other', { project_id: 'elsewhere' })], 'phase'), [])
})
test('aggregate reflects independent child edits and integer rounding', () => {
  assert.equal(phaseProgressValue([phase, task('a', { progress: 100 }), task('b', { progress: 20 })], 'phase'), 60)
  assert.deepEqual(planPhaseProgress([phase, task('a', { end_date: '2026-12-03' }), task('b', { display_order: 1, end_date: '2026-12-03' })], 'phase', 70, now).map(t => t.progress), [100, 40])
})

test('all percentages keep a phase within one rounding point and do not change dates or statuses', () => {
  const rows = [phase, task('a', { end_date: '2026-12-03' }), task('b', { display_order: 1, end_date: '2026-12-09' }), task('c', { display_order: 2, end_date: '2026-12-02' })]
  for (let progress = 0; progress <= 100; progress++) {
    const changes = planPhaseProgress(rows, 'phase', progress, now)
    const next = rows.map(row => ({ ...row, ...changes.find(change => change.id === row.id) }))
    assert.ok(Math.abs(phaseProgressValue(next, 'phase')! - progress) <= 1)
    assert.ok(changes.every(change => change.progress >= 0 && change.progress <= 100))
    assert.deepEqual(next.map(t => [t.start_date, t.end_date, t.status]), rows.map(t => [t.start_date, t.end_date, t.status]))
  }
})


test('phase delay converts to completed duration before sequential allocation and aggregates back', () => {
  const rows = [phase, task('a'), task('b', { display_order: 1, start_date: '2026-12-06', end_date: '2026-12-10' })]
  const changes = planPhaseDelay(rows, 'phase', 7, now)
  assert.deepEqual(changes.map(t => [t.id, t.progress, t.delay_days]), [['a', 100, 9], ['b', 40, 7]])
  const next = rows.map(t => ({ ...t, ...changes.find(c => c.id === t.id) }))
  assert.equal(phaseProgressValue(next, 'phase'), 70)
  assert.equal(phaseDelayValue(next, 'phase'), 7)
  const fromProgress = planPhaseProgress(rows, 'phase', 70, now)
  assert.deepEqual(changes, fromProgress)
})
test('zero delay, early reports, clamped endpoints and fractional durations use the same distribution', () => {
  const rows = [phase, task('a'), task('b', { display_order: 1, start_date: '2026-12-06', end_date: '2026-12-10' })]
  const earlier = new Date('2026-12-05T00:00:00Z')
  assert.deepEqual(planPhaseDelay(rows, 'phase', 0, earlier).map(t => t.progress), [100, 0])
  assert.deepEqual(planPhaseDelay(rows, 'phase', -2, earlier).map(t => t.progress), [100, 40])
  assert.deepEqual(planPhaseDelay(rows, 'phase', 100, now).map(t => t.progress), [0, 0])
  assert.deepEqual(planPhaseDelay(rows, 'phase', -100, now).map(t => t.progress), [100, 100])
  assert.throws(() => planPhaseDelay(rows, 'phase', 0.1, now))
  assert.throws(() => planPhaseDelay(rows, 'phase', Infinity, now))
  assert.throws(() => planPhaseDelay([phase, task('a', { start_date: null })], 'phase', 2, now))
})
test('delay clearing preserves progress, removes report time and never edits side tasks', () => {
  const rows = [phase, task('a', { progress: 65, delay_days: 4, progress_reported_at: now.toISOString() }), task('side', { is_side_task: true })]
  const changes = planPhaseDelay(rows, 'phase', null, now)
  assert.deepEqual(changes, [{ id: 'a', version: 1, delay_days: null, progress_reported_at: null }])
  const next = rows.map(t => ({ ...t, ...changes.find(c => c.id === t.id) }))
  assert.equal(phaseProgressValue(next, 'phase'), 65)
  assert.equal(phaseDelayValue(next, 'phase'), null)
  assert.equal(phaseDelayValue([phase, task('a')], 'phase'), null)
})

test('future Servo Valve phase shows zero delay at zero progress and permits genuine early progress', () => {
  const rows = [phase, task('a', { start_date: '2027-01-15', end_date: '2027-01-19', delay_days: -31, progress_reported_at: now.toISOString() }), task('b', { display_order: 1, start_date: '2027-01-20', end_date: '2027-01-24' })]
  assert.equal(phaseProgressValue(rows, 'phase'), 0)
  assert.equal(phaseDelayValue(rows, 'phase'), 0)
  assert.deepEqual(planPhaseProgress(rows, 'phase', 0, now).map(row => [row.progress, row.delay_days]), [[0, 0], [0, 0]])
  assert.deepEqual(planPhaseDelay(rows, 'phase', 0, now).map(row => [row.progress, row.delay_days]), [[0, 0], [0, 0]])
  const changes = planPhaseDelay(rows, 'phase', -7, now)
  assert.deepEqual(changes.map(row => row.progress), [100, 40])
  const next = rows.map(row => ({ ...row, ...changes.find(change => change.id === row.id) }))
  assert.equal(phaseDelayValue(next, 'phase'), -7)
  assert.equal(phaseProgressValue(next, 'phase'), 70)
})
