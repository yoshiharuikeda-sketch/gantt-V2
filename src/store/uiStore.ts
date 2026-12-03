import { create } from 'zustand'
import type { ViewMode, GanttColKey } from '@/types'

interface UiStore {
  viewMode: ViewMode
  dayWidth: number
  ganttColumns: GanttColKey[]
  showGanttWbs: boolean
  setShowGanttWbs: (show: boolean) => void
  setViewMode: (mode: ViewMode) => void
  setDayWidth: (width: number) => void
  setGanttColumns: (columns: GanttColKey[]) => void
}

export const useUiStore = create<UiStore>((set) => ({
  viewMode: 'gantt',
  dayWidth: 14,
  ganttColumns: ['name', 'start_date', 'end_date', 'assignee', 'progress'],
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
}))
