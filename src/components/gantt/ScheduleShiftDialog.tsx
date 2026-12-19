'use client'

import { useState } from 'react'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { useT } from '@/components/i18n/LocaleController'
import { planScheduleShift, type ScheduleShiftOptions } from '@/lib/utils/scheduleShift'
import { shiftSchedule } from '@/lib/scheduleShiftClient'
import { DEFAULT_CALENDAR_STYLE } from '@/lib/utils/calendarStyle'
import { useBarAppearanceStore } from '@/store/barAppearanceStore'
import type { Task } from '@/types'

export function ScheduleShiftDialog({ projectId, anchor, tasks, onClose }: {
  projectId: string; anchor: Task; tasks: Task[]; onClose: () => void
}) {
  const t = useT()
  const calendarStyle = useBarAppearanceStore(s => s.preferences[projectId]?.calendarStyle ?? DEFAULT_CALENDAR_STYLE)
  const [date, setDate] = useState(anchor.start_date ?? '')
  const [scope, setScope] = useState<ScheduleShiftOptions['scope']>('all')
  const [includeCompleted, setIncludeCompleted] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  let plan: ReturnType<typeof planScheduleShift> | null = null
  let invalid = ''
  try { plan = planScheduleShift(tasks, anchor.id, date, { scope, includeCompleted }, calendarStyle) }
  catch (err) { invalid = err instanceof Error ? err.message : t('移動内容を確認してください。', 'Check the shift settings.') }
  async function apply() {
    if (!plan?.changes.length) return
    setBusy(true); setError('')
    try {
      await shiftSchedule(projectId, anchor.id, date, { scope, includeCompleted }, plan.changes)
      onClose()
    } catch (err) { setError(err instanceof Error ? err.message : t('工程を移動できませんでした。', 'Could not shift the schedule.')) }
    finally { setBusy(false) }
  }
  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose() }}>
    <DialogContent className="max-h-[calc(var(--app-vh)*90)] overflow-y-auto sm:max-w-lg">
      <DialogTitle>{t('工程全体を移動', 'Shift schedule')}</DialogTitle>
      <DialogDescription>{t(`工程の基準：${anchor.name}`, `Schedule anchor: ${anchor.name}`)}</DialogDescription>
      <fieldset disabled={busy} className="space-y-4">
        <label className="grid gap-1.5 text-sm">{t('新しい基準日', 'New anchor date')}
          <input type="date" min="0001-01-01" max="9999-12-31" value={date} onChange={event => setDate(event.target.value)}
            className="w-full rounded-md border border-input bg-background px-3 py-2" />
        </label>
        <fieldset className="space-y-2 text-sm"><legend className="mb-2 font-medium">{t('移動する範囲', 'Shift scope')}</legend>
          <label className="flex items-center gap-2"><input type="radio" name="schedule-shift-scope" checked={scope === 'all'} onChange={() => setScope('all')} />{t('工程全体', 'Entire schedule')}</label>
          <label className="flex items-center gap-2"><input type="radio" name="schedule-shift-scope" checked={scope === 'from-anchor'} onChange={() => setScope('from-anchor')} />{t('基準タスク以降のタスク', 'Tasks on or after the anchor')}</label>
          <p className="text-xs text-muted-foreground">{t('移動前の基準日以降に開始するタスクが対象です。開始日が未設定の場合は終了日で判定します。', 'Includes tasks starting on or after the original anchor date; uses the end date if the start date is unset.')}</p>
        </fieldset>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={includeCompleted} onChange={event => setIncludeCompleted(event.target.checked)} />{t('完了済みタスクも移動する', 'Include completed tasks')}</label>
        <p className="text-xs text-muted-foreground">{t('基準マイルストーンは完了済みでも移動します。進捗率・遅延日数・保存済みの版は変更しません。グループの日付は子タスクから再計算します。', 'The anchor always moves, even if completed. Progress, delay days and saved versions stay unchanged. Group dates are recalculated from child tasks.')}</p>
      </fieldset>
      {plan && <div role="status" className="space-y-1 rounded-md border bg-muted/40 p-3 text-sm">
        <p className="font-medium">{plan.originalDate} → {date}</p>
        <p>{plan.delta === 0 ? t('基準日は変更されていません。', 'The anchor date has not changed.') : t(`対象：${plan.changes.length}件／${Math.abs(plan.delta)}日${plan.delta < 0 ? '前へ' : '後へ'}移動`, `${plan.changes.length} tasks / ${Math.abs(plan.delta)} days ${plan.delta < 0 ? 'earlier' : 'later'}`)}</p>
        <p className="text-xs text-muted-foreground">{t(`対象外：完了済み${plan.excludedCompleted}件、日付未設定${plan.excludedUndated}件`, `Excluded: ${plan.excludedCompleted} completed, ${plan.excludedUndated} undated`)}</p>
      </div>}
      {(error || invalid) && <p role="alert" className="text-sm text-destructive">{error || invalid}</p>}
      <DialogFooter>
        <Button variant="outline" disabled={busy} onClick={onClose}>{t('キャンセル', 'Cancel')}</Button>
        <Button disabled={busy || !plan?.changes.length} onClick={() => void apply()}>{busy ? t('反映中…', 'Applying…') : t('この内容で移動', 'Apply shift')}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
}
