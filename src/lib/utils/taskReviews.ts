import type { Json, Task, TaskReview, TaskStatus } from '../../types/database'
import { TASK_STATUS_ORDER } from './taskStatus.ts'
import { addCalendarMonths, validIsoDate } from './elapsedTime.ts'

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i

export const REVIEW_HEALTH_ORDER = ['unassessed', 'healthy', 'attention', 'critical'] as const
export type ReviewHealth = typeof REVIEW_HEALTH_ORDER[number]
export type ReviewHealthFilter = ReviewHealth | 'all' | 'issues'

export const REVIEW_HEALTH_LABELS: Record<ReviewHealth, { ja: string; en: string }> = {
  unassessed: { ja: '未評価', en: 'Unassessed' },
  healthy: { ja: '順調', en: 'On track' },
  attention: { ja: '要注意', en: 'At risk' },
  critical: { ja: '要対応', en: 'Action needed' },
}

export const REVIEW_HEALTH_DOT_CLASSES: Record<ReviewHealth, string> = {
  unassessed: 'bg-slate-400',
  healthy: 'bg-emerald-500',
  attention: 'bg-amber-500',
  critical: 'bg-red-500',
}

export function matchesReviewHealth(health: ReviewHealth, filter: ReviewHealthFilter): boolean {
  return filter === 'all' || health === filter || (filter === 'issues' && (health === 'attention' || health === 'critical'))
}

export function isNearTermReviewTask(status: TaskStatus, startDate: string | null, today: string): boolean {
  return status === 'in_progress' || (status === 'not_started' && validIsoDate(startDate) && startDate <= addCalendarMonths(today, 1))
}

export type ReviewEntry = {
  name: string
  status: TaskStatus
  health: ReviewHealth
  progress: number
  checked: boolean
  memo: string
  action: string
  assignees: string[]
  due: string
  carry: boolean
}
export type ReviewEntries = Record<string, ReviewEntry>

export type ReviewSelection = { reviewId: string; id: string; draft: ReviewEntry | null }

export function updateReviewSelectionDraft(selection: ReviewSelection, reviewId: string, taskId: string, draft: ReviewEntry | null): ReviewSelection {
  return selection.reviewId === reviewId && selection.id === taskId ? { ...selection, draft } : selection
}

export function validReviewDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value
}

export function readReviewEntries(value: Json): ReviewEntries {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid entries')
  const entries: ReviewEntries = {}
  for (const [id, item] of Object.entries(value)) {
    if (!uuid.test(id) || !item || typeof item !== 'object' || Array.isArray(item)) throw new Error('Invalid task')
    const { name, status, health = 'unassessed', progress, checked, memo, action, assignees, due, carry } = item
    if (typeof name !== 'string' || name.length > 1000 || typeof status !== 'string' || !TASK_STATUS_ORDER.includes(status as TaskStatus)
      || typeof health !== 'string' || !REVIEW_HEALTH_ORDER.includes(health as ReviewHealth)
      || typeof progress !== 'number' || !Number.isInteger(progress) || progress < 0 || progress > 100
      || typeof checked !== 'boolean' || typeof carry !== 'boolean' || typeof memo !== 'string' || memo.length > 10000
      || typeof action !== 'string' || action.length > 10000 || !Array.isArray(assignees) || assignees.length > 100
      || !assignees.every((id): id is string => typeof id === 'string' && uuid.test(id))
      || typeof due !== 'string' || (due !== '' && !validReviewDate(due))) throw new Error('Invalid entry')
    entries[id] = { name, status: status as TaskStatus, health: health as ReviewHealth, progress, checked, memo, action, assignees: [...new Set(assignees)], due, carry }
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
    name: task.name, status: task.status, health: inherit ? previous?.health ?? 'unassessed' : 'unassessed', progress: task.progress, checked: false, memo: '', action: '',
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
