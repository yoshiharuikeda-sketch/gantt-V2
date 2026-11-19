import type { UserRole } from '../../types/database.ts'

export function canEditVendorCompany(actorRole: UserRole | null, targetRole: UserRole) {
  return actorRole === 'owner' && targetRole === 'vendor'
}

export function parseVendorCompany(value: unknown): string | null {
  if (typeof value !== 'string' || value.trim().length > 200) throw new Error('会社名は200文字以内で入力してください。')
  return value.trim() || null
}
