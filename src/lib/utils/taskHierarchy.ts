import type { Task } from '../../types/database'

export type HierarchyDirection = 'indent' | 'outdent'
export type HierarchyPosition = Pick<Task, 'id' | 'parent_task_id' | 'display_order'>

/** Preorder is shared by the grid, timeline and hierarchy operations. */
export function orderHierarchy<T extends Pick<Task, 'id' | 'parent_task_id' | 'display_order'>>(tasks: T[]): (T & { depth: number })[] {
  const ids = new Set(tasks.map(t => t.id))
  const children = new Map<string | null, T[]>()
  for (const task of [...tasks].sort((a, b) => a.display_order - b.display_order)) {
    const parent = task.parent_task_id && ids.has(task.parent_task_id) ? task.parent_task_id : null
    children.set(parent, [...(children.get(parent) ?? []), task])
  }
  const result: (T & { depth: number })[] = []
  const visited = new Set<string>()
  const visit = (task: T, depth: number) => {
    if (visited.has(task.id)) return
    visited.add(task.id)
    result.push({ ...task, depth })
    for (const child of children.get(task.id) ?? []) visit(child, depth + 1)
  }
  for (const root of children.get(null) ?? []) visit(root, 0)
  // Keep malformed legacy records visible rather than silently losing rows.
  for (const task of tasks) if (!visited.has(task.id)) visit(task, 0)
  return result
}

export function planHierarchy(tasks: Task[], selectedIds: string[], direction: HierarchyDirection): HierarchyPosition[] {
  const ordered = orderHierarchy(tasks)
  const map = new Map(ordered.map(t => [t.id, t]))
  const selected = new Set(selectedIds)
  if (!selected.size || [...selected].some(id => !map.has(id))) throw new Error('タスクを選択してください。')
  // A selected parent carries its descendants; do not move selected children twice.
  const roots = ordered.filter(t => {
    if (!selected.has(t.id)) return false
    let parent = t.parent_task_id
    const seen = new Set<string>()
    while (parent && !seen.has(parent)) {
      if (selected.has(parent)) return false
      seen.add(parent)
      parent = map.get(parent)?.parent_task_id ?? null
    }
    return true
  })
  const first = roots[0]
  if (!first || roots.some(t => t.parent_task_id !== first.parent_task_id || t.phase_id !== first.phase_id)) {
    throw new Error('同じ親に属する連続したタスクを選択してください。')
  }
  const siblings = ordered.filter(t => t.parent_task_id === first.parent_task_id && t.phase_id === first.phase_id)
  const firstIndex = siblings.findIndex(t => t.id === first.id)
  if (roots.some((t, i) => siblings[firstIndex + i]?.id !== t.id)) throw new Error('連続したタスクを選択してください。')
  let parentId: string | null
  if (direction === 'indent') {
    const previous = siblings[firstIndex - 1]
    if (!previous) throw new Error('上に親にできるタスクがありません。')
    parentId = previous.id
  } else {
    const parent = first.parent_task_id ? map.get(first.parent_task_id) : null
    if (!parent) throw new Error('これ以上階層を上げられません。')
    parentId = parent.parent_task_id
  }
  const moving = new Set(roots.map(t => t.id))
  if (direction === 'outdent') {
    const following = siblings.slice(firstIndex + roots.length)
    const parents = new Set(ordered.map(task => task.parent_task_id))
    const isEmptyRow = (task: Task) => !task.is_side_task && !task.name.trim() && !task.description?.trim()
      && !task.start_date && !task.end_date && !task.assignee_id && !task.assigned_company_id && !task.vendor_id
      && task.progress === 0 && task.delay_days == null
      && task.status === 'not_started' && task.dependencies.length === 0 && !parents.has(task.id)
    // Empty trailing rows must leave the parent with the selection; otherwise
    // preorder would place those invisible placeholders above the outdented task.
    if (following.every(isEmptyRow)) for (const task of following) moving.add(task.id)
  }
  const next = ordered.map(t => ({ ...t, parent_task_id: moving.has(t.id) ? parentId : t.parent_task_id }))
  return orderHierarchy(next).map((t, display_order) => ({ id: t.id, parent_task_id: t.parent_task_id, display_order }))
}
