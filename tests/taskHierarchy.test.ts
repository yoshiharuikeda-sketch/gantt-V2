import test from 'node:test'
import assert from 'node:assert/strict'
import { orderHierarchy, planHierarchy } from '../src/lib/utils/taskHierarchy.ts'
import type { Task } from '../src/types/database.ts'
const task = (id: string, display_order: number, parent_task_id: string | null = null): Task => ({
  id, display_order, parent_task_id, project_id: 'project', phase_id: null, name: id,
  description: null, assignee_id: null, vendor_id: null, start_date: null, end_date: null,
  progress: 0, status: 'not_started', dependencies: [], version: 1,
  updated_by: null, created_at: '', updated_at: '',
})
test('indent makes previous sibling a parent without replacing IDs or moving unselected following siblings', () => {
  const tasks = [task('a', 0), task('b', 1), task('c', 2), task('d', 3)]
  const plan = planHierarchy(tasks, ['b', 'c'], 'indent')
  assert.deepEqual(plan.map(t => [t.id, t.parent_task_id]), [['a', null], ['b', 'a'], ['c', 'a'], ['d', null]])
  assert.equal(tasks[1].parent_task_id, null)
})
test('outdent last child restores ordinary parent task; outdent other child keeps parent', () => {
  const tasks = [task('a', 0), task('b', 1, 'a'), task('c', 2, 'a')]
  const one = planHierarchy(tasks, ['b'], 'outdent')
  assert.equal(one.filter(t => t.parent_task_id === 'a').length, 1)
  const all = planHierarchy(tasks, ['b','c'], 'outdent')
  assert.equal(all.filter(t => t.parent_task_id === 'a').length, 0)
})
test('nested selection carries descendants only once', () => {
  const tasks = [task('a',0),task('b',1),task('c',2,'b'),task('d',3,'c')]
  const next = planHierarchy(tasks, ['b','c','d'], 'indent')
  assert.deepEqual(orderHierarchy(next).map(t => [t.id,t.depth]), [['a',0],['b',1],['c',2],['d',3]])
})
test('outdent moves whole subtree after remaining children, retaining preorder', () => {
  const tasks = [task('a',0),task('b',1,'a'),task('c',2,'b'),task('d',3,'a')]
  assert.deepEqual(planHierarchy(tasks, ['b'], 'outdent').map(t => t.id), ['a','d','b','c'])
})
test('invalid boundary and mixed selections do not mutate tasks', () => {
  const tasks = [task('a',0),task('b',1),task('c',2),task('d',3)]
  assert.throws(() => planHierarchy(tasks,['a'],'indent'))
  assert.throws(() => planHierarchy(tasks,['a'],'outdent'))
  assert.throws(() => planHierarchy(tasks,['b','d'],'indent'))
  assert.throws(() => planHierarchy(tasks,['missing'],'indent'))
})
test('hierarchy depth is independent of input ordering and corrupt cycles terminate', () => {
  assert.deepEqual(orderHierarchy([task('c',0,'b'),task('a',2),task('b',1,'a')]).map(t=>[t.id,t.depth]), [['a',0],['b',1],['c',2]])
  assert.equal(orderHierarchy([task('a',0,'b'),task('b',1,'a')]).length,2)
})

test('phase identity and WBS follow children; original fields survive both directions', async () => {
  const { buildTaskTree, buildWbsNumberMap, flattenTree } = await import('../src/lib/utils/taskTree.ts')
  const tasks = [{ ...task('a',0), description: 'preserve', progress: 45 },task('b',1),task('c',2)]
  const positions = planHierarchy(tasks,['b'],'indent')
  const nested = tasks.map(t => ({ ...t, ...positions.find(p=>p.id===t.id) }))
  const tree = buildTaskTree(nested)
  assert.equal(tree[0].id,'a')
  assert.equal(tree[0].children.length,1)
  assert.equal(tree[0].description,'preserve')
  assert.equal(tree[0].progress,45)
  assert.deepEqual([...buildWbsNumberMap(nested)], [['a','1'],['b','1.1'],['c','2']])
  assert.deepEqual(flattenTree(tree).map(t=>t.depth),[0,1,0])
  const restored = planHierarchy(nested,['b'],'outdent')
  assert.equal(buildTaskTree(tasks.map(t=>({...t,...restored.find(p=>p.id===t.id)})))[0].children.length,0)
})
