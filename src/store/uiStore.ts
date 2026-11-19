import { create } from 'zustand'
import type { ViewMode, GanttColKey } from '@/types'

interface UiStore {
  viewMode: ViewMode
  dayWidth: number
  ganttColumns: GanttColKey[]
  showGanttWbs: boolean
  setShowGanttWbs: (show: boolean) => void
  collapsedPhaseIds: Set<string>
  collapseStorageKey: string | null
  loadCollapsedPhases: (userId: string, projectId: string) => void

  setViewMode: (mode: ViewMode) => void
  setDayWidth: (width: number) => void
  setGanttColumns: (columns: GanttColKey[]) => void
  togglePhaseCollapse: (phaseId: string) => void
}

export const useUiStore = create<UiStore>((set) => ({
  viewMode: 'gantt',
  dayWidth: 14,
  ganttColumns: ['name', 'start_date', 'end_date', 'assignee', 'progress'],
  collapsedPhaseIds: new Set<string>(),
  collapseStorageKey: null,
  loadCollapsedPhases: (userId, projectId) => {
    const collapseStorageKey = `gantt-collapsed:${userId}:${projectId}`
    let ids: string[] = []
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(collapseStorageKey) ?? '[]')
      if (Array.isArray(stored)) ids = stored.filter((id): id is string => typeof id === 'string')
    } catch { /* Storage may be unavailable or contain invalid data. */ }
    set({ collapseStorageKey, collapsedPhaseIds: new Set(ids) })
  },
  showGanttWbs: true,
  setShowGanttWbs: (showGanttWbs) => set({ showGanttWbs }),

  setViewMode: (viewMode) => set({ viewMode }),
  setDayWidth: (width) => {
    if (!Number.isFinite(width) || width <= 0) return
    const dayWidth = width
    set({ dayWidth })
    try { localStorage.setItem('gantt-day-width', String(dayWidth)) }
    catch { /* Keep zoom usable when browser storage is unavailable. */ }
  },
  setGanttColumns: (ganttColumns) => set({ ganttColumns: [...new Set<GanttColKey>(['name', ...ganttColumns])] }),
  togglePhaseCollapse: (phaseId) =>
    set((state) => {
      const next = new Set(state.collapsedPhaseIds)
      if (next.has(phaseId)) next.delete(phaseId)
      else next.add(phaseId)
      try {
        if (state.collapseStorageKey) localStorage.setItem(state.collapseStorageKey, JSON.stringify([...next]))
      } catch { /* Keep folding usable when browser storage is unavailable. */ }
      return { collapsedPhaseIds: next }
    }),
}))
