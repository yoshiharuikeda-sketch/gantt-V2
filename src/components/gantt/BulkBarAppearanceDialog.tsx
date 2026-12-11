'use client'

import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { BarAppearanceForm } from './BarAppearanceSettings'
import type { BarPreferences } from '@/lib/utils/barAppearance'
import type { PopupAnchor } from '@/lib/utils/popupPlacement'
import { useT } from '@/components/i18n/LocaleController'

export function BulkBarAppearanceDialog({ anchorRect, ids, groupIds = [], milestoneIds = [], preferences, onApply, onClose }: {
  anchorRect?: PopupAnchor
  groupIds?: string[]
  milestoneIds?: string[]
  ids: string[]; preferences: BarPreferences; onApply: (next: BarPreferences) => void; onClose: () => void
}) {
  const t = useT()
  return <Dialog open onOpenChange={open => { if (!open) onClose() }}>
    <DialogContent anchorRect={anchorRect} draggable overlayClassName="bg-transparent supports-backdrop-filter:backdrop-blur-none" className="flex max-h-[calc(calc(var(--app-vh)*100)-2rem)] w-[304px] flex-col overflow-hidden [&>div]:min-w-0 [&_select]:min-w-0 [&_select]:max-w-full">
      <DialogTitle className="shrink-0 pr-6">{t('選択したバーの表示設定', 'Selected Bars Appearance')}</DialogTitle>
      <DialogDescription>{t(`${ids.length}件選択中`, `${ids.length} selected`)}</DialogDescription>
      <BarAppearanceForm task={{ id: ids[0] ?? '', name: '', status: '' }} selectedIds={ids} groupIds={groupIds} milestoneIds={milestoneIds}
        isGroup={ids.length > 0 && ids.every(id => groupIds.includes(id))}
        isMilestone={ids.length > 0 && ids.every(id => milestoneIds.includes(id))}
        preferences={preferences} onChange={onApply} />
    </DialogContent>
  </Dialog>
}
