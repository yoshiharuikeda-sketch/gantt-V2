import { create } from 'zustand'
import type { ViewMode, GanttColKey } from '@/types'
import { useProjectStore } from '@/store/projectStore'
import { projectHistory } from '@/lib/utils/editHistory'
import { changedValues } from '@/lib/utils/changedValues'
import { DEFAULT_VISIBLE_COLUMNS, normalizeVisibleColumns } from '@/lib/utils/columnPreferences'

interface UiStore {
  viewMode: ViewMode
  dayWidth: number
  ganttColumns: GanttColKey[]
  showGanttWbs: boolean
  sheetColumns: GanttColKey[]
  showSheetWbs: boolean
  setShowGanttWbs: (show: boolean, remember?: boolean) => void
  setShowSheetWbs: (show: boolean, remember?: boolean) => void
  setViewMode: (mode: ViewMode) => void
  setDayWidth: (width: number, remember?: boolean) => void
  setGanttColumns: (columns: GanttColKey[], remember?: boolean) => void
  setSheetColumns: (columns: GanttColKey[], remember?: boolean) => void
}

type ViewSettings = Pick<UiStore, 'dayWidth' | 'ganttColumns' | 'showGanttWbs' | 'sheetColumns' | 'showSheetWbs'>
function snapshotViewSettings(state: UiStore): ViewSettings {
  return {
    dayWidth: state.dayWidth,
    ganttColumns: state.ganttColumns,
    showGanttWbs: state.showGanttWbs,
    sheetColumns: state.sheetColumns,
    showSheetWbs: state.showSheetWbs,
  }
}

function changeView(patch: Partial<ViewSettings>, remember = true) {
  const before = snapshotViewSettings(useUiStore.getState())
  const after = { ...before, ...patch }
  const apply = (value: ViewSettings) => {
    const current = useUiStore.getState()
    const widthChanged = value.dayWidth !== current.dayWidth
    const ganttChanged = value.showGanttWbs !== current.showGanttWbs || JSON.stringify(value.ganttColumns) !== JSON.stringify(current.ganttColumns)
    const sheetChanged = value.showSheetWbs !== current.showSheetWbs || JSON.stringify(value.sheetColumns) !== JSON.stringify(current.sheetColumns)
    useUiStore.setState(value)
    try {
      if (widthChanged) localStorage.setItem('gantt-day-width', String(value.dayWidth))
      if (ganttChanged) localStorage.setItem('gantt-visible-columns', JSON.stringify({ columns: value.ganttColumns, showWbs: value.showGanttWbs, aligned: true }))
      if (sheetChanged) localStorage.setItem('sheet-visible-columns', JSON.stringify({ columns: value.sheetColumns, showWbs: value.showSheetWbs, aligned: true }))
    } catch { /* Display remains usable without browser storage. */ }
  }
  if (remember) {
    const projectId = useProjectStore.getState().currentProject?.id
    if (projectId) projectHistory(projectId).record({ key: 'view:settings', before: JSON.stringify(before), after: JSON.stringify(after),
      apply: (value, previous) => {
        const current = snapshotViewSettings(useUiStore.getState())
        apply(changedValues(current, JSON.parse(previous), JSON.parse(value)) as ViewSettings)
      } })
  }
  apply(after)
}

export const useUiStore = create<UiStore>((set) => ({
  viewMode: 'gantt',
  dayWidth: 14,
  ganttColumns: [...DEFAULT_VISIBLE_COLUMNS],
  showGanttWbs: true,
  sheetColumns: [...DEFAULT_VISIBLE_COLUMNS],
  showSheetWbs: true,
  setShowGanttWbs: (showGanttWbs, remember) => changeView({ showGanttWbs }, remember),
  setShowSheetWbs: (showSheetWbs, remember) => changeView({ showSheetWbs }, remember),

  setViewMode: (viewMode) => set({ viewMode }),
  setDayWidth: (width, remember) => {
    if (!Number.isFinite(width) || width <= 0) return
    const dayWidth = width
    changeView({ dayWidth }, remember)
  },
  setGanttColumns: (ganttColumns, remember) => changeView({ ganttColumns: normalizeVisibleColumns(ganttColumns) }, remember),
  setSheetColumns: (sheetColumns, remember) => changeView({ sheetColumns: normalizeVisibleColumns(sheetColumns) }, remember),
}))
