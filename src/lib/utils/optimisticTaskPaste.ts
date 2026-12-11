import { sideTaskInput } from './sideTasks.ts'
import type { Task } from '../../types/database.ts'

type TaskDraft = Pick<Task, 'project_id' | 'name'> & Partial<Omit<Task, 'id'>>

export async function pasteTasksOptimistically(rows: TaskDraft[], actions: {
  apply: (tasks: Task[]) => void
  save: (tasks: Task[]) => Promise<Task[]>
  rollback: (ids: string[]) => void
}, makeId = () => crypto.randomUUID()) {
  const now = new Date().toISOString()
  const tasks: Task[] = rows.map(row => ({
    phase_id: null, parent_task_id: null, description: null, assignee_id: null, vendor_id: null,
    start_date: null, end_date: null, progress: 0, status: 'not_started',
    display_order: 0, dependencies: [], version: 1, updated_by: null,
    created_at: now, updated_at: now, ...sideTaskInput(row), id: makeId(),
  }))
  actions.apply(tasks)
  try {
    const saved = await actions.save(tasks)
    actions.apply(saved)
    return saved
  } catch (error) {
    actions.rollback(tasks.map(task => task.id))
    throw error
  }
}
