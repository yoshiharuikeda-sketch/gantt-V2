type ResponsibilityTask = {
  id: string; parent_task_id: string | null; assignee_id: string | null
  access?: { user_id: string; edit: boolean; create: boolean }
}

export function inAssignedScope(id: string | null, userId: string, tasks: ResponsibilityTask[]): boolean {
  const byId = new Map(tasks.map(t => [t.id, t]))
  const visited = new Set<string>()
  while (id && !visited.has(id)) {
    visited.add(id)
    const task = byId.get(id)
    if (!task) return false
    if (task.access?.user_id === userId) return task.access.create
    if (task.assignee_id === userId) return true
    id = task.parent_task_id
  }
  return false
}

export function canEditAssignedTask(role: string, userId: string | null, task: ResponsibilityTask, tasks: ResponsibilityTask[]): boolean {
  if (role === 'owner' || role === 'editor') return true
  if (userId && task.access?.user_id === userId) return task.access.edit
  return !!userId && !task.assignee_id && inAssignedScope(task.parent_task_id, userId, tasks)
}
