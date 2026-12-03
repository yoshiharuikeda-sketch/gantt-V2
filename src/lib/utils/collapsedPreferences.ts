import type { BarPreferences } from './barAppearance.ts'

export function readCollapsedPhaseIds(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return [...new Set(value.filter((id): id is string => typeof id === 'string' && id.length > 0 && id.length <= 100))].slice(0, 5000)
}

export function withLegacyCollapsedPhases(preferences: BarPreferences, legacy: unknown): BarPreferences {
  if (preferences.collapsedPhaseIds !== undefined || !Array.isArray(legacy)) return preferences
  return { ...preferences, collapsedPhaseIds: readCollapsedPhaseIds(legacy) }
}

export function toggleCollapsedPhase(preferences: BarPreferences, id: string): BarPreferences {
  const ids = new Set(preferences.collapsedPhaseIds ?? [])
  if (ids.has(id)) ids.delete(id)
  else ids.add(id)
  return { ...preferences, collapsedPhaseIds: readCollapsedPhaseIds([...ids]) }
}
