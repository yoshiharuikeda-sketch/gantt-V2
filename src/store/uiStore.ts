import { create } from 'zustand'
import type { ViewMode, GanttColKey, CustomGanttColKey } from '@/types'
import { useProjectStore } from '@/store/projectStore'
import { projectHistory } from '@/lib/utils/editHistory'
import { changedValues } from '@/lib/utils/changedValues'
import { DEFAULT_VISIBLE_COLUMNS, normalizeVisibleColumns } from '@/lib/utils/columnPreferences'

interface UiStore {
  viewMode: ViewMode
  dayWidth: number
  ganttColumns: GanttColKey[]
  ganttKnownCustomKeys: CustomGanttColKey[]
  showGanttWbs: boolean
  sheetColumns: GanttColKey[]
  sheetKnownCustomKeys: CustomGanttColKey[]
  showSheetWbs: boolean
  taskReviewTarget: { projectId: string; taskId: string } | null
  openTaskReview: (projectId: string, taskId: string) => void
  driveMaterialsTarget: { projectId: string; taskId: string | null } | null
  setDriveMaterialsTarget: (target: UiStore['driveMaterialsTarget']) => void
  setShowGanttWbs: (show: boolean, remember?: boolean) => void
  setShowSheetWbs: (show: boolean, remember?: boolean) => void
  setViewMode: (mode: ViewMode) => void
  setDayWidth: (width: number, remember?: boolean) => void
  setGanttColumns: (columns: GanttColKey[], remember?: boolean, knownCustomKeys?: CustomGanttColKey[]) => void
  setSheetColumns: (columns: GanttColKey[], remember?: boolean, knownCustomKeys?: CustomGanttColKey[]) => void
}

type ViewSettings = Pick<UiStore, 'dayWidth' | 'ganttColumns' | 'ganttKnownCustomKeys' | 'showGanttWbs' | 'sheetColumns' | 'sheetKnownCustomKeys' | 'showSheetWbs'>
function snapshotViewSettings(state: UiStore): ViewSettings {
  return {
    dayWidth: state.dayWidth,
    ganttColumns: state.ganttColumns,
    ganttKnownCustomKeys: state.ganttKnownCustomKeys,
    showGanttWbs: state.showGanttWbs,
    sheetColumns: state.sheetColumns,
    sheetKnownCustomKeys: state.sheetKnownCustomKeys,
    showSheetWbs: state.showSheetWbs,
  }
}

function changeView(patch: Partial<ViewSettings>, remember = true) {
  const before = snapshotViewSettings(useUiStore.getState())
  const after = { ...before, ...patch }
  const apply = (value: ViewSettings) => {
    const current = useUiStore.getState()
    const widthChanged = value.dayWidth !== current.dayWidth
    const ganttChanged = value.showGanttWbs !== current.showGanttWbs
      || JSON.stringify(value.ganttColumns) !== JSON.stringify(current.ganttColumns)
      || JSON.stringify(value.ganttKnownCustomKeys) !== JSON.stringify(current.ganttKnownCustomKeys)
    const sheetChanged = value.showSheetWbs !== current.showSheetWbs
      || JSON.stringify(value.sheetColumns) !== JSON.stringify(current.sheetColumns)
      || JSON.stringify(value.sheetKnownCustomKeys) !== JSON.stringify(current.sheetKnownCustomKeys)
    useUiStore.setState(value)
    try {
      if (widthChanged) localStorage.setItem('gantt-day-width', String(value.dayWidth))
      if (ganttChanged) localStorage.setItem('gantt-visible-columns', JSON.stringify({ columns: value.ganttColumns, showWbs: value.showGanttWbs, aligned: true, durationAligned: true, durationSingleAligned: true, knownCustomKeys: value.ganttKnownCustomKeys }))
      if (sheetChanged) localStorage.setItem('sheet-visible-columns', JSON.stringify({ columns: value.sheetColumns, showWbs: value.showSheetWbs, aligned: true, durationAligned: true, durationSingleAligned: true, knownCustomKeys: value.sheetKnownCustomKeys }))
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
  ganttKnownCustomKeys: [],
  showGanttWbs: true,
  sheetColumns: [...DEFAULT_VISIBLE_COLUMNS],
  sheetKnownCustomKeys: [],
  showSheetWbs: true,
  taskReviewTarget: null,
  openTaskReview: (projectId, taskId) => set({ viewMode: 'review', taskReviewTarget: { projectId, taskId } }),
  driveMaterialsTarget: null,
  setDriveMaterialsTarget: (driveMaterialsTarget) => set({ driveMaterialsTarget }),
  setShowGanttWbs: (showGanttWbs, remember) => changeView({ showGanttWbs }, remember),
  setShowSheetWbs: (showSheetWbs, remember) => changeView({ showSheetWbs }, remember),

  setViewMode: (viewMode) => set({ viewMode, taskReviewTarget: null }),
  setDayWidth: (width, remember) => {
    if (!Number.isFinite(width) || width <= 0) return
    const dayWidth = width
    changeView({ dayWidth }, remember)
  },
  setGanttColumns: (ganttColumns, remember, knownCustomKeys) => changeView({
    ganttColumns: normalizeVisibleColumns(ganttColumns),
    ...(knownCustomKeys ? { ganttKnownCustomKeys: knownCustomKeys } : {}),
  }, remember),
  setSheetColumns: (sheetColumns, remember, knownCustomKeys) => changeView({
    sheetColumns: normalizeVisibleColumns(sheetColumns),
    ...(knownCustomKeys ? { sheetKnownCustomKeys: knownCustomKeys } : {}),
  }, remember),
}))
