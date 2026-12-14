import test from 'node:test'
import assert from 'node:assert/strict'
import { taskCompanyAssignments } from '../src/lib/utils/taskCompanyAssignment.ts'

type Row = Parameters<typeof taskCompanyAssignments>[0][number]
const row = (id: string, parent_task_id: string | null, assigned_company_id: string | null = null, assignee_id: string | null = null): Row => ({
  id, parent_task_id, assigned_company_id, assignee_id, project_id: 'project',
})

test('children and grandchildren display the inherited company without changing saved assignments', () => {
  const tasks = [row('parent', null, 'company'), row('child', 'parent'), row('grandchild', 'child')]
  const before = structuredClone(tasks)
  const assignments = taskCompanyAssignments(tasks)
  assert.deepEqual(assignments.get('parent'), { companyId: 'company', sourceTaskId: 'parent', inherited: false })
  assert.deepEqual(assignments.get('child'), { companyId: 'company', sourceTaskId: 'parent', inherited: true })
  assert.deepEqual(assignments.get('grandchild'), { companyId: 'company', sourceTaskId: 'parent', inherited: true })
  assert.deepEqual(tasks, before)
})

test('nearest explicit company wins, including direct assignment to the same company', () => {
  const tasks = [row('parent', null, 'first'), row('child', 'parent', 'second'), row('grandchild', 'child'), row('same', 'parent', 'first')]
  const assignments = taskCompanyAssignments(tasks)
  assert.deepEqual(assignments.get('grandchild'), { companyId: 'second', sourceTaskId: 'child', inherited: true })
  assert.equal(assignments.get('same')?.inherited, false)
  tasks[1].assigned_company_id = null
  assert.deepEqual(taskCompanyAssignments(tasks).get('grandchild'), { companyId: 'first', sourceTaskId: 'parent', inherited: true })
})

test('individual assignment is a boundary; an explicit descendant company can start a new scope', () => {
  const tasks = [row('parent', null, 'company'), row('individual', 'parent', null, 'person'),
    row('child', 'individual'), row('assigned', 'individual', 'other'), row('grandchild', 'assigned')]
  const assignments = taskCompanyAssignments(tasks)
  assert.equal(assignments.has('individual'), false)
  assert.equal(assignments.has('child'), false)
  assert.equal(assignments.get('grandchild')?.companyId, 'other')
})

test('missing ancestors, another project and cycles do not create inherited assignments', () => {
  const tasks = [row('root', null), row('missing', 'absent'), row('a', 'b'), row('b', 'a'),
    { ...row('foreign', null, 'company'), project_id: 'other-project' }, row('child', 'foreign')]
  const assignments = taskCompanyAssignments(tasks)
  for (const id of ['root', 'missing', 'a', 'b', 'child']) assert.equal(assignments.has(id), false)
})
