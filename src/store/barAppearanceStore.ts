import { create } from 'zustand'
import { readBarPreferences, type BarPreferences } from '@/lib/utils/barAppearance'
import { withLegacyCollapsedPhases } from '@/lib/utils/collapsedPreferences'
import { SharedAppearanceClient } from '@/lib/utils/sharedAppearanceClient'

interface BarAppearanceStore {
  preferences: Record<string, BarPreferences>
  status: Record<string, { error: string | null; loading: boolean; saving: boolean }>
  load: (key: string, legacyKey?: string, legacyCollapseKey?: string) => Promise<boolean>
  save: (key: string, preferences: BarPreferences) => Promise<boolean>
}
export const useBarAppearanceStore = create<BarAppearanceStore>(() => ({
  preferences: {},
  status: {},
  load: async (key, legacyKey, legacyCollapseKey): Promise<boolean> => {
    const loaded = await persistence.load(key)
    if (!loaded || !legacyKey) return loaded
    const current = useBarAppearanceStore.getState().preferences[key]
    let preferences = current
    try {
      const stored = persistence.isEmpty(key) ? localStorage.getItem(legacyKey) : null
      if (stored) preferences = readBarPreferences(JSON.parse(stored))
    } catch { /* Invalid legacy appearance must not prevent importing row folding. */ }
    try {
      const stored = legacyCollapseKey ? localStorage.getItem(legacyCollapseKey) : null
      if (stored) preferences = withLegacyCollapsedPhases(preferences, JSON.parse(stored))
    } catch { /* DB settings remain available without valid browser storage. */ }
    return preferences === current ? loaded : persistence.save(key, preferences)
  },
  save: (key, preferences) => persistence.save(key, preferences),
}))

const persistence = new SharedAppearanceClient(readBarPreferences,
  (key, preferences) => useBarAppearanceStore.setState(state => ({ preferences: { ...state.preferences, [key]: preferences } })),
  (key, error, loading, saving) => useBarAppearanceStore.setState(state => ({ status: { ...state.status, [key]: { error, loading, saving } } })),
)
