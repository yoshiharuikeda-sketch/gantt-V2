import type { Task } from '../../types/database.ts'

export function sideTaskInput<T extends { name?: string; is_side_task?: boolean }>(input: T): T & { is_side_task?: boolean } {
  if (input.is_side_task !== undefined && typeof input.is_side_task !== 'boolean') {
    throw new Error('サイドタスクの区分が不正です。')
  }
  if (typeof input.name !== 'string') return input
  const name = input.name.trim()
  if (!/^(!!|！！)/.test(name)) return { ...input, name }
  const stripped = name.replace(/^(?:(?:!!|！！)\s*)+/, '')
  if (!stripped) throw new Error('サイドタスク名を入力してください。')
  return { ...input, name: stripped, is_side_task: true }
}

export function filterSideTasks<T extends Pick<Task, 'is_side_task'>>(tasks: T[], showSideTasks: boolean): T[] {
  return showSideTasks ? tasks : tasks.filter(task => !task.is_side_task)
}

export const SIDE_TASK_COLOR = 'light-dark(#5d788d, #a0b8cd)'
export const SIDE_TASK_TEXT_STYLE = { fontStyle: 'italic', color: SIDE_TASK_COLOR, fontWeight: 400 } as const
