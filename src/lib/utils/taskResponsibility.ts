type ResponsibilityTask = {
  id: string; parent_task_id: string | null; assignee_id: string | null; assigned_company_id?: string | null
  access?: { user_id: string; edit: boolean; create: boolean; scope?: boolean }
}

export function inAssignedScope(id: string | null, userId: string, tasks: ResponsibilityTask[]): boolean {
  const byId = new Map(tasks.map(t => [t.id, t]))
  const visited = new Set<string>()
  while (id && !visited.has(id)) {
    visited.add(id)
    const task = byId.get(id)
    if (!task) return false
    if (task.access?.user_id === userId) return task.access.scope ?? task.access.create
    if (task.assignee_id === userId) return true
    id = task.parent_task_id
  }
  return false
}

export function canEditAssignedTask(role: string, userId: string | null, task: ResponsibilityTask, tasks: ResponsibilityTask[]): boolean {
  if (role === 'owner' || role === 'editor') return true
  if (role === 'vendor' && (!userId || task.access?.user_id !== userId)) return false
  if (userId && task.access?.user_id === userId) return task.access.edit
  return !!userId && !task.assignee_id && !task.assigned_company_id && inAssignedScope(task.parent_task_id, userId, tasks)
}

export function canCreateAssignedTask(role: string, userId: string | null, parent: ResponsibilityTask, tasks: ResponsibilityTask[]): boolean {
  if (role === 'owner' || role === 'editor') return true
  if (role === 'vendor') return !!userId && parent.access?.user_id === userId && parent.access.create
  return !!userId && inAssignedScope(parent.id, userId, tasks)
}

export function vendorTaskLockReason(role: string | undefined, userId: string | null, task: ResponsibilityTask, tasks: ResponsibilityTask[]): 'assigned' | 'view-only' | null {
  if (role !== 'vendor' || canEditAssignedTask(role, userId, task, tasks)) return null
  return canCreateAssignedTask(role, userId, task, tasks) ? 'assigned' : 'view-only'
}

export function canMoveVendorHierarchy(userId: string | null, tasks: ResponsibilityTask[], positions: { id: string; parent_task_id: string | null }[]): boolean {
  const byId = new Map(tasks.map(task => [task.id, task]))
  const scope = (id: string | null): string | null => {
    const seen = new Set<string>()
    while (id && !seen.has(id)) {
      seen.add(id)
      const task = byId.get(id)
      if (!task || !userId || task.access?.user_id !== userId || !task.access.create) return null
      if (task.assigned_company_id || task.assignee_id) return task.id
      id = task.parent_task_id
    }
    return null
  }
  return positions.every(position => {
    const task = byId.get(position.id)
    if (!task) return false
    if (task.parent_task_id === position.parent_task_id) return true
    const origin = scope(task.id)
    return canEditAssignedTask('vendor', userId, task, tasks) && !!origin && origin === scope(position.parent_task_id)
  })
}
