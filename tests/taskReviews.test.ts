import test from 'node:test'
import assert from 'node:assert/strict'
import { readReviewEntries, validReviewDate, type ReviewEntry } from '../src/lib/utils/taskReviews.ts'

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
