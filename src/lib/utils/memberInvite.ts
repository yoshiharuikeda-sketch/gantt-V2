export function normalizeInviteEmail(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const email = value.trim().toLowerCase()
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null
}

export function classifyInviteResult(data: unknown, error: { message: string } | null): 'success' | 'pending' | 'duplicate' | 'error' {
  const result = data && typeof data === 'object' ? data as Record<string, unknown> : null
  const message = error?.message ?? result?.error
  if (message === 'User not found') return 'pending'
  if (message === 'Already a member') return 'duplicate'
  if (error || message) return 'error'
  return result?.success === true && typeof result.member_id === 'string' ? 'success' : 'error'
}
