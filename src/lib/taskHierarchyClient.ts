import { useTaskStore } from '@/store/taskStore'
import type { Task } from '@/types'
import type { HierarchyPosition } from '@/lib/utils/taskHierarchy'

export async function saveHierarchy(projectId: string, positions: HierarchyPosition[], expected: HierarchyPosition[]) {
  const tasks = useTaskStore.getState().tasks
  if (tasks.length !== expected.length || expected.some(p => {
    const task = tasks.find(t => t.id === p.id)
    return !task || task.parent_task_id !== p.parent_task_id || task.display_order !== p.display_order
  })) throw new Error('階層が更新されています。画面を再読み込みしてやり直してください。')
  const res = await fetch('/api/tasks/hierarchy', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ projectId, positions, versions: tasks.map(t => ({ id: t.id, version: t.version })) }),
  })
  const body = await res.json() as { data?: Task[]; error?: string }
  if (!res.ok || !body.data) throw new Error(body.error ?? '階層を変更できませんでした。')
  useTaskStore.getState().setTasks(body.data)
}
