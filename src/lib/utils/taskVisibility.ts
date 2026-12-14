export function filterCompletedTasks<T extends { status: string }>(tasks: T[], hideCompleted: boolean): T[] {
  return hideCompleted ? tasks.filter(task => task.status !== 'completed') : tasks
}

type AssignedTask = {
  id: string; parent_task_id: string | null; project_id?: string
  assignee_id?: string | null; assigned_company_id?: string | null
  access?: { user_id: string; scope?: boolean }
}

export function retainTaskAncestors<T extends { id: string; parent_task_id: string | null; project_id?: string }>(tasks: T[], matches: (task: T) => boolean): T[] {
  const byId = new Map(tasks.map(task => [task.id, task]))
  const included = new Set<string>()
  for (const task of tasks.filter(matches)) {
    let current: T | undefined = task
    while (current && current.project_id === task.project_id && !included.has(current.id)) {
      included.add(current.id)
      current = current.parent_task_id ? byId.get(current.parent_task_id) : undefined
    }
  }
  return tasks.filter(task => included.has(task.id))
}

export function filterAssignedTasks<T extends AssignedTask>(tasks: T[], onlyAssigned: boolean, role: string | null | undefined, userId: string | null, companyId: string | null): T[] {
  if (!onlyAssigned) return tasks
  if (!userId) return []
  const byId = new Map(tasks.map(task => [task.id, task]))
  return retainTaskAncestors(tasks, task => {
    // Server scope remains true after completion; edit/create grants do not define responsibility.
    if (role === 'vendor' && task.access?.scope !== undefined) return task.access.user_id === userId && task.access.scope
    let current: T | undefined = task
    const visited = new Set<string>()
    while (current && current.project_id === task.project_id && !visited.has(current.id)) {
      visited.add(current.id)
      if (current.assigned_company_id) return role === 'vendor' && !!companyId && current.assigned_company_id === companyId
      if (current.assignee_id) return role !== 'vendor' && current.assignee_id === userId
      current = current.parent_task_id ? byId.get(current.parent_task_id) : undefined
    }
    return false
  })
}
