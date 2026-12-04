import { test } from 'node:test'
import assert from 'node:assert/strict'
import { collapsedLineCapPlacement, collapsedRows, intervalLanes } from '../src/lib/utils/collapsedTasks.ts'

const tasks = [
  { id: 'a', parent_task_id: null, display_order: 0 },
  { id: 'b', parent_task_id: 'a', display_order: 1 },
  { id: 'c', parent_task_id: 'b', display_order: 2 },
  { id: 'd', parent_task_id: 'a', display_order: 3 },
  { id: 'e', parent_task_id: null, display_order: 4 },
]

test('collapsed parent hides descendants and summarizes leaves only', () => {
  const rows = collapsedRows(tasks, new Set(['a', 'b']))
  assert.deepEqual(rows.map(r => r.task.id), ['a', 'e'])
  assert.deepEqual(rows[0].leaves.map(t => t.id), ['c', 'd'])
  assert.deepEqual(collapsedRows(tasks, new Set(['b'])).map(r => r.task.id), ['a', 'b', 'd', 'e'])
  assert.equal(collapsedRows(tasks, new Set()).length, 5)
})

test('summary never includes tasks outside supplied permission scope', () => {
  const rows = collapsedRows(tasks.filter(t => t.id !== 'c'), new Set(['a']))
  assert.deepEqual(rows[0].leaves.map(t => t.id), ['b', 'd'])
})

test('inclusive overlapping dates use separate lanes; gaps reuse lanes', () => {
  const { bars, laneCount } = intervalLanes([
    { start_date: '2026-09-01', end_date: '2026-09-03' },
    { start_date: '2026-09-03', end_date: '2026-09-03' },
    { start_date: '2026-09-04', end_date: '2026-09-05' },
    { start_date: null, end_date: null },
    { start_date: '2026-09-09', end_date: '2026-09-08' },
  ])
  assert.equal(laneCount, 2)
  assert.deepEqual(bars.map(b => b.lane), [0, 1, 0])
})

test('adjacent collapsed line bars with dot or bar end caps share a single seam cap', () => {
  const chain = [
    { startDate: '2026-09-01', endDate: '2026-09-05', lane: 0, style: 'line' as const, endCap: 'bar' as const, x: 0, width: 50 },
    { startDate: '2026-09-06', endDate: '2026-09-10', lane: 0, style: 'line' as const, endCap: 'bar' as const, x: 50, width: 50 },
    { startDate: '2026-09-11', endDate: '2026-09-15', lane: 0, style: 'line' as const, endCap: 'bar' as const, x: 100, width: 50 },
  ]
  assert.deepEqual(collapsedLineCapPlacement(chain, 0), { leftCap: 'inset', rightCap: 'none' })
  assert.deepEqual(collapsedLineCapPlacement(chain, 1), { leftCap: 'seam', rightCap: 'none' })
  assert.deepEqual(collapsedLineCapPlacement(chain, 2), { leftCap: 'seam', rightCap: 'inset' })

  const dots = chain.map(item => ({ ...item, endCap: 'dot' as const }))
  assert.deepEqual(collapsedLineCapPlacement(dots, 0), { leftCap: 'inset', rightCap: 'none' })
  assert.deepEqual(collapsedLineCapPlacement(dots, 1), { leftCap: 'seam', rightCap: 'none' })

  // Gaps (>1 day), arrows, mismatched caps, or folded visual gaps stay separate.
  const separate = [
    { startDate: '2026-09-01', endDate: '2026-09-05', lane: 0, style: 'line' as const, endCap: 'dot' as const, x: 0, width: 50 },
    { startDate: '2026-09-07', endDate: '2026-09-10', lane: 0, style: 'line' as const, endCap: 'dot' as const, x: 60, width: 40 },
    { startDate: '2026-09-11', endDate: '2026-09-15', lane: 0, style: 'line' as const, endCap: 'bar' as const, x: 100, width: 50 },
    { startDate: '2026-09-16', endDate: '2026-09-20', lane: 0, style: 'line' as const, endCap: 'bar' as const, x: 162, width: 50 },
  ]
  assert.deepEqual(collapsedLineCapPlacement(separate, 0), { leftCap: 'inset', rightCap: 'inset' })
  assert.deepEqual(collapsedLineCapPlacement(separate, 1), { leftCap: 'inset', rightCap: 'inset' })
  assert.deepEqual(collapsedLineCapPlacement(separate, 2), { leftCap: 'inset', rightCap: 'inset' })
  assert.deepEqual(collapsedLineCapPlacement(separate, 3), { leftCap: 'inset', rightCap: 'inset' })

  const arrows = chain.map(item => ({ ...item, endCap: 'arrow' as const }))
  assert.deepEqual(collapsedLineCapPlacement(arrows, 0), { leftCap: 'inset', rightCap: 'inset' })
  assert.deepEqual(collapsedLineCapPlacement(arrows, 1), { leftCap: 'inset', rightCap: 'inset' })
})
