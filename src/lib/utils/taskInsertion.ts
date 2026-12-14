import { orderHierarchy } from './taskHierarchy.ts'

type Row = { id: string; parent_task_id: string | null; display_order: number }

export function taskInsertionOrder(tasks: Row[], relativeId: string, position: 'above' | 'below') {
  const ordered = orderHierarchy(tasks)
  let index = ordered.findIndex(task => task.id === relativeId)
  if (index < 0) throw new Error('挿入先のタスクがありません。')
  if (position === 'below') {
    const depth = ordered[index].depth
    index++
    while (index < ordered.length && ordered[index].depth > depth) index++
  }
  return { orderedIds: ordered.map(task => task.id), index }
}

export function taskSelectionInsertionOrder(tasks: Row[], selectedIds: string[], position: 'above' | 'below') {
  const ids = new Set(selectedIds)
  const selected = orderHierarchy(tasks).filter(task => ids.has(task.id))
  if (!selected.length || selected.length !== ids.size) throw new Error('挿入先のタスクがありません。')
  const byId = new Map(tasks.map(task => [task.id, task]))
  const roots = selected.filter(task => {
    let parent = task.parent_task_id
    const seen = new Set<string>()
    while (parent && !seen.has(parent)) {
      if (ids.has(parent)) return false
      seen.add(parent)
      parent = byId.get(parent)?.parent_task_id ?? null
    }
    return true
  })
  const relativeId = position === 'above' ? selected[0].id : roots[roots.length - 1].id
  return { ...taskInsertionOrder(tasks, relativeId, position), relativeId, count: selected.length }
}
