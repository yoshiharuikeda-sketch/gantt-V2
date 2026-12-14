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

test('outdent preserves row position before trailing empty placeholders without changing meaningful tasks', () => {
  const rows = [task('root',0), task('parent',1,'root'), task('a',2,'parent'), task('target',3,'parent'),
    { ...task('empty1',4,'parent'), name:'', progress_reported_at:'2026-12-14T02:33:58Z' }, { ...task('empty2',5,'parent'), name:'' },
    { ...task('empty3',6,'root'), name:'' }, task('next',7)]
  const plan = planHierarchy(rows,['target'],'outdent')
  assert.deepEqual(plan.map(row=>row.id), rows.map(row=>row.id))
  assert.equal(plan.find(row=>row.id==='target')?.parent_task_id,'root')
  for(const id of ['empty1','empty2']) assert.equal(plan.find(row=>row.id===id)?.parent_task_id,'root')
  assert.equal(plan.find(row=>row.id==='a')?.parent_task_id,'parent')
  assert.equal(rows.find(row=>row.id==='empty1')?.parent_task_id,'parent')
})

test('outdent does not carry named, side, assigned, reported or parent rows as placeholders', () => {
  const variants: Partial<Task>[] = [{name:'keep'}, {is_side_task:true}, {assigned_company_id:'company'},
    {delay_days:0}, {progress:1, progress_reported_at:'2026-12-14T00:00:00Z'}, {status:'in_progress'}, {dependencies:['a']}]
  for(const patch of variants) {
    const rows=[task('root',0),task('target',1,'root'),{...task('keep',2,'root'),name:'',...patch}]
    const plan=planHierarchy(rows,['target'],'outdent')
    assert.equal(plan.find(row=>row.id==='keep')?.parent_task_id,'root')
    assert.deepEqual(plan.map(row=>row.id),['root','keep','target'])
  }
  const nested=[task('root',0),task('target',1,'root'),{...task('keep',2,'root'),name:''},task('child',3,'keep')]
  assert.equal(planHierarchy(nested,['target'],'outdent').find(row=>row.id==='keep')?.parent_task_id,'root')
})

test('multiple outdented roots retain their subtrees and trailing blank row positions', () => {
  const rows=[task('root',0),task('a',1,'root'),task('b',2,'root'),task('child',3,'b'),{...task('empty',4,'root'),name:''},task('next',5)]
  const plan=planHierarchy(rows,['a','b'],'outdent')
  assert.deepEqual(plan.map(row=>row.id),rows.map(row=>row.id))
  assert.equal(plan.find(row=>row.id==='child')?.parent_task_id,'b')
  assert.equal(plan.find(row=>row.id==='empty')?.parent_task_id,null)
})
