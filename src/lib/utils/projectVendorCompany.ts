import { isRequestId } from './vendorUpdateRequest.ts'

export function parseCompanyName(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 200) throw new Error('会社名は1〜200文字で入力してください。')
  return value.trim()
}

export function parseCompanyScope(value: unknown): string[] | null {
  if (value === null) return null
  if (!Array.isArray(value) || !value.every(isRequestId)) throw new Error('閲覧範囲の指定が不正です。')
  return [...new Set(value as string[])]
}
