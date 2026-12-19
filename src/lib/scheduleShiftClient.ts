import { taskEditSession, taskRequest } from './taskMutationClient'
import { projectHistory } from './utils/editHistory'
import { isScheduleAnchor, planScheduleShift, type ScheduleShiftOptions, type ScheduleDateChange } from './utils/scheduleShift'
import { DEFAULT_CALENDAR_STYLE } from './utils/calendarStyle'
import { useBarAppearanceStore } from '@/store/barAppearanceStore'
import { useProjectStore } from '@/store/projectStore'
import { useTaskStore } from '@/store/taskStore'

export async function shiftSchedule(projectId: string, anchorId: string, targetDate: string, options: ScheduleShiftOptions, expected: ScheduleDateChange[]) {
  const state = useProjectStore.getState()
  if (state.currentProject?.id !== projectId || !['owner', 'editor'].includes(state.permissions?.role ?? '')) throw new Error('工程を移動する権限がありません。')
  const session = taskEditSession(projectId)
  const appearance = useBarAppearanceStore.getState()
  if (appearance.preferences[projectId]?.scheduleAnchorTaskId !== anchorId || appearance.status[projectId]?.saving || appearance.status[projectId]?.error) throw new Error('工程の基準の保存状態を確認してから、もう一度操作してください。')
  if (!session || session.snapshot().pending || session.snapshot().error) throw new Error('変更の保存が完了してから工程を移動してください。')
  const tasks = session.tasks.filter(task => task.project_id === projectId)
  if (!isScheduleAnchor(tasks, anchorId)) throw new Error('工程の基準となるマイルストーンを指定し直してください。')
  const calendarStyle = appearance.preferences[projectId]?.calendarStyle ?? DEFAULT_CALENDAR_STYLE
  const plan = planScheduleShift(tasks, anchorId, targetDate, options, calendarStyle)
  const signature = (changes: ScheduleDateChange[]) => JSON.stringify([...changes].sort((a, b) => a.id.localeCompare(b.id)))
  if (signature(plan.changes) !== signature(expected)) throw new Error('工程が変更されました。移動内容を確認し直してください。')
  const history = projectHistory(projectId)
  history.beginGesture()
  try {
    for (const change of plan.changes) {
      const task = tasks.find(task => task.id === change.id)!
      const response = await taskRequest('/api/tasks', { method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...change, version: task.version }) })
      if (!response.ok) throw new Error('工程の日付を変更できませんでした。')
    }
    useTaskStore.getState().setTasks([...session.tasks])
  } finally { history.endGesture() }
}
