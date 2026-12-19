'use client'

import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { useT } from '@/components/i18n/LocaleController'
import { buildTaskPanelWbs } from '@/lib/utils/taskRowWbs'
import type { TaskWithDetails } from '@/types'
import type { OverviewItem, Source } from '@/lib/utils/overviewTimeline'

export function OverviewTaskPicker({
  tasks,
  items,
  onAdd,
  onClose,
}: {
  tasks: TaskWithDetails[]
  items: OverviewItem[]
  onAdd: (tasks: Source[]) => void
  onClose: () => void
}) {
  const t = useT()
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState(new Set<string>())
  const linked = new Set(items.map((item) => item.taskId))
  const available = (task: Source) =>
    !linked.has(task.id) && task.start_date && task.end_date && task.start_date <= task.end_date
  const chosen = tasks.filter((task) => selected.has(task.id) && available(task))
  const numbers = useMemo(() => buildTaskPanelWbs(tasks), [tasks])
  const search = query.normalize('NFKC').trim().toLowerCase()
  const matches = tasks.filter(
    (task) => task.name.normalize('NFKC').toLowerCase().includes(search) || numbers.get(task.id)?.startsWith(search),
  )

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent className="flex max-h-[85vh] flex-col sm:max-w-2xl">
        <DialogTitle>{t('タイムラインにタスクを追加', 'Add tasks to timeline')}</DialogTitle>
        <DialogDescription>
          {t(
            '複数のタスクを選択できます。日付は元の工程に連動します。',
            'Select one or more tasks. Dates follow the original schedule.',
          )}
        </DialogDescription>
        <input
          type="search"
          aria-label={t('WBS・タスク名で検索', 'Search by WBS or task name')}
          placeholder={t('WBS・タスク名で検索', 'Search by WBS or task name')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="rounded-md border px-3 py-2 text-sm"
        />
        <div className="min-h-0 overflow-y-auto rounded-md border">
          <div
            aria-hidden="true"
            className="sticky top-0 z-10 grid grid-cols-[1rem_4.5rem_1fr] items-center gap-2 border-b bg-muted px-3 py-2 text-xs font-medium text-muted-foreground sm:grid-cols-[1rem_4.5rem_1fr_auto]"
          >
            <span />
            <span>WBS</span>
            <span>{t('タスク名', 'Task name')}</span>
            <span className="hidden sm:block">{t('期間・状態', 'Dates / status')}</span>
          </div>
          {!matches.length && <p className="p-3 text-sm">{t('該当するタスクがありません', 'No matching tasks')}</p>}
          {matches.map((task) => (
            <label
              key={task.id}
              className="grid grid-cols-[1rem_4.5rem_minmax(0,1fr)] items-center gap-x-2 gap-y-1 border-b px-3 py-2 text-sm last:border-b-0 hover:bg-muted has-[:disabled]:text-muted-foreground sm:grid-cols-[1rem_4.5rem_minmax(0,1fr)_auto]"
            >
              <input
                type="checkbox"
                disabled={!available(task)}
                checked={linked.has(task.id) || (selected.has(task.id) && !!available(task))}
                onChange={(e) => {
                  const next = new Set(selected)
                  if (e.target.checked) next.add(task.id)
                  else next.delete(task.id)
                  setSelected(next)
                }}
              />
              <span className="break-all text-xs tabular-nums text-muted-foreground">{numbers.get(task.id)}</span>
              <span
                className={`min-w-0 [overflow-wrap:anywhere] ${task.children.length ? 'font-semibold' : ''}`}
                style={{ paddingLeft: task.depth * 16 }}
              >
                {task.name || t('名称未設定', 'Untitled')}
              </span>
              <span className="col-start-3 text-xs tabular-nums sm:col-start-4">
                {linked.has(task.id)
                  ? t('追加済み', 'Added')
                  : !available(task)
                    ? t('日付未設定', 'Dates required')
                    : task.start_date === task.end_date
                      ? task.start_date
                      : task.start_date + ' ～ ' + task.end_date}
              </span>
            </label>
          ))}
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            {t('キャンセル', 'Cancel')}
          </Button>
          <Button disabled={!chosen.length} onClick={() => onAdd(chosen)}>
            {t(`${chosen.length}件追加`, `Add ${chosen.length}`)}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
