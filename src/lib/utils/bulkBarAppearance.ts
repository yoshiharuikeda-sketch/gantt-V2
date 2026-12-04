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

export type BarAppearanceSnapshot = Pick<BarPreferences, 'defaults' | 'groupDefaults' | 'tasks'>

export function appearanceSnapshot(preferences: BarPreferences): BarAppearanceSnapshot {
  return structuredClone({ defaults: preferences.defaults, groupDefaults: preferences.groupDefaults, tasks: preferences.tasks })
}

export function restoreAppearance(preferences: BarPreferences, snapshot: BarAppearanceSnapshot): BarPreferences {
  return { ...preferences, ...structuredClone(snapshot) }
}

export function sharedBarAppearance(preferences: BarPreferences, ids: string[], groupIds: string[] = []) {
  const groups = new Set(groupIds)
  const appearances = ids.map(id => ({
    color: null, style: 'standard' as const, linePattern: 'solid' as const, lineEndCap: 'none' as const, labelColor: null, labelAlign: 'center' as const, hidden: false,
    ...(groups.has(id) ? preferences.groupDefaults : preferences.defaults), ...preferences.tasks[id],
  }))
  const value = appearances[0] ?? { color: null, style: 'standard' as const, linePattern: 'solid' as const, lineEndCap: 'none' as const, labelColor: null, labelAlign: 'center' as const, hidden: false }
  const mixed = (['color', 'style', 'linePattern', 'lineEndCap', 'labelColor', 'labelAlign', 'hidden'] as const)
    .filter(key => appearances.some(appearance => appearance[key] !== value[key]))
  return { value, mixed }
}

export function resetBarAppearance(preferences: BarPreferences, ids: string[]): BarPreferences {
  const tasks = { ...preferences.tasks }
  for (const id of ids) delete tasks[id]
  return { ...preferences, tasks }
}
