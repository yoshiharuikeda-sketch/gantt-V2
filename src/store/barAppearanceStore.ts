import { create } from 'zustand'
import { DEFAULT_BAR_PREFERENCES, readBarPreferences, type BarPreferences } from '@/lib/utils/barAppearance'

interface BarAppearanceStore {
  preferences: Record<string, BarPreferences>
  load: (key: string) => void
  save: (key: string, preferences: BarPreferences) => void
}
export const useBarAppearanceStore = create<BarAppearanceStore>((set) => ({
  preferences: {},
  load: (key) => {
    let preferences = DEFAULT_BAR_PREFERENCES
    try { preferences = readBarPreferences(JSON.parse(localStorage.getItem(key) ?? 'null')) }
    catch { /* Invalid or unavailable storage falls back to the standard appearance. */ }
    set(s => ({ preferences: { ...s.preferences, [key]: preferences } }))
  },
  save: (key, preferences) => {
    set(s => ({ preferences: { ...s.preferences, [key]: preferences } }))
    try { localStorage.setItem(key, JSON.stringify(preferences)) }
    catch { /* Display changes remain usable when browser storage is unavailable. */ }
  },
}))
