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
