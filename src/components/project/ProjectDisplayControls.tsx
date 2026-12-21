'use client'

import { GanttChartSquare, Table2, ClipboardList } from 'lucide-react'
import { useProjectStore } from '@/store/projectStore'
import { useUiStore } from '@/store/uiStore'
import { useT } from '@/components/i18n/LocaleController'
import { ProjectTaskVisibilityMenu } from './TaskVisibilityMenu'

export function ProjectDisplayControls() {
  const t = useT()
  const viewMode = useUiStore(state => state.viewMode)
  const setViewMode = useUiStore(state => state.setViewMode)
  const role = useProjectStore(state => state.permissions?.role)
  const canReview = role === 'owner' || role === 'editor' || role === 'viewer'
  const modes = [
    { id: 'gantt' as const, label: t('ガント', 'Gantt'), Icon: GanttChartSquare },
    { id: 'sheet' as const, label: t('シート', 'Sheet'), Icon: Table2 },
    ...(canReview ? [{ id: 'review' as const, label: t('タスクレビュー', 'Task Review'), Icon: ClipboardList }] : []),
  ]
  return <div className="flex flex-wrap items-center gap-2">
    <div role="group" aria-label={t('表示ビュー', 'Project view')} className="flex rounded-md border border-border">
      {modes.map(({ id, label, Icon }) => <button key={id} type="button" onClick={() => setViewMode(id)}
        aria-pressed={viewMode === id}
        className={'inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap px-2.5 text-xs font-medium first:rounded-l-md last:rounded-r-md hover:bg-muted focus-visible:outline-2 focus-visible:outline-indigo-500 ' +
          (viewMode === id ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200' : 'bg-background text-foreground')}>
        <Icon aria-hidden="true" className="size-4" />{label}
      </button>)}
    </div>
    {viewMode !== 'review' && <ProjectTaskVisibilityMenu />}
  </div>
}
