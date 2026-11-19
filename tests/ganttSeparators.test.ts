import { test } from 'node:test'
import assert from 'node:assert/strict'
import { interleaveGanttSeparators, readGanttSeparators, type GanttSeparator } from '../src/lib/utils/ganttSeparators.ts'
import { collapsedRows } from '../src/lib/utils/collapsedTasks.ts'
import { readBarPreferences } from '../src/lib/utils/barAppearance.ts'

const tasks = [
  { id: 'parent', parent_task_id: null, display_order: 0 },
  { id: 'child', parent_task_id: 'parent', display_order: 1 },
  { id: 'next', parent_task_id: null, display_order: 2 },
]
const separators: GanttSeparator[] = [
  { id: 'a', taskId: 'parent', position: 'before', showLine: true },
  { id: 'b', taskId: 'child', position: 'after', showLine: false },
]

test('divider rows use the same task anchors on both sides without becoming tasks or changing hierarchy', () => {
  const original = structuredClone(tasks)
  const rows = collapsedRows(tasks, new Set())
  const rendered = interleaveGanttSeparators(rows, separators)
  assert.deepEqual(rendered.map(row => row.kind === 'task' ? row.row.task.id : row.separator.id), ['a', 'parent', 'child', 'b', 'next'])
  assert.deepEqual(rendered.flatMap(row => row.kind === 'task' ? [row.row] : []), rows)
  assert.equal(rendered.length, rows.length + 2)
  assert.deepEqual(tasks, original)
  assert.equal(rendered[3].kind === 'separator' && rendered[3].separator.showLine, false)
})

test('hidden, removed and inaccessible anchor tasks do not leave orphan divider rows', () => {
  const collapsed = interleaveGanttSeparators(collapsedRows(tasks, new Set(['parent'])), separators)
  assert.deepEqual(collapsed.map(row => row.kind === 'task' ? row.row.task.id : row.separator.id), ['a', 'parent', 'next'])
  assert.deepEqual(interleaveGanttSeparators(collapsedRows([tasks[2]], new Set()), separators).map(row => row.kind), ['task'])
  const reordered = collapsedRows([{ ...tasks[2], display_order: -1 }, ...tasks.slice(0, 2)], new Set())
  assert.deepEqual(interleaveGanttSeparators(reordered, separators).map(row => row.kind === 'task' ? row.row.task.id : row.separator.id), ['next', 'a', 'parent', 'child', 'b'])
})

test('browser preferences preserve line visibility and sanitize corrupted or duplicate separators', () => {
  assert.deepEqual(readBarPreferences(JSON.parse(JSON.stringify({ separators }))).separators, separators)
  assert.deepEqual(readGanttSeparators([null, ...separators, separators[0], { ...separators[0], id: 'duplicate-anchor' }, { ...separators[1], position: 'invalid' }, { ...separators[1], showLine: 'false' }]), separators)
  assert.deepEqual(readGanttSeparators({}), [])
  assert.deepEqual(readGanttSeparators(Array.from({ length: 510 }, (_, i) => ({ ...separators[0], id: String(i), taskId: String(i) }))).length, 500)
  assert.equal(readBarPreferences({}).separators, undefined)
})
