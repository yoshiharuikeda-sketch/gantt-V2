'use client'

import { useState } from 'react'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { useT } from '@/components/i18n/LocaleController'
import type { WorkingDurationRecalcChange } from '@/lib/utils/taskDuration'

export interface PendingHolidayRecalc {
  incompleteChanges: WorkingDurationRecalcChange[]
  completedChanges: WorkingDurationRecalcChange[]
}

export function HolidayDurationRecalcDialog({
  pending,
  busy = false,
  onConfirm,
  onCancel,
}: {
  pending: PendingHolidayRecalc | null
  busy?: boolean
  onConfirm: (changes: WorkingDurationRecalcChange[]) => void
  onCancel: () => void
}) {
  const t = useT()
  const [excludeCompleted, setExcludeCompleted] = useState(true)

  if (!pending) return null

  const totalCount = pending.incompleteChanges.length + pending.completedChanges.length
  const selectedChanges = excludeCompleted
    ? pending.incompleteChanges
    : [...pending.incompleteChanges, ...pending.completedChanges]
  const formatShort = (iso: string) => iso.replaceAll('-', '/')

  return (
    <Dialog open onOpenChange={open => { if (!open && !busy) onCancel() }}>
      <DialogContent className="sm:max-w-lg">
        <DialogTitle>{t('稼働日数固定タスクの終了日を再計算', 'Recalculate Working-Day Tasks')}</DialogTitle>
        <DialogDescription>
          {t(
            `休日設定の変更により、稼働日数固定（wd）のタスク ${totalCount}件（未完了 ${pending.incompleteChanges.length}件／完了済み ${pending.completedChanges.length}件）の日程が変わります。再計算して反映しますか？`,
            `Holiday settings changed. ${totalCount} working-day fixed task(s) (${pending.incompleteChanges.length} incomplete / ${pending.completedChanges.length} completed) are affected. Recalculate their dates?`,
          )}
        </DialogDescription>

        <label className="flex cursor-pointer items-center gap-2 rounded-md border bg-muted/30 px-3 py-2 text-sm">
          <input
            type="checkbox"
            className="accent-indigo-600"
            checked={excludeCompleted}
            disabled={busy}
            onChange={e => setExcludeCompleted(e.target.checked)}
          />
          <span>
            {t(
              `完了済みタスクは除外する（対象外：${pending.completedChanges.length}件）`,
              `Exclude completed tasks (${pending.completedChanges.length} completed)`,
            )}
          </span>
        </label>

        {selectedChanges.length > 0 && (
          <div className="max-h-40 space-y-1 overflow-y-auto rounded-md border bg-muted/20 p-2.5 text-xs">
            {selectedChanges.slice(0, 8).map(change => (
              <div key={change.id} className="flex items-center justify-between gap-2 tabular-nums">
                <span className="truncate font-medium">
                  {change.name || t('名称未設定', 'Untitled')} ({change.workingDays}wd)
                </span>
                <span className="shrink-0 text-muted-foreground">
                  {formatShort(change.beforeStart)}〜{formatShort(change.beforeEnd)} → {formatShort(change.start_date)}〜{formatShort(change.end_date)}
                </span>
              </div>
            ))}
            {selectedChanges.length > 8 && (
              <p className="pt-1 text-muted-foreground">
                {t(`ほか ${selectedChanges.length - 8}件`, `+ ${selectedChanges.length - 8} more`)}
              </p>
            )}
          </div>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>
            {t('変更しない（休日設定のみ反映）', 'Skip (Save holidays only)')}
          </Button>
          <Button
            type="button"
            disabled={busy || selectedChanges.length === 0}
            onClick={() => onConfirm(selectedChanges)}
          >
            {busy
              ? t('再計算中…', 'Updating…')
              : t(`再計算して更新（${selectedChanges.length}件）`, `Recalculate (${selectedChanges.length})`)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
