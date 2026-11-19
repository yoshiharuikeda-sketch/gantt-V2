import { test } from 'node:test'
import assert from 'node:assert/strict'
import { taskProgressOffset } from '../src/lib/utils/progressLine.ts'

test('progress positions include both date endpoints and clamp progress to 0–100', () => {
  const task = { start_date: '2026-11-01', end_date: '2026-11-10', progress: 50 }
  assert.equal(taskProgressOffset(task), 5)
  assert.equal(taskProgressOffset({ ...task, progress: 0 }), 0)
  assert.equal(taskProgressOffset({ ...task, progress: 100 }), 10)
  assert.equal(taskProgressOffset({ ...task, progress: -10 }), 0)
  assert.equal(taskProgressOffset({ ...task, progress: 110 }), 10)
  assert.equal(taskProgressOffset({ ...task, end_date: task.start_date }), .5)
})

test('missing or invalid task dates do not produce a progress point', () => {
  for (const patch of [{ start_date: null }, { end_date: null }, { end_date: '2026-10-31' }, { start_date: 'bad' }, { progress: NaN }]) {
    assert.equal(taskProgressOffset({ start_date: '2026-11-01', end_date: '2026-11-10', progress: 50, ...patch }), null)
  }
})

test('future zero-progress tasks stay on the today line while other tasks keep progress positions', () => {
  const task = { start_date: '2026-11-17', end_date: '2026-11-26', progress: 0 }
  const today = '2026-11-16'
  assert.equal(taskProgressOffset(task, today), null)
  assert.equal(taskProgressOffset({ ...task, progress: 50 }, today), 5)
  assert.equal(taskProgressOffset({ ...task, progress: 100 }, today), 10)
  assert.equal(taskProgressOffset(task, '2026-11-17'), 0)
  assert.equal(taskProgressOffset(task, '2026-11-18'), 0)
})
