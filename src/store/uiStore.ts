import { create } from 'zustand'
import type { ViewMode, GanttColKey } from '@/types'
import { useProjectStore } from '@/store/projectStore'
import { projectHistory } from '@/lib/utils/editHistory'
import { changedValues } from '@/lib/utils/changedValues'

interface UiStore {
  viewMode: ViewMode
  dayWidth: number
  ganttColumns: GanttColKey[]
  showGanttWbs: boolean
  setShowGanttWbs: (show: boolean, remember?: boolean) => void
  setViewMode: (mode: ViewMode) => void
  setDayWidth: (width: number, remember?: boolean) => void
  setGanttColumns: (columns: GanttColKey[], remember?: boolean) => void
}

type ViewSettings = Pick<UiStore, 'dayWidth' | 'ganttColumns' | 'showGanttWbs'>
function changeView(patch: Partial<ViewSettings>, remember = true) {
  const { dayWidth, ganttColumns, showGanttWbs } = useUiStore.getState()
  const before = { dayWidth, ganttColumns, showGanttWbs }, after = { ...before, ...patch }
  const apply = (value: ViewSettings) => {
    useUiStore.setState(value)
    try {
      localStorage.setItem('gantt-day-width', String(value.dayWidth))
      localStorage.setItem('gantt-visible-columns', JSON.stringify({ columns: value.ganttColumns, showWbs: value.showGanttWbs }))
    } catch { /* Display remains usable without browser storage. */ }
  }
  if (remember) {
    const projectId = useProjectStore.getState().currentProject?.id
    if (projectId) projectHistory(projectId).record({ key: 'view:settings', before: JSON.stringify(before), after: JSON.stringify(after),
      apply: (value, previous) => {
        const { dayWidth, ganttColumns, showGanttWbs } = useUiStore.getState()
        apply(changedValues({ dayWidth, ganttColumns, showGanttWbs }, JSON.parse(previous), JSON.parse(value)) as ViewSettings)
      } })
  }
  apply(after)
}

export const useUiStore = create<UiStore>((set) => ({
  viewMode: 'gantt',
  dayWidth: 14,
  ganttColumns: ['name', 'start_date', 'end_date', 'assignee', 'delay_days', 'progress'],
  showGanttWbs: true,
  setShowGanttWbs: (showGanttWbs, remember) => changeView({ showGanttWbs }, remember),

  setViewMode: (viewMode) => set({ viewMode }),
  setDayWidth: (width, remember) => {
    if (!Number.isFinite(width) || width <= 0) return
    const dayWidth = width
    changeView({ dayWidth }, remember)
  },
  setGanttColumns: (ganttColumns, remember) => changeView({ ganttColumns: [...new Set<GanttColKey>(['name', ...ganttColumns])] }, remember),
}))
