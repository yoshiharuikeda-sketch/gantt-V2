'use client'

import { Eye } from 'lucide-react'
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@/components/ui/popover'
import { useT } from '@/components/i18n/LocaleController'
import { useProjectViewState } from '@/hooks/useProjectViewState'

export function TaskVisibilityMenu({ hideCompleted, showSideTasks, onlyAssigned, onHideCompleted, onShowSideTasks, onOnlyAssigned }: {
  hideCompleted: boolean; showSideTasks: boolean; onlyAssigned: boolean
  onHideCompleted: (value: boolean) => void; onShowSideTasks: (value: boolean) => void; onOnlyAssigned: (value: boolean) => void
}) {
  const t = useT()
  const active = hideCompleted || showSideTasks || onlyAssigned
  return <Popover>
    <PopoverTrigger render={<button type="button" aria-label={t('表示フィルター', 'Display filters')} title={t('表示フィルター', 'Display filters')} className={`relative inline-flex size-8 shrink-0 items-center justify-center rounded-md border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 ${active ? 'border-indigo-300 bg-indigo-50 text-indigo-700' : 'border-border bg-background text-foreground hover:bg-muted'}`}><Eye aria-hidden="true" className="size-4" />{active && <span aria-hidden="true" className="absolute right-1 top-1 size-1.5 rounded-full bg-indigo-500" />}</button>} />
    <PopoverContent align="start" className="w-64">
      <PopoverTitle>{t('表示フィルター', 'Display filters')}</PopoverTitle>
      <label className="flex cursor-pointer items-center gap-2 rounded px-1 py-1.5 hover:bg-muted"><input type="checkbox" checked={!hideCompleted} onChange={event => onHideCompleted(!event.target.checked)} />{t('完了タスクを表示', 'Show completed tasks')}</label>
      <label className="flex cursor-pointer items-center gap-2 rounded px-1 py-1.5 hover:bg-muted" title={t('先頭に !! または ！！ を付けて入力するとサイドタスクになります。', 'Start a task name with !! to create a side task.')}><input type="checkbox" checked={showSideTasks} onChange={event => onShowSideTasks(event.target.checked)} />{t('サイドタスクを表示', 'Show side tasks')}</label>
      <label className="flex cursor-pointer items-center gap-2 rounded px-1 py-1.5 hover:bg-muted"><input type="checkbox" checked={onlyAssigned} onChange={event => onOnlyAssigned(event.target.checked)} />{t('担当タスクのみ表示', 'Show assigned tasks only')}</label>
    </PopoverContent>
  </Popover>
}

export function ProjectTaskVisibilityMenu() {
  const [hideCompleted, setHideCompleted] = useProjectViewState('hide-completed', false)
  const [showSideTasks, setShowSideTasks] = useProjectViewState('show-side-tasks', false)
  const [onlyAssigned, setOnlyAssigned] = useProjectViewState('only-assigned', false)
  return <TaskVisibilityMenu hideCompleted={hideCompleted} showSideTasks={showSideTasks} onlyAssigned={onlyAssigned} onHideCompleted={setHideCompleted} onShowSideTasks={setShowSideTasks} onOnlyAssigned={setOnlyAssigned} />
}
