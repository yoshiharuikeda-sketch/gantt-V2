import test from 'node:test'
import assert from 'node:assert/strict'
import { taskInsertionOrder, taskSelectionInsertionOrder } from '../src/lib/utils/taskInsertion.ts'
import { filterSideTasks } from '../src/lib/utils/sideTasks.ts'
import { orderHierarchy } from '../src/lib/utils/taskHierarchy.ts'

const tasks = [
  { id: 'a', display_order: 0, parent_task_id: null },
  { id: 'side-1', display_order: 1, parent_task_id: null, is_side_task: true },
  { id: 'side-2', display_order: 2, parent_task_id: null, is_side_task: true },
  { id: 'b', display_order: 3, parent_task_id: null },
  { id: 'c', display_order: 4, parent_task_id: null },
]

test('insertion uses all stored rows so hidden side tasks retain their positions', () => {
  const before = structuredClone(tasks)
  const { orderedIds, index } = taskInsertionOrder(tasks, 'c', 'above')
  orderedIds.splice(index, 0, 'new-side')
  assert.deepEqual(orderedIds, ['a', 'side-1', 'side-2', 'b', 'new-side', 'c'])
  const added = [...tasks, { id: 'new-side', display_order: index, parent_task_id: null, is_side_task: true }]
  const saved = orderedIds.map((id, display_order) => ({ ...added.find(task => task.id === id)!, display_order }))
  assert.equal(new Set(saved.map(task => task.display_order)).size, saved.length)
  assert.deepEqual(orderHierarchy(structuredClone(saved)).map(task => task.id), orderedIds)
  assert.deepEqual(filterSideTasks(saved, false).map(task => task.id), ['a', 'b', 'c'])
  assert.deepEqual(filterSideTasks(saved, true).map(task => task.id), orderedIds)
  assert.deepEqual(tasks, before)
})

test('above and below anchors keep hidden tasks and every descendant in order', () => {
  const tree = [
    { id: 'p', display_order: 0, parent_task_id: null },
    { id: 'child', display_order: 1, parent_task_id: 'p', is_side_task: true },
    { id: 'grandchild', display_order: 2, parent_task_id: 'child' },
    { id: 'next', display_order: 3, parent_task_id: null },
  ]
  assert.equal(taskInsertionOrder(tree, 'p', 'above').index, 0)
  assert.equal(taskInsertionOrder(tree, 'p', 'below').index, 3)
  assert.equal(taskInsertionOrder(tree, 'child', 'below').index, 3)
  assert.equal(taskInsertionOrder(tree, 'next', 'below').index, 4)
  assert.throws(() => taskInsertionOrder(tree, 'missing', 'above'), /挿入先/)
})


test('multiple selected rows insert their count above the first and below the last, regardless of click order', () => {
  const above = taskSelectionInsertionOrder(tasks, ['c','b','b'], 'above')
  assert.equal(above.relativeId,'b')
  assert.equal(above.count,2)
  assert.equal(above.index,3)
  const below=taskSelectionInsertionOrder(tasks,['c','b'],'below')
  assert.equal(below.relativeId,'c')
  assert.equal(below.count,2)
  below.orderedIds.splice(below.index,0,'new1','new2')
  assert.deepEqual(below.orderedIds,['a','side-1','side-2','b','c','new1','new2'])
  assert.equal(taskSelectionInsertionOrder(tasks,['b'],'above').count,1)
  assert.throws(()=>taskSelectionInsertionOrder(tasks,[],'above'))
  assert.throws(()=>taskSelectionInsertionOrder(tasks,['b','missing'],'below'))
})
test('a selected phase inserts below all descendants but count only includes explicitly selected rows', () => {
  const rows=[{id:'p',display_order:0,parent_task_id:null},{id:'a',display_order:1,parent_task_id:'p'},
    {id:'b',display_order:2,parent_task_id:'p'},{id:'next',display_order:3,parent_task_id:null}]
  const plan=taskSelectionInsertionOrder(rows,['p','a'],'below')
  assert.equal(plan.relativeId,'p')
  assert.equal(plan.index,3)
  assert.equal(plan.count,2)
})
