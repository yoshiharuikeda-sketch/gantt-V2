import type { Task } from '../../types/database.ts'

type AssignmentTask = Pick<Task, 'id' | 'project_id' | 'parent_task_id' | 'assignee_id' | 'assigned_company_id'>
type CompanyAssignment = { companyId: string; sourceTaskId: string; inherited: boolean }

export function taskCompanyAssignments(tasks: AssignmentTask[]): Map<string, CompanyAssignment> {
  const byId = new Map(tasks.map(task => [task.id, task]))
  const assignments = new Map<string, CompanyAssignment>()
  for (const task of tasks) {
    let current: AssignmentTask | undefined = task
    const seen = new Set<string>()
    while (current && current.project_id === task.project_id && !seen.has(current.id)) {
      seen.add(current.id)
      if (current.assigned_company_id) {
        assignments.set(task.id, { companyId: current.assigned_company_id, sourceTaskId: current.id, inherited: current.id !== task.id })
        break
      }
      // A nearer individual assignment stops company inheritance as it does in the DB.
      if (current.assignee_id) break
      current = current.parent_task_id ? byId.get(current.parent_task_id) : undefined
    }
  }
  return assignments
}
