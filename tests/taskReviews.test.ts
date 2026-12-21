import test from 'node:test'
import assert from 'node:assert/strict'
import { initialReviewEntry, previousReviewEntries, readReviewEntries, validReviewDate, type ReviewEntry } from '../src/lib/utils/taskReviews.ts'

const taskId = '12345678-1234-1234-1234-123456789abc'
const first = '12345678-1234-1234-1234-123456789abd'
const second = '12345678-1234-1234-1234-123456789abe'
const entry: ReviewEntry = {
  name: '図面作成', status: 'in_progress', progress: 70, checked: true,
  memo: 'レビュー待ち', action: 'レビュー実施', assignees: [first, second],
  due: '2026-12-25', carry: true,
}
test('review preserves multiple assignees, status, meeting notes, and carry-over', () => {
  assert.deepEqual(readReviewEntries({ [taskId]: entry }), { [taskId]: entry })
  assert.deepEqual(readReviewEntries({ [taskId]: { ...entry, assignees: [first, second, first] } })[taskId].assignees, [first, second])
})
test('invalid dates, task ids, assignee ids and progress are rejected', () => {
  assert.equal(validReviewDate('2026-02-29'), false)
  assert.equal(validReviewDate('2024-02-29'), true)
  assert.throws(() => readReviewEntries({ invalid: entry }))
  assert.throws(() => readReviewEntries({ [taskId]: { ...entry, assignees: ['invalid'] } }))
  assert.throws(() => readReviewEntries({ [taskId]: { ...entry, progress: 101 } }))
})

test('unfinished tasks inherit owners and use shared task dates instead of legacy review deadlines', () => {
  const previous = { ...entry, carry: false }
  for (const status of ['not_started', 'in_progress', 'blocked'] as const) {
    const next = initialReviewEntry({ ...entry, status }, previous)
    assert.deepEqual(next.assignees, [first, second])
    assert.equal(next.due, '')
    assert.equal(next.checked, false)
    assert.equal(next.memo, '')
    assert.equal(next.carry, true)
  }
  const completed = initialReviewEntry({ ...entry, status: 'completed' }, previous)
  assert.deepEqual(completed.assignees, [])
  assert.equal(completed.due, '')
  assert.equal(completed.carry, false)
  const reopened = initialReviewEntry(entry, { ...previous, status: 'completed' })
  assert.deepEqual(reopened.assignees, [])
  assert.equal(reopened.due, '')
})

test('latest prior per-task record wins, including explicitly cleared values and skipped meetings', () => {
  const older = { review_date: '2026-12-10', entries: { [taskId]: entry } }
  const later = { review_date: '2026-12-20', entries: { [taskId]: { ...entry, assignees: [], due: '', carry: false } } }
  const skipped = { review_date: '2026-12-15', entries: {} }
  const future = { review_date: '2026-12-25', entries: { [taskId]: entry } }
  const atSkipped = previousReviewEntries([skipped, older, future], '2026-12-21')
  assert.deepEqual(initialReviewEntry(entry, atSkipped[taskId]).assignees, [first, second])
  const latest = previousReviewEntries([future, later, older, skipped], '2026-12-21')
  assert.deepEqual(initialReviewEntry(entry, latest[taskId]).assignees, [])
  assert.equal(initialReviewEntry(entry, latest[taskId]).due, '')
})
