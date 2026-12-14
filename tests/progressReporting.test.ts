import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeProgressReport, isProgressStale, validProgressReviewDays, japanDate } from '../src/lib/utils/progressReporting.ts'
const now = new Date('2026-12-06T03:00:00Z')
const task = { start_date: '2026-12-01', end_date: '2026-12-10', progress: 0, delay_days: null, status: 'in_progress' }
test('ten day schedule converts six elapsed days minus two late days to 40 percent and back', () => {
  assert.equal(normalizeProgressReport(task, { delay_days: 2 }, now).progress, 40)
  assert.equal(normalizeProgressReport(task, { progress: 50 }, now).delay_days, 1)
  assert.equal(normalizeProgressReport(task, { progress: 40 }, now).delay_days, 2)
  assert.equal(normalizeProgressReport(task, { delay_days: -2 }, now).progress, 80)
})
test('same value re-entry refreshes reporting time; unrelated edits and undo preserve it', () => {
  const old = { ...task, progress: 40, delay_days: 2, progress_reported_at: '2026-12-01T00:00:00Z' }
  assert.equal(normalizeProgressReport(old, { progress: 40 }, now).progress_reported_at, now.toISOString())
  assert.deepEqual(normalizeProgressReport(old, { status: 'blocked' }, now), { status: 'blocked' })
  assert.deepEqual(normalizeProgressReport(old, { progress: 20, delay_days: 4, progress_reported_at: null }, now), { progress: 20, delay_days: 4, progress_reported_at: null })
  assert.equal(normalizeProgressReport(old, { delay_days: null }, now).progress_reported_at, null)
})
test('missing or reversed dates skip conversion; single day and rounding are bounded', () => {
  assert.equal(normalizeProgressReport({ ...task, end_date: null }, { delay_days: 2 }, now).progress, undefined)
  assert.equal(normalizeProgressReport({ ...task, end_date: '2026-11-30' }, { progress: 50 }, now).delay_days, undefined)
  assert.equal(normalizeProgressReport(task, { delay_days: 100 }, now).progress, 0)
  assert.equal(normalizeProgressReport(task, { delay_days: -100 }, now).progress, 100)
  assert.equal(normalizeProgressReport({ ...task, start_date: '2026-12-06', end_date: '2026-12-06' }, { progress: 100 }, now).delay_days, 0)
  assert.equal(japanDate(new Date('2026-12-05T15:00:00Z')), '2026-12-06')
})
test('review threshold uses Japanese calendar days, excludes completed and supports disabling', () => {
  const old = { ...task, progress_reported_at: '2026-11-29T10:00:00Z' }
  assert.equal(isProgressStale(old, 7, now), true)
  assert.equal(isProgressStale(old, 8, now), false)
  assert.equal(isProgressStale(old, null, now), false)
  assert.equal(isProgressStale({ ...old, status: 'completed' }, 7, now), false)
  assert.equal(isProgressStale({ ...old, progress: 100 }, 7, now), false)
  assert.equal(isProgressStale({ ...old, progress_reported_at: null, progress: 50 }, 7, now), true)
  assert.equal(isProgressStale(task, 7, now), false)
  for (const value of [null, 1, 7, 3650]) assert.equal(validProgressReviewDays(value), true)
  for (const value of [0, -1, 1.5, 3651, '7', undefined]) assert.equal(validProgressReviewDays(value), false)
})

test('unstarted future work has zero delay and actual early progress still produces a negative delay', () => {
  const future = { ...task, start_date: '2027-01-15', end_date: '2027-01-24' }
  const before = new Date('2026-12-14T00:00:00Z')
  assert.equal(normalizeProgressReport(future, { progress: 0 }, before).delay_days, 0)
  assert.equal(normalizeProgressReport(future, { delay_days: 0 }, before).progress, 0)
  assert.equal(normalizeProgressReport(future, { progress: 20 }, before).delay_days, -2)
  assert.equal(normalizeProgressReport(future, { delay_days: -2 }, before).progress, 20)
  assert.equal(normalizeProgressReport(future, { progress: 0 }, new Date('2027-01-14T14:59:59Z')).delay_days, 0)
  assert.equal(normalizeProgressReport(future, { progress: 0 }, new Date('2027-01-14T15:00:00Z')).delay_days, 1)
})
