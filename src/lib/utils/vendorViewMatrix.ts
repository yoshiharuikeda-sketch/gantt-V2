import type { Task } from '../../types/database.ts'

export function ancestorIds(id: string | null, tasks: Map<string, Pick<Task, 'parent_task_id'>>): string[] {
  const result: string[] = []
  const seen = new Set<string>()
  while (id && !seen.has(id)) {
    seen.add(id)
    result.push(id)
    id = tasks.get(id)?.parent_task_id ?? null
  }
  return result
}

export function viewScopeState(taskId: string, userId: string, ids: string[], tasks: Map<string, Pick<Task, 'parent_task_id' | 'assignee_id'>>) {
  const path = ancestorIds(taskId, tasks)
  if (path.some(id => tasks.get(id)?.assignee_id === userId)) return 'assigned'
  if (ids.includes(taskId)) return 'explicit'
  if (path.slice(1).some(id => ids.includes(id))) return 'inherited'
  return 'none'
}

export function companyViewScopeState(taskId: string, companyId: string, ids: string[], tasks: Map<string, Pick<Task, 'parent_task_id' | 'assigned_company_id'>>) {
  const path = ancestorIds(taskId, tasks)
  if (path.some(id => tasks.get(id)?.assigned_company_id === companyId)) return 'assigned'
  if (ids.includes(taskId)) return 'explicit'
  if (path.slice(1).some(id => ids.includes(id))) return 'inherited'
  return 'none'
}
