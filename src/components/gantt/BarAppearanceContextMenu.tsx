'use client'

import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { BarAppearanceForm } from './BarAppearanceSettings'
import { BulkBarAppearanceDialog } from './BulkBarAppearanceDialog'
import type { PopupAnchor } from '@/lib/utils/popupPlacement'
import type { BarPreferences } from '@/lib/utils/barAppearance'
import { useT } from '@/components/i18n/LocaleController'
import { Button } from '@/components/ui/button'
import { Flag, CalendarArrowUp } from 'lucide-react'

export function BarAppearanceContextMenu({ anchorRect, task, isGroup, preferences, onChange, onClose, onShiftSchedule, selectedIds = [task.id], groupIds = [], milestoneIds = [] }: {
  onShiftSchedule?: () => void
  anchorRect: PopupAnchor
  selectedIds?: string[]
  groupIds?: string[]
  milestoneIds?: string[]
  isGroup: boolean
  task: { id: string; name: string; status: string; start_date?: string | null; end_date?: string | null }
  preferences: BarPreferences
  onChange: (preferences: BarPreferences) => void
  onClose: () => void
}) {
  const t = useT()
  if (selectedIds.length > 1) return <BulkBarAppearanceDialog anchorRect={anchorRect} groupIds={groupIds} milestoneIds={milestoneIds} ids={selectedIds} preferences={preferences} onApply={onChange} onClose={onClose} />

  return <Dialog open onOpenChange={open => { if (!open) onClose() }}>
    <DialogContent anchorRect={anchorRect} draggable overlayClassName="bg-transparent supports-backdrop-filter:backdrop-blur-none" className="flex max-h-[calc(calc(var(--app-vh)*100)-2rem)] w-[304px] flex-col overflow-hidden [&>div]:min-w-0 [&_select]:min-w-0 [&_select]:max-w-full">
      <DialogTitle className="shrink-0 pr-6">{t('個別のバー表示設定', 'Bar Appearance')}</DialogTitle>
      <DialogDescription className="min-w-0 shrink-0 [overflow-wrap:anywhere]">{task.name || t('名称未設定', 'Untitled')}</DialogDescription>
      {!isGroup && task.start_date && task.start_date === task.end_date && <div className="flex shrink-0 flex-col gap-1 border-b pb-3">
        <Button variant="outline" size="sm" onClick={() => {
          onChange({ ...preferences, scheduleAnchorTaskId: preferences.scheduleAnchorTaskId === task.id ? null : task.id })
          onClose()
        }}><Flag className="size-3.5" />{preferences.scheduleAnchorTaskId === task.id ? t('工程の基準を解除', 'Clear schedule anchor') : t('工程の基準に指定', 'Set as schedule anchor')}</Button>
        {preferences.scheduleAnchorTaskId === task.id && onShiftSchedule && <Button variant="outline" size="sm" onClick={onShiftSchedule}><CalendarArrowUp className="size-3.5" />{t('工程全体を移動', 'Shift schedule')}</Button>}
      </div>}
      <BarAppearanceForm isGroup={isGroup} task={task} preferences={preferences} onChange={onChange} />
    </DialogContent>
  </Dialog>
}
