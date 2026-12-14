'use client'

import { Eye } from 'lucide-react'
import { CheckboxBox } from '@/components/ui/checkbox'
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@/components/ui/popover'
import { useT } from '@/components/i18n/LocaleController'
import { useProjectViewState } from '@/hooks/useProjectViewState'

function VisibilityCheckboxRow({
  checked,
  onChange,
  label,
  title,
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
  title?: string
}) {
  return (
    <label
      title={title}
      className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm select-none hover:bg-accent hover:text-accent-foreground"
    >
      <span className="relative flex size-4 shrink-0 items-center justify-center">
        <input
          type="checkbox"
          checked={checked}
          onChange={event => onChange(event.target.checked)}
          className="peer sr-only"
        />
        <CheckboxBox
          checked={checked}
          className="peer-focus-visible:ring-2 peer-focus-visible:ring-indigo-500 peer-focus-visible:ring-offset-1"
        />
      </span>
      <span>{label}</span>
    </label>
  )
}

export function TaskVisibilityMenu({ hideCompleted, showSideTasks, onlyAssigned, onHideCompleted, onShowSideTasks, onOnlyAssigned }: {
  hideCompleted: boolean; showSideTasks: boolean; onlyAssigned: boolean
  onHideCompleted: (value: boolean) => void; onShowSideTasks: (value: boolean) => void; onOnlyAssigned: (value: boolean) => void
}) {
  const t = useT()
  const active = hideCompleted || showSideTasks || onlyAssigned
  return <Popover>
    <PopoverTrigger render={<button type="button" aria-label={t('表示フィルター', 'Display filters')} title={t('表示フィルター', 'Display filters')} className={`relative inline-flex size-8 shrink-0 items-center justify-center rounded-md border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 ${active ? 'border-indigo-300 bg-indigo-50 text-indigo-700' : 'border-border bg-background text-foreground hover:bg-muted'}`}><Eye aria-hidden="true" className="size-4" />{active && <span aria-hidden="true" className="absolute right-1 top-1 size-1.5 rounded-full bg-indigo-500" />}</button>} />
    <PopoverContent align="start" className="w-60 gap-0.5 p-1.5">
      <PopoverTitle className="px-2 py-1 text-xs font-semibold text-muted-foreground">{t('表示フィルター', 'Display filters')}</PopoverTitle>
      <VisibilityCheckboxRow
        checked={!hideCompleted}
        onChange={checked => onHideCompleted(!checked)}
        label={t('完了タスクを表示', 'Show completed tasks')}
      />
      <VisibilityCheckboxRow
        checked={showSideTasks}
        onChange={onShowSideTasks}
        label={t('サイドタスクを表示', 'Show side tasks')}
        title={t('先頭に !! または ！！ を付けて入力するとサイドタスクになります。', 'Start a task name with !! to create a side task.')}
      />
      <VisibilityCheckboxRow
        checked={onlyAssigned}
        onChange={onOnlyAssigned}
        label={t('担当タスクのみ表示', 'Show assigned tasks only')}
      />
    </PopoverContent>
  </Popover>
}

export function ProjectTaskVisibilityMenu() {
  const [hideCompleted, setHideCompleted] = useProjectViewState('hide-completed', false)
  const [showSideTasks, setShowSideTasks] = useProjectViewState('show-side-tasks', false)
  const [onlyAssigned, setOnlyAssigned] = useProjectViewState('only-assigned', false)
  return <TaskVisibilityMenu hideCompleted={hideCompleted} showSideTasks={showSideTasks} onlyAssigned={onlyAssigned} onHideCompleted={setHideCompleted} onShowSideTasks={setShowSideTasks} onOnlyAssigned={setOnlyAssigned} />
}
