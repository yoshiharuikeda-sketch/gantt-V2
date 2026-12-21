import { test } from 'node:test'
import assert from 'node:assert/strict'
import { aggregateTaskStatuses, deriveParentTaskStatus, planTaskStatus, parseTaskStatus, TASK_STATUS_LABELS, TASK_STATUS_ORDER } from '../src/lib/utils/taskStatus.ts'
import { readCellTextStyles } from '../src/lib/utils/cellTextStyle.ts'

test('parseTaskStatus normalizes keys, Japanese labels, and case-insensitive English labels', () => {
  for (const status of TASK_STATUS_ORDER) {
    assert.equal(parseTaskStatus(status), status)
    assert.equal(parseTaskStatus(TASK_STATUS_LABELS[status].ja), status)
    assert.equal(parseTaskStatus(TASK_STATUS_LABELS[status].en), status)
    assert.equal(parseTaskStatus(TASK_STATUS_LABELS[status].en.toLowerCase()), status)
  }
  assert.equal(parseTaskStatus('  進行中  '), 'in_progress')
  assert.equal(parseTaskStatus(''), null)
  assert.equal(parseTaskStatus('unknown'), null)
})

test('cellTextStyle accepts phase_id and status columns alongside existing columns', () => {
  const styles = readCellTextStyles({
    t1: {
      phase_id: { bold: true },
      status: { color: '#112233' },
      invalid_col: { bold: true },
    },
  })
  assert.deepEqual(styles, {
    t1: {
      phase_id: { bold: true },
      status: { color: '#112233' },
    },
  })
})

test('deriveParentTaskStatus and aggregateTaskStatuses roll up child statuses automatically', () => {
  assert.equal(deriveParentTaskStatus(['not_started', 'not_started']), 'not_started')
  assert.equal(deriveParentTaskStatus(['completed', 'completed']), 'completed')
  assert.equal(deriveParentTaskStatus(['completed', 'not_started']), 'in_progress')
  assert.equal(deriveParentTaskStatus(['in_progress', 'not_started']), 'in_progress')
  assert.equal(deriveParentTaskStatus(['blocked', 'completed']), 'blocked')
  assert.equal(deriveParentTaskStatus(['blocked', 'in_progress']), 'blocked')
  assert.equal(deriveParentTaskStatus([]), 'not_started')

  const rows = [
    { id: 'root', parent_task_id: null, status: 'completed' as const },
    { id: 'sub', parent_task_id: 'root', status: 'not_started' as const },
    { id: 'c1', parent_task_id: 'sub', status: 'completed' as const },
    { id: 'c2', parent_task_id: 'sub', status: 'not_started' as const },
    { id: 'side', parent_task_id: 'root', status: 'blocked' as const, is_side_task: true },
    { id: 'donePhase', parent_task_id: null, status: 'not_started' as const },
    { id: 'd1', parent_task_id: 'donePhase', status: 'completed' as const },
    { id: 'd2', parent_task_id: 'donePhase', status: 'completed' as const },
    { id: 'blockedPhase', parent_task_id: null, status: 'not_started' as const },
    { id: 'b1', parent_task_id: 'blockedPhase', status: 'in_progress' as const },
    { id: 'b2', parent_task_id: 'blockedPhase', status: 'blocked' as const },
  ]
  const aggregated = new Map(aggregateTaskStatuses(rows).map(r => [r.id, r.status]))
  // sub has completed + not_started -> in_progress; root ignores side task's blocked and follows sub -> in_progress
  assert.equal(aggregated.get('sub'), 'in_progress')
  assert.equal(aggregated.get('root'), 'in_progress')
  // donePhase overrides stale manual 'not_started' with 'completed'
  assert.equal(aggregated.get('donePhase'), 'completed')
  // blockedPhase rolls up 'blocked'
  assert.equal(aggregated.get('blockedPhase'), 'blocked')
  // leaf tasks keep their own status
  assert.equal(aggregated.get('c1'), 'completed')
  assert.equal(aggregated.get('c2'), 'not_started')

  // Cycle guard terminates cleanly
  const cyclic = [
    { id: 'a', parent_task_id: 'b', status: 'not_started' as const },
    { id: 'b', parent_task_id: 'a', status: 'in_progress' as const },
  ]
  assert.equal(aggregateTaskStatuses(cyclic).length, 2)
})

test('parent status updates the same leaf tasks included in the existing rollup', () => {
  const tasks = [
    { id: 'parent', parent_task_id: null, status: 'not_started' as const },
    { id: 'sub', parent_task_id: 'parent', status: 'not_started' as const },
    { id: 'leaf', parent_task_id: 'sub', status: 'not_started' as const },
    { id: 'side', parent_task_id: 'parent', status: 'blocked' as const, is_side_task: true },
    { id: 'side-only', parent_task_id: 'sub', status: 'blocked' as const, is_side_task: true },
    { id: 'other', parent_task_id: null, status: 'not_started' as const },
  ]
  const patches = planTaskStatus(tasks, 'parent', 'completed')
  assert.deepEqual(patches, [{ id: 'leaf', status: 'completed' }])
  const updated = aggregateTaskStatuses(tasks.map(task => ({ ...task, ...patches.find(patch => patch.id === task.id) })))
  assert.equal(updated.find(task => task.id === 'parent')?.status, 'completed')
  assert.equal(updated.find(task => task.id === 'side')?.status, 'blocked')
  assert.deepEqual(planTaskStatus(tasks.filter(task => task.id !== 'leaf'), 'sub', 'completed'), [{ id: 'side-only', status: 'completed' }])
})
