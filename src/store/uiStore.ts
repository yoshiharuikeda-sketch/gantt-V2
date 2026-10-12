import { create } from 'zustand'
import type { ViewMode, GanttColKey } from '@/types'

interface UiStore {
  viewMode: ViewMode
  dayWidth: number
  ganttColumns: GanttColKey[]
  showGanttWbs: boolean
  setShowGanttWbs: (show: boolean) => void
  collapsedPhaseIds: Set<string>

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
  showGanttWbs: true,
  setShowGanttWbs: (showGanttWbs) => set({ showGanttWbs }),

  setViewMode: (viewMode) => set({ viewMode }),
  setDayWidth: (width) => {
    if (!Number.isFinite(width) || width <= 0) return
    const dayWidth = Math.min(80, width)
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
      return { collapsedPhaseIds: next }
    }),
}))
