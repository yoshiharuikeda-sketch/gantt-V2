'use client'

import { GanttChartSquare, Table2 } from 'lucide-react'
import { useUiStore } from '@/store/uiStore'
import { useT } from '@/components/i18n/LocaleController'
import { ProjectTaskVisibilityMenu } from './TaskVisibilityMenu'

export function ProjectDisplayControls() {
  const t = useT()
  const viewMode = useUiStore(state => state.viewMode)
  const setViewMode = useUiStore(state => state.setViewMode)
  return <div className="flex items-center gap-2">
          <button type="button" onClick={() => setViewMode(viewMode === 'gantt' ? 'sheet' : 'gantt')}
            aria-label={viewMode === 'gantt' ? t('シートビューに切替', 'Switch to sheet view') : t('ガントチャートに切替', 'Switch to Gantt chart')}
            className="inline-flex h-8 w-36 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-border bg-background px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500">
            {viewMode === 'gantt' ? <><Table2 aria-hidden="true" className="h-4 w-4 shrink-0" />{t('シートビュー', 'Sheet View')}</> : <><GanttChartSquare aria-hidden="true" className="h-4 w-4 shrink-0" />{t('ガントチャート', 'Gantt Chart')}</>}
          </button>
          <ProjectTaskVisibilityMenu />
  </div>
}
