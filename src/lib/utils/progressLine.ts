const DAY = 86_400_000

export function taskProgressOffset(task: { start_date: string | null; end_date: string | null; progress: number }, today?: string): number | null {
  if (!task.start_date || !task.end_date || !Number.isFinite(task.progress)) return null
  const start = Date.parse(`${task.start_date}T00:00:00Z`), end = Date.parse(`${task.end_date}T00:00:00Z`)
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null
  if (task.progress === 0 && today && task.start_date > today) return null
  return ((end - start) / DAY + 1) * Math.min(100, Math.max(0, task.progress)) / 100
}
