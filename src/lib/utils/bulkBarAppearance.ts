import { resolvedBarPattern } from './barAppearance.ts'
import type { BarAppearance, BarPreferences } from './barAppearance.ts'

export function selectBar(ids: string[], id: string, additive: boolean) {
  return additive ? ids.includes(id) ? ids.filter(value => value !== id) : [...ids, id] : [id]
}

export function applyBarAppearance(preferences: BarPreferences, ids: string[], patch: Partial<BarAppearance>, reset: (keyof BarAppearance)[] = []): BarPreferences {
  const tasks = { ...preferences.tasks }
  for (const id of new Set(ids)) {
    const appearance = { ...tasks[id], ...patch }
    for (const key of reset) delete appearance[key]
    tasks[id] = appearance
  }
  return { ...preferences, tasks }
}

export function barContextTargets(selectedIds: string[], clickedId: string) {
  return selectedIds.includes(clickedId) ? selectedIds : [clickedId]
}

export type BarAppearanceSnapshot = Pick<BarPreferences, 'defaults' | 'groupDefaults' | 'milestoneDefaults' | 'tasks'>

export function appearanceSnapshot(preferences: BarPreferences): BarAppearanceSnapshot {
  return structuredClone({ defaults: preferences.defaults, groupDefaults: preferences.groupDefaults, ...(preferences.milestoneDefaults ? { milestoneDefaults: preferences.milestoneDefaults } : {}), tasks: preferences.tasks })
}

export function restoreAppearance(preferences: BarPreferences, snapshot: BarAppearanceSnapshot): BarPreferences {
  const restored = { ...preferences, ...structuredClone(snapshot) }
  if (!snapshot.milestoneDefaults) delete restored.milestoneDefaults
  return restored
}

export function sharedBarAppearance(preferences: BarPreferences, ids: string[], groupIds: string[] = [], milestoneIds: string[] = []) {
  const groups = new Set(groupIds)
  const milestones = new Set(milestoneIds)
  const appearances = ids.map(id => ({
    barPattern: undefined as BarAppearance['barPattern'], color: null, style: 'standard' as const, linePattern: 'solid' as const, lineEndCap: 'none' as const, labelColor: null, labelAlign: 'center' as const, hidden: false, showDates: false, milestoneShape: 'diamond' as const, milestoneSize: 'normal' as const,
    ...(groups.has(id) ? preferences.groupDefaults : preferences.defaults), ...(milestones.has(id) ? preferences.milestoneDefaults : {}), ...preferences.tasks[id],
  }))
  const value = appearances[0] ?? { barPattern: undefined as BarAppearance['barPattern'], color: null, style: 'standard' as const, linePattern: 'solid' as const, lineEndCap: 'none' as const, labelColor: null, labelAlign: 'center' as const, hidden: false, showDates: false, milestoneShape: 'diamond' as const, milestoneSize: 'normal' as const }
  const mixed = (['color', 'style', 'linePattern', 'lineEndCap', 'labelColor', 'labelAlign', 'hidden', 'showDates', 'milestoneShape', 'milestoneSize', 'barPattern'] as const)
    .filter(key => key !== 'barPattern' && appearances.some(appearance => appearance[key] !== value[key]))
  if (appearances.some(appearance => resolvedBarPattern(appearance) !== resolvedBarPattern(value))) mixed.push('barPattern')
  return { value, mixed }
}

export function resetBarAppearance(preferences: BarPreferences, ids: string[]): BarPreferences {
  const tasks = { ...preferences.tasks }
  for (const id of ids) delete tasks[id]
  return { ...preferences, tasks }
}
