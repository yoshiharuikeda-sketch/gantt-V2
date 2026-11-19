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
