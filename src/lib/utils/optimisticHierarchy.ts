import type { Task } from '../../types/database.ts'
import type { HierarchyPosition } from './taskHierarchy.ts'

export async function changeHierarchyOptimistically(tasks: Task[], positions: HierarchyPosition[], actions: {
  apply: (tasks: Task[]) => void
  current: () => Task[]
  save: () => Promise<Task[]>
}) {
  const byId = new Map(positions.map(position => [position.id, position]))
  const optimistic = tasks.map(task => ({ ...task, ...byId.get(task.id) }))
  actions.apply(optimistic)
  try {
    return await actions.save()
  } catch (error) {
    actions.apply(actions.current().map(task => {
      const pending = optimistic.find(row => row.id === task.id)
      const previous = tasks.find(row => row.id === task.id)
      return previous && pending && task.parent_task_id === pending.parent_task_id && task.display_order === pending.display_order
        ? { ...task, parent_task_id: previous.parent_task_id, display_order: previous.display_order } : task
    }))
    throw error
  }
}
