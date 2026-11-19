export const MAX_PROJECT_TITLE_LENGTH = 120

export function normalizeProjectTitle(value: unknown): string | null {
  if (value === null) return null
  if (typeof value !== 'string' || value.length > MAX_PROJECT_TITLE_LENGTH || /[\u0000-\u001f\u007f]/.test(value)) {
    throw new Error('タイトルは改行なしの120文字以内で入力してください。')
  }
  return value.trim() || null
}
