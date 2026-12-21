import type { Json, Task, TaskReview, TaskStatus } from '../../types/database'
import { TASK_STATUS_ORDER } from './taskStatus.ts'

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i

export type ReviewEntry = {
  name: string
  status: TaskStatus
  progress: number
  checked: boolean
  memo: string
  action: string
  assignees: string[]
  due: string
  carry: boolean
}
export type ReviewEntries = Record<string, ReviewEntry>

export function validReviewDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value
}

export function readReviewEntries(value: Json): ReviewEntries {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid entries')
  const entries: ReviewEntries = {}
  for (const [id, item] of Object.entries(value)) {
    if (!uuid.test(id) || !item || typeof item !== 'object' || Array.isArray(item)) throw new Error('Invalid task')
    const { name, status, progress, checked, memo, action, assignees, due, carry } = item
    if (typeof name !== 'string' || name.length > 1000 || typeof status !== 'string' || !TASK_STATUS_ORDER.includes(status as TaskStatus)
      || typeof progress !== 'number' || !Number.isInteger(progress) || progress < 0 || progress > 100
      || typeof checked !== 'boolean' || typeof carry !== 'boolean' || typeof memo !== 'string' || memo.length > 10000
      || typeof action !== 'string' || action.length > 10000 || !Array.isArray(assignees) || assignees.length > 100
      || !assignees.every((id): id is string => typeof id === 'string' && uuid.test(id))
      || typeof due !== 'string' || (due !== '' && !validReviewDate(due))) throw new Error('Invalid entry')
    entries[id] = { name, status: status as TaskStatus, progress, checked, memo, action, assignees: [...new Set(assignees)], due, carry }
  }
  return entries
}

/** Newer records take precedence, including intentionally cleared assignees and deadlines. */
export function previousReviewEntries(reviews: Pick<TaskReview, 'review_date' | 'entries'>[], date: string): ReviewEntries {
  const result: ReviewEntries = {}
  for (const review of [...reviews].filter(review => review.review_date < date).sort((a, b) => a.review_date.localeCompare(b.review_date))) {
    Object.assign(result, readReviewEntries(review.entries))
  }
  return result
}

export function initialReviewEntry(task: Pick<Task, 'name' | 'status' | 'progress'>, previous?: ReviewEntry): ReviewEntry {
  const inherit = task.status !== 'completed' && previous?.status !== 'completed'
  return {
    name: task.name, status: task.status, progress: task.progress, checked: false, memo: '', action: '',
    assignees: inherit ? [...(previous?.assignees ?? [])] : [],
    due: '',
    carry: task.status !== 'completed',
  }
}


export function nextReviewDraftDate(reviews: Pick<TaskReview, 'review_date'>[], today: string): string {
  const latest = reviews.reduce((value, review) => review.review_date > value ? review.review_date : value, '')
  if (latest < today) return today
  const date = new Date(latest + 'T00:00:00Z')
  date.setUTCDate(date.getUTCDate() + 1)
  return date.toISOString().slice(0, 10)
}
