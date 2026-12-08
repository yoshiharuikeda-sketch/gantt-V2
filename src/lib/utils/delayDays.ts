export function parseDelayDays(value: string): number | null | undefined {
  const text = value.trim()
  if (!text) return null
  if (!/^[+-]?\d+$/.test(text)) return undefined
  const days = Number(text)
  return isDelayDays(days) ? days : undefined
}

export function isDelayDays(value: unknown): value is number | null {
  return value === null || (typeof value === 'number' && Number.isInteger(value) && Math.abs(value) <= 2147483647)
}

export function formatDelayDays(value: number | null | undefined): string {
  return value == null ? '' : value > 0 ? `+${value}` : String(value)
}

// Calendar days relative to today's centre; null means no report, not zero delay.
export function taskDelayOffset(task: { delay_days?: number | null }): number | null {
  if (task.delay_days == null || !isDelayDays(task.delay_days)) return null
  return task.delay_days === 0 ? 0 : -task.delay_days
}
