'use client'

import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { useT } from '@/components/i18n/LocaleController'

export interface PendingDurationModeConfirm {
  taskName: string
  originalWorkingDays: number
  nextStart: string
  nextEnd: string
  nextCalendarDays: number
  nextWorkingDays: number
  adjustedWorkingEnd?: string
  onChooseCalendar: () => void
  onChooseWorkingNew: () => void
  onChooseWorkingKeepEnd?: () => void
  onCancel: () => void
}

export function DurationModeConfirmDialog({
  pending,
}: {
  pending: PendingDurationModeConfirm | null
}) {
  const t = useT()
  if (!pending) return null

  const formatShort = (iso: string) => iso.replaceAll('-', '/')

  return (
    <Dialog open onOpenChange={open => { if (!open) pending.onCancel() }}>
      <DialogContent className="sm:max-w-md">
        <DialogTitle>{t('期間固定モードの確認', 'Confirm Duration Mode')}</DialogTitle>
        <DialogDescription>
          {t(
            `「${pending.taskName}」は現在「稼働日数固定（${pending.originalWorkingDays}wd）」です。新しい日付（${formatShort(pending.nextStart)} → ${formatShort(pending.nextEnd)}）の扱いを選択してください。`,
            `"${pending.taskName}" is currently set to fixed working days (${pending.originalWorkingDays}wd). Choose how to apply the new dates (${formatShort(pending.nextStart)} → ${formatShort(pending.nextEnd)}).`,
          )}
        </DialogDescription>
        <div className="space-y-2 rounded-md border bg-muted/40 p-3 text-xs text-muted-foreground">
          <p>{t(`日数固定（暦日）に変更した場合：${pending.nextCalendarDays}`, `If switched to calendar days: ${pending.nextCalendarDays}`)}</p>
          <p>{t(`稼働日数固定のまま更新した場合：${pending.nextWorkingDays}wd`, `If kept as working days: ${pending.nextWorkingDays}wd`)}</p>
        </div>
        <DialogFooter className="flex-col gap-2 sm:flex-col sm:items-stretch">
          <Button type="button" onClick={pending.onChooseCalendar}>
            {t(`日数固定に変更（${pending.nextCalendarDays}日）`, `Switch to Calendar Days (${pending.nextCalendarDays}d)`)}
          </Button>
          <Button type="button" variant="secondary" onClick={pending.onChooseWorkingNew}>
            {t(`稼働日数固定のまま更新（${pending.nextWorkingDays}wd）`, `Keep Working Days (${pending.nextWorkingDays}wd)`)}
          </Button>
          {pending.onChooseWorkingKeepEnd && pending.adjustedWorkingEnd && (
            <Button type="button" variant="outline" onClick={pending.onChooseWorkingKeepEnd}>
              {t(
                `元の${pending.originalWorkingDays}wdを維持して終了日を調整（→ ${formatShort(pending.adjustedWorkingEnd)}）`,
                `Keep ${pending.originalWorkingDays}wd & adjust end date (→ ${formatShort(pending.adjustedWorkingEnd)})`,
              )}
            </Button>
          )}
          <Button type="button" variant="ghost" onClick={pending.onCancel}>
            {t('キャンセル', 'Cancel')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
