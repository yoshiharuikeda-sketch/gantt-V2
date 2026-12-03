import { create } from 'zustand'
import { readBarPreferences, type BarPreferences } from '@/lib/utils/barAppearance'
import { SharedAppearanceClient } from '@/lib/utils/sharedAppearanceClient'

interface BarAppearanceStore {
  preferences: Record<string, BarPreferences>
  status: Record<string, { error: string | null; loading: boolean; saving: boolean }>
  load: (key: string, legacyKey?: string) => Promise<boolean>
  save: (key: string, preferences: BarPreferences) => Promise<boolean>
}
export const useBarAppearanceStore = create<BarAppearanceStore>(() => ({
  preferences: {},
  status: {},
  load: async (key, legacyKey) => {
    const loaded = await persistence.load(key)
    if (loaded && legacyKey && persistence.isEmpty(key)) {
      let stored: string | null = null
      try { stored = localStorage.getItem(legacyKey) } catch { /* DB settings remain available without browser storage. */ }
      if (stored) {
        try { return await persistence.save(key, readBarPreferences(JSON.parse(stored))) }
        catch { /* Ignore malformed legacy settings. */ }
      }
    }
    return loaded
  },
  save: (key, preferences) => persistence.save(key, preferences),
}))

const persistence = new SharedAppearanceClient(readBarPreferences,
  (key, preferences) => useBarAppearanceStore.setState(state => ({ preferences: { ...state.preferences, [key]: preferences } })),
  (key, error, loading, saving) => useBarAppearanceStore.setState(state => ({ status: { ...state.status, [key]: { error, loading, saving } } })),
)
