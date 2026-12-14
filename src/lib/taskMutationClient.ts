import { revealSideTasks } from '@/hooks/useProjectViewState'
import { sideTaskInput } from '@/lib/utils/sideTasks'
import { TaskEditSession } from '@/lib/utils/taskEditSession'
import { projectHistory, resetEditHistories } from '@/lib/utils/editHistory'
import { useTaskStore } from '@/store/taskStore'
import { useProjectStore } from '@/store/projectStore'
import type { Task } from '@/types'

const sessions = new Map<string, TaskEditSession>()
let warningInstalled = false
let sessionUserId: string | undefined

export function initializeTaskEdits(projectId: string, tasks: Task[], userId?: string) {
  if (userId && sessionUserId && userId !== sessionUserId) {
    for (const session of sessions.values()) session.dispose()
    sessions.clear(); resetEditHistories()
  }
  if (userId) sessionUserId = userId
  if (!warningInstalled && typeof window !== 'undefined') {
    warningInstalled = true
    window.addEventListener('beforeunload', event => {
      if (![...sessions.values()].some(session => session.snapshot().pending)) return
      event.preventDefault(); event.returnValue = ''
    })
  }
  let session = sessions.get(projectId)
  if (!session) {
    session = new TaskEditSession(projectId, tasks, projectHistory(projectId),
      (input, init) => fetch(input, init), rows => {
        if (useProjectStore.getState().currentProject?.id === projectId) useTaskStore.getState().setTasks(rows)
      })
    sessions.set(projectId, session)
  } else void session.refresh()
  return session
}

export function taskEditSession(projectId: string) { return sessions.get(projectId) }

export function patchTasks(patches: (Partial<Task> & Pick<Task, 'id'>)[]) {
  const projectId = useProjectStore.getState().currentProject?.id
  if (!projectId) return Promise.reject(new Error('プロジェクトが選択されていません。'))
  const session = sessions.get(projectId) ?? initializeTaskEdits(projectId, useTaskStore.getState().tasks)
  return session.patchMany(patches)
}

export function taskRequest(input: string, init: RequestInit): Promise<Response> {
  const projectId = useProjectStore.getState().currentProject?.id
  if (!projectId) return Promise.reject(new Error('プロジェクトが選択されていません。'))
  if (input === '/api/tasks' && typeof init.body === 'string' && (init.method === 'POST' || init.method === 'PATCH')) {
    const body = JSON.parse(init.body) as Partial<Task> & { tasks?: Partial<Task>[] }
    const rows = body.tasks ?? [body]
    if (rows.some(row => sideTaskInput(row).is_side_task)) revealSideTasks(projectId)
  }
  const session = sessions.get(projectId) ?? initializeTaskEdits(projectId, useTaskStore.getState().tasks)
  return session.request(input, init)
}
