import test from 'node:test'
import assert from 'node:assert/strict'
import type { Task } from '../src/types/database.ts'
import { sideTaskInput, filterSideTasks } from '../src/lib/utils/sideTasks.ts'
import { buildTaskPanelWbs } from '../src/lib/utils/taskRowWbs.ts'
import { buildWbsNumberMap } from '../src/lib/utils/taskTree.ts'
import { planHierarchy } from '../src/lib/utils/taskHierarchy.ts'
import { buildEmptyTaskPaste } from '../src/lib/utils/taskClipboard.ts'
import { sourceTasks } from '../src/lib/pdf/exportSettings.ts'

const task = (id: string, display_order: number, patch: Partial<Task> = {}): Task => ({
  id, project_id: 'p', phase_id: null, parent_task_id: null, name: id, description: null,
  assignee_id: null, vendor_id: null, start_date: null, end_date: null, progress: 0,
  status: 'not_started', display_order, dependencies: [], version: 1, updated_by: null,
  created_at: '', updated_at: '', ...patch,
})

test('input markers classify side tasks, strip only the leading marker and accept Japanese input', () => {
  for (const name of ['!! 納期確認', '！！納期確認', '  !!納期確認  ', '!!!!納期確認', '!!！！納期確認']) {
    assert.deepEqual(sideTaskInput({ name }), { name: '納期確認', is_side_task: true })
  }
  assert.deepEqual(sideTaskInput({ name: '作業!!確認' }), { name: '作業!!確認' })
  assert.deepEqual(sideTaskInput({ name: '変更', is_side_task: true }), { name: '変更', is_side_task: true })
  assert.deepEqual(sideTaskInput({ is_side_task: false }), { is_side_task: false })
  assert.throws(() => sideTaskInput({ name: '！！　' }), /タスク名/)
  assert.throws(() => sideTaskInput({ is_side_task: 'true' } as unknown as Partial<Task>), /区分/)
})

test('side tasks never consume WBS numbers, including nested and independent work', () => {
  const tasks = [task('main', 0), task('side', 1, { is_side_task: true, parent_task_id: 'main' }),
    task('child', 2, { parent_task_id: 'side' }), task('normal-child', 3, { parent_task_id: 'main' }),
    task('loose', 4, { is_side_task: true }), task('last', 5)]
  const expected = [['main', '1'], ['child', '1.1'], ['normal-child', '1.2'], ['last', '2']]
  assert.deepEqual([...buildTaskPanelWbs(tasks)], expected)
  assert.deepEqual([...buildWbsNumberMap(tasks)], expected)
  assert.deepEqual(sourceTasks(tasks).map(row => [row.id, row.wbs]), [
    ['main', '1'], ['side', ''], ['child', '1.1'], ['normal-child', '1.2'], ['loose', ''], ['last', '2'],
  ])
  const before = structuredClone(tasks)
  assert.deepEqual(filterSideTasks(tasks, false).map(row => row.id), ['main', 'child', 'normal-child', 'last'])
  assert.equal(filterSideTasks(tasks, true), tasks)
  assert.deepEqual(tasks, before)
})

test('indent and outdent preserve category and do not require an initial parent', () => {
  const tasks = [task('main', 0), task('side', 1, { is_side_task: true }), task('last', 2)]
  const indented = planHierarchy(tasks, ['side'], 'indent')
  const next = tasks.map(row => ({ ...row, ...indented.find(position => position.id === row.id) }))
  assert.equal(next.find(row => row.id === 'side')?.parent_task_id, 'main')
  assert.equal(next.find(row => row.id === 'side')?.is_side_task, true)
  assert.equal(buildTaskPanelWbs(next).get('last'), '2')
  const outdented = planHierarchy(next, ['side'], 'outdent')
  assert.equal(outdented.find(row => row.id === 'side')?.parent_task_id, null)
  assert.equal(next.find(row => row.id === 'side')?.is_side_task, true)
})

test('bulk pasted names use the same marker rules and keep dates', () => {
  const rows = buildEmptyTaskPaste('!!連絡\t2026-12-11\n通常\t2026-12-12\n！！写真確認\t2026-12-13', 'p', null, 2, ['name', 'start_date'])
  assert.deepEqual(rows.map(row => [row.name, row.is_side_task ?? false, row.start_date]), [
    ['連絡', true, '2026-12-11'], ['通常', false, '2026-12-12'], ['写真確認', true, '2026-12-13'],
  ])
})
