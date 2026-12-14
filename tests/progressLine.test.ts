import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildProgressLineVertices, ganttRowProgressTarget, taskProgressOffset } from '../src/lib/utils/progressLine.ts'
import type { Task } from '../src/types/database.ts'

test('progress positions include both date endpoints and keep completed tasks on the today line', () => {
  const task = { start_date: '2026-11-01', end_date: '2026-11-10', progress: 50, status: 'in_progress' }
  assert.equal(taskProgressOffset(task), 5)
  assert.equal(taskProgressOffset({ ...task, progress: 0, status: 'not_started' }), 0)
  assert.equal(taskProgressOffset({ ...task, progress: -10, status: 'not_started' }), 0)
  assert.equal(taskProgressOffset({ ...task, end_date: task.start_date }), 0.5)
  assert.equal(taskProgressOffset({ ...task, progress: 100 }), null)
  assert.equal(taskProgressOffset({ ...task, progress: 110 }), null)
  assert.equal(taskProgressOffset({ ...task, progress: 50, status: 'completed' }), null)
})

test('missing or invalid task dates do not produce a progress point', () => {
  for (const patch of [{ start_date: null }, { end_date: null }, { end_date: '2026-10-31' }, { start_date: 'bad' }, { progress: NaN }]) {
    assert.equal(taskProgressOffset({ start_date: '2026-11-01', end_date: '2026-11-10', progress: 50, ...patch }), null)
  }
})

test('future zero-progress and completed tasks stay on the today line while active tasks plot bar progress', () => {
  const task = { start_date: '2026-11-17', end_date: '2026-11-26', progress: 0, status: 'not_started' }
  const today = '2026-11-16'
  assert.equal(taskProgressOffset(task, today), null)
  assert.equal(taskProgressOffset({ ...task, progress: 50, status: 'in_progress' }, today), 5)
  assert.equal(taskProgressOffset({ ...task, progress: 100, status: 'completed' }, today), null)
  assert.equal(taskProgressOffset({ ...task, progress: 80, status: 'completed' }, today), null)
  assert.equal(taskProgressOffset(task, '2026-11-17'), 0)
  assert.equal(taskProgressOffset(task, '2026-11-18'), 0)
})

test('ganttRowProgressTarget plots collapsed phases using phaseProgressValue while excluding expanded, completed, and future 0% phases', () => {
  const baseTask = (id: string, patch: Partial<Task> = {}): Task => ({
    id, project_id: 'p1', phase_id: null, parent_task_id: null, name: id, description: null,
    assignee_id: null, vendor_id: null, start_date: null, end_date: null, progress: 0,
    delay_days: null, progress_reported_at: null, status: 'not_started', display_order: 0,
    dependencies: [], version: 1, updated_by: null, created_at: '', updated_at: '', ...patch,
  })
  const today = '2026-12-14'
  const phase = baseTask('phase', { start_date: '2027-01-15', end_date: '2027-03-15', status: 'in_progress' })
  const child = baseTask('child', {
    parent_task_id: 'phase',
    start_date: '2027-01-15',
    end_date: '2027-03-15',
    progress: 40,
    status: 'in_progress',
    display_order: 1,
  })
  const futureZeroChild = baseTask('future-zero', {
    parent_task_id: 'phase-future',
    start_date: '2027-01-15',
    end_date: '2027-02-13',
    progress: 0,
    status: 'not_started',
    display_order: 2,
  })
  const futurePhase = baseTask('phase-future', { start_date: '2027-01-15', end_date: '2027-02-13', status: 'not_started' })
  const doneChild = baseTask('done', {
    parent_task_id: 'phase-done',
    start_date: '2026-12-01',
    end_date: '2026-12-10',
    progress: 100,
    status: 'completed',
    display_order: 3,
  })
  const donePhase = baseTask('phase-done', { start_date: '2026-12-01', end_date: '2026-12-10', status: 'completed' })
  const all = [phase, child, futurePhase, futureZeroChild, donePhase, doneChild]

  assert.equal(ganttRowProgressTarget({ ...phase, children: [child] }, false, all, today), null)
  assert.deepEqual(ganttRowProgressTarget({ ...phase, children: [child] }, true, all, today), {
    startDate: '2027-01-15',
    offsetDays: 24,
  })
  assert.deepEqual(ganttRowProgressTarget(child, false, all, today), {
    startDate: '2027-01-15',
    offsetDays: 24,
  })
  assert.equal(ganttRowProgressTarget({ ...futurePhase, children: [futureZeroChild] }, true, all, today), null)
  assert.equal(ganttRowProgressTarget({ ...donePhase, children: [doneChild] }, true, all, today), null)
  assert.equal(ganttRowProgressTarget(doneChild, false, all, today), null)
})

test('buildProgressLineVertices branches per task from todayX and returns to todayX between adjacent tasks', () => {
  const vertices = buildProgressLineVertices(100, 0, 160, [
    { topY: 0, bottomY: 32, pointX: null },
    { topY: 32, bottomY: 64, pointX: 100 },
    { topY: 64, bottomY: 96, pointX: 150 },
    { topY: 96, bottomY: 128, pointX: 70 },
    { topY: 128, bottomY: 160, pointX: null },
  ])
  assert.deepEqual(vertices, [
    { x: 100, y: 0 },
    { x: 100, y: 64 },
    { x: 150, y: 80 },
    { x: 100, y: 96 },
    { x: 70, y: 112 },
    { x: 100, y: 128 },
    { x: 100, y: 160 },
  ])
})
