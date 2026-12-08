'use client'

import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { BarAppearanceForm } from './BarAppearanceSettings'
import { BulkBarAppearanceDialog } from './BulkBarAppearanceDialog'
import type { PopupAnchor } from '@/lib/utils/popupPlacement'
import type { BarPreferences } from '@/lib/utils/barAppearance'
import { useT } from '@/components/i18n/LocaleController'

export function BarAppearanceContextMenu({ anchorRect, task, isGroup, preferences, onChange, onClose, selectedIds = [task.id], groupIds = [], milestoneIds = [] }: {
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
    <DialogContent anchorRect={anchorRect} draggable overlayClassName="bg-transparent supports-backdrop-filter:backdrop-blur-none" className="flex max-h-[calc(100dvh-2rem)] w-[304px] flex-col overflow-hidden [&>div]:min-w-0 [&_select]:min-w-0 [&_select]:max-w-full">
      <DialogTitle className="shrink-0 pr-6">{t('個別のバー表示設定', 'Bar Appearance')}</DialogTitle>
      <DialogDescription className="min-w-0 shrink-0 [overflow-wrap:anywhere]">{task.name || t('名称未設定', 'Untitled')}</DialogDescription>
      <BarAppearanceForm isGroup={isGroup} task={task} preferences={preferences} onChange={onChange} />
    </DialogContent>
  </Dialog>
}
