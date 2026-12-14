export type ProgressReport = {
  start_date: string | null; end_date: string | null; progress: number
  delay_days?: number | null; progress_reported_at?: string | null; status?: string
}
const DAY = 86_400_000
export function japanDate(now = new Date()): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}
const dateNumber = (date: string) => Date.parse(`${date}T00:00:00Z`) / DAY
export function normalizeProgressReport<T extends Partial<ProgressReport>>(current: ProgressReport, updates: T, now = new Date()): T & { progress?: number; delay_days?: number | null; progress_reported_at?: string | null } {
  if (updates.progress_reported_at !== undefined || (updates.progress === undefined && updates.delay_days === undefined)) return updates
  const next = { ...current, ...updates }
  const result: T & { progress?: number; delay_days?: number | null; progress_reported_at?: string | null } = { ...updates, progress_reported_at: now.toISOString() }
  const fromDelay = updates.delay_days !== undefined && (updates.progress === undefined || updates.delay_days !== current.delay_days)
  if (fromDelay && updates.delay_days === null) return { ...result, progress_reported_at: null }
  if (!next.start_date || !next.end_date) return result
  const duration = dateNumber(next.end_date) - dateNumber(next.start_date) + 1
  const elapsed = Math.max(0, dateNumber(japanDate(now)) - dateNumber(next.start_date) + 1)
  if (!Number.isFinite(duration) || !Number.isFinite(elapsed) || duration < 1) return result
  if (fromDelay && typeof updates.delay_days === 'number') result.progress = Math.round(Math.max(0, Math.min(100, (elapsed - updates.delay_days) / duration * 100)))
  else if (typeof updates.progress === 'number') result.delay_days = Math.round(elapsed - duration * updates.progress / 100)
  return result
}
export function isProgressStale(task: Pick<ProgressReport, 'progress_reported_at' | 'status' | 'progress' | 'delay_days'>, days: number | null | undefined = 7, now = new Date()): boolean {
  if (days === null || task.status === 'completed' || task.progress >= 100) return false
  if (!task.progress_reported_at) return task.delay_days != null || task.progress > 0
  const age = dateNumber(japanDate(now)) - dateNumber(japanDate(new Date(task.progress_reported_at)))
  return Number.isFinite(age) && age >= days
}
export function validProgressReviewDays(value: unknown): value is number | null {
  return value === null || (typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 3650)
}
