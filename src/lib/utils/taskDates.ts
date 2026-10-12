type DatedTask = { id: string; parent_task_id: string | null; start_date: string | null; end_date: string | null }

/** Parents use descendant dates only, never their old manually entered dates. */
export function aggregateTaskDates<T extends DatedTask>(tasks: T[]): T[] {
  const children = new Map<string, T[]>()
  for (const task of tasks) if (task.parent_task_id) {
    children.set(task.parent_task_id, [...(children.get(task.parent_task_id) ?? []), task])
  }
  const result = new Map<string, T>()
  const visiting = new Set<string>()
  function visit(task: T): T {
    if (result.has(task.id)) return result.get(task.id)!
    if (visiting.has(task.id)) return { ...task, start_date: null, end_date: null }
    visiting.add(task.id)
    const descendants = children.get(task.id)
    let next = task
    if (descendants?.length) {
      const dates = descendants.map(visit)
      const starts = dates.flatMap(t => t.start_date ? [t.start_date] : []).sort()
      const ends = dates.flatMap(t => t.end_date ? [t.end_date] : []).sort()
      next = { ...task, start_date: starts[0] ?? null, end_date: ends.at(-1) ?? null }
    }
    visiting.delete(task.id)
    result.set(task.id, next)
    return next
  }
  return tasks.map(visit)
}

export function datedNewParents<T extends DatedTask>(tasks: T[], parentIds: string[]): T[] {
  const existingParents = new Set(tasks.map(t => t.parent_task_id))
  const nextParents = new Set(parentIds)
  return tasks.filter(t => nextParents.has(t.id) && !existingParents.has(t.id) && (t.start_date || t.end_date))
}
