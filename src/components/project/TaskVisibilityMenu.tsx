'use client'

import { useEffect, useSyncExternalStore } from 'react'
import { Eye } from 'lucide-react'
import { CheckboxBox } from '@/components/ui/checkbox'
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@/components/ui/popover'
import { REVIEW_HEALTH_LABELS, REVIEW_HEALTH_ORDER, type ReviewHealthFilter } from '@/lib/utils/taskReviews'
import { useLocale, useT } from '@/components/i18n/LocaleController'
import { useProjectViewState } from '@/hooks/useProjectViewState'
import {
  formatAltShiftShortcut,
  isGanttShortcutTarget,
  isMacPlatform,
  resolveGanttShortcutAction,
} from '@/lib/utils/ganttKeyboardShortcuts'

const subscribeNoop = () => () => {}
const getIsMacSnapshot = () => isMacPlatform()
const getIsMacServerSnapshot = () => true

function VisibilityCheckboxRow({
  checked,
  onChange,
  label,
  shortcut,
  title,
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
  shortcut?: string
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
      <span className="flex-1 truncate">{label}</span>
      {shortcut && <kbd className="ml-2 shrink-0 text-[11px] font-normal text-muted-foreground">{shortcut}</kbd>}
    </label>
  )
}

export function TaskVisibilityMenu({ hideCompleted, showSideTasks, onlyAssigned, onHideCompleted, onShowSideTasks, onOnlyAssigned, healthFilter = 'all', onHealthFilter, onlyNearTerm = false, onOnlyNearTerm }: {
  hideCompleted: boolean; showSideTasks: boolean; onlyAssigned: boolean
  onHideCompleted: (value: boolean) => void; onShowSideTasks: (value: boolean) => void; onOnlyAssigned: (value: boolean) => void
  healthFilter?: ReviewHealthFilter; onHealthFilter?: (value: ReviewHealthFilter) => void
  onlyNearTerm?: boolean; onOnlyNearTerm?: (value: boolean) => void
}) {
  const t = useT()
  const locale = useLocale()
  const active = hideCompleted || showSideTasks || onlyAssigned || healthFilter !== 'all' || onlyNearTerm
  const isMac = useSyncExternalStore(subscribeNoop, getIsMacSnapshot, getIsMacServerSnapshot)
  const completedShortcut = formatAltShiftShortcut('C', isMac)
  const sideShortcut = formatAltShiftShortcut('S', isMac)
  const assignedShortcut = formatAltShiftShortcut('A', isMac)

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return
      if (!isGanttShortcutTarget(event.target)) return
      if (event.target instanceof Element && event.target.closest('[role="dialog"],[role="alertdialog"]')) return
      const action = resolveGanttShortcutAction(event)
      if (action === 'toggle-completed-tasks') {
        event.preventDefault()
        onHideCompleted(!hideCompleted)
      } else if (action === 'toggle-side-tasks') {
        event.preventDefault()
        onShowSideTasks(!showSideTasks)
      } else if (action === 'toggle-assigned-tasks') {
        event.preventDefault()
        onOnlyAssigned(!onlyAssigned)
      }
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [hideCompleted, showSideTasks, onlyAssigned, onHideCompleted, onShowSideTasks, onOnlyAssigned])

  return <Popover>
    <PopoverTrigger render={<button type="button" aria-label={t('表示フィルター', 'Display filters')} title={t(`表示フィルター（完了: ${completedShortcut} / サイド: ${sideShortcut} / 担当: ${assignedShortcut}）`, `Display filters (Completed: ${completedShortcut} / Side: ${sideShortcut} / Assigned: ${assignedShortcut})`)} className={`relative inline-flex size-8 shrink-0 items-center justify-center rounded-md border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 ${active ? 'border-indigo-300 bg-indigo-50 text-indigo-700' : 'border-border bg-background text-foreground hover:bg-muted'}`}><Eye aria-hidden="true" className="size-4" />{active && <span aria-hidden="true" className="absolute right-1 top-1 size-1.5 rounded-full bg-indigo-500" />}</button>} />
    <PopoverContent align="start" className="w-72 gap-0.5 p-1.5">
      <PopoverTitle className="px-2 py-1 text-xs font-semibold text-muted-foreground">{t('表示フィルター', 'Display filters')}</PopoverTitle>
      <VisibilityCheckboxRow
        checked={!hideCompleted}
        onChange={checked => onHideCompleted(!checked)}
        label={t('完了タスクを表示', 'Show completed tasks')}
        shortcut={completedShortcut}
        title={completedShortcut}
      />
      <VisibilityCheckboxRow
        checked={showSideTasks}
        onChange={onShowSideTasks}
        label={t('サイドタスクを表示', 'Show side tasks')}
        shortcut={sideShortcut}
        title={t(`先頭に !! または ！！ を付けて入力するとサイドタスクになります。（${sideShortcut}）`, `Start a task name with !! to create a side task. (${sideShortcut})`)}
      />
      <VisibilityCheckboxRow
        checked={onlyAssigned}
        onChange={onOnlyAssigned}
        label={t('担当タスクのみ表示', 'Show assigned tasks only')}
        shortcut={assignedShortcut}
        title={assignedShortcut}
      />
      {onOnlyNearTerm && <VisibilityCheckboxRow
        checked={onlyNearTerm}
        onChange={onOnlyNearTerm}
        label={t('直近の対応タスク', 'Near-term tasks')}
        title={t('進行中のタスクと、開始予定日が1ヶ月以内または過ぎている未着手タスクを表示します。', 'Show in-progress tasks and not-started tasks scheduled to start within one month or overdue to start.')}
      />}
      {onHealthFilter && <label className="mt-1 grid gap-1 border-t border-border px-2 py-2 text-xs font-medium">
        {t('ヘルス', 'Health')}
        <select className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-sm" value={healthFilter}
          onChange={event => onHealthFilter(event.target.value as ReviewHealthFilter)}>
          <option value="all">{t('すべて', 'All')}</option>
          <option value="issues">{t('要注意・要対応', 'At risk or action needed')}</option>
          {REVIEW_HEALTH_ORDER.map(value => <option key={value} value={value}>{REVIEW_HEALTH_LABELS[value][locale]}</option>)}
        </select>
      </label>}
    </PopoverContent>
  </Popover>
}

export function ProjectTaskVisibilityMenu() {
  const [hideCompleted, setHideCompleted] = useProjectViewState('hide-completed', false)
  const [showSideTasks, setShowSideTasks] = useProjectViewState('show-side-tasks', false)
  const [onlyAssigned, setOnlyAssigned] = useProjectViewState('only-assigned', false)
  return <TaskVisibilityMenu hideCompleted={hideCompleted} showSideTasks={showSideTasks} onlyAssigned={onlyAssigned} onHideCompleted={setHideCompleted} onShowSideTasks={setShowSideTasks} onOnlyAssigned={setOnlyAssigned} />
}
