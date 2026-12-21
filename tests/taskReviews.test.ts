import test from 'node:test'
import assert from 'node:assert/strict'
import { initialReviewEntry, isNearTermReviewTask, matchesReviewHealth, previousReviewEntries, readReviewEntries, updateReviewSelectionDraft, validReviewDate, type ReviewEntry } from '../src/lib/utils/taskReviews.ts'

const taskId = '12345678-1234-1234-1234-123456789abc'
const first = '12345678-1234-1234-1234-123456789abd'
const second = '12345678-1234-1234-1234-123456789abe'
const entry: ReviewEntry = {
  name: '図面作成', status: 'in_progress', health: 'attention', progress: 70, checked: true,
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
    assert.equal(next.health, 'attention')
    assert.equal(next.memo, '')
    assert.equal(next.carry, true)
  }
  const completed = initialReviewEntry({ ...entry, status: 'completed' }, previous)
  assert.deepEqual(completed.assignees, [])
  assert.equal(completed.due, '')
  assert.equal(completed.carry, false)
  assert.equal(completed.health, 'unassessed')
  const reopened = initialReviewEntry(entry, { ...previous, status: 'completed' })
  assert.deepEqual(reopened.assignees, [])
  assert.equal(reopened.due, '')
  assert.equal(reopened.health, 'unassessed')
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

test('a delayed save cannot replace the newly selected task or a different review', () => {
  const otherTask = { reviewId: first, id: second, draft: { ...entry, name: '別タスク' } }
  const otherReview = { reviewId: second, id: taskId, draft: { ...entry, memo: '別会議' } }
  const saved = { ...entry, memo: '保存済み' }
  assert.strictEqual(updateReviewSelectionDraft(otherTask, first, taskId, saved), otherTask)
  assert.strictEqual(updateReviewSelectionDraft(otherReview, first, taskId, saved), otherReview)
  assert.deepEqual(updateReviewSelectionDraft({ reviewId: first, id: taskId, draft: entry }, first, taskId, saved).draft, saved)
})

test('review health accepts existing records and validates new assessments', () => {
  const { health: omittedHealth, ...legacyEntry } = entry
  assert.equal(omittedHealth, 'attention')
  assert.equal(readReviewEntries({ [taskId]: legacyEntry })[taskId].health, 'unassessed')
  assert.equal(readReviewEntries({ [taskId]: { ...entry, health: 'critical' } })[taskId].health, 'critical')
  assert.throws(() => readReviewEntries({ [taskId]: { ...entry, health: 'invalid' } }))
  assert.equal(matchesReviewHealth('attention', 'issues'), true)
  assert.equal(matchesReviewHealth('critical', 'issues'), true)
  assert.equal(matchesReviewHealth('healthy', 'issues'), false)
  assert.equal(matchesReviewHealth('unassessed', 'all'), true)
  assert.equal(matchesReviewHealth('healthy', 'healthy'), true)
})

test('near-term review filter includes ongoing and overdue or upcoming not-started tasks', () => {
  const today = '2026-12-21'
  assert.equal(isNearTermReviewTask('in_progress', null, today), true)
  assert.equal(isNearTermReviewTask('in_progress', '2027-02-01', today), true)
  assert.equal(isNearTermReviewTask('not_started', '2026-01-01', today), true)
  assert.equal(isNearTermReviewTask('not_started', today, today), true)
  assert.equal(isNearTermReviewTask('not_started', '2027-01-21', today), true)
  assert.equal(isNearTermReviewTask('not_started', '2027-01-22', today), false)
  assert.equal(isNearTermReviewTask('not_started', null, today), false)
  assert.equal(isNearTermReviewTask('completed', today, today), false)
  assert.equal(isNearTermReviewTask('blocked', today, today), false)
  assert.equal(isNearTermReviewTask('not_started', '2027-02-28', '2027-01-31'), true)
  assert.equal(isNearTermReviewTask('not_started', '2027-03-01', '2027-01-31'), false)
})
