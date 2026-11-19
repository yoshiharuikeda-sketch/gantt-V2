'use client'

import { useState } from 'react'
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { BAR_STYLES, LABEL_ALIGNMENTS, validBarStyle, validLabelAlignment, type BarAppearance, type BarPreferences } from '@/lib/utils/barAppearance'
import { applyBarAppearance } from '@/lib/utils/bulkBarAppearance'

export function BulkBarAppearanceDialog({ ids, preferences, onApply, onClose }: {
  ids: string[]; preferences: BarPreferences; onApply: (next: BarPreferences) => void; onClose: () => void
}) {
  const [patch, setPatch] = useState<Partial<BarAppearance>>({})
  const [reset, setReset] = useState<(keyof BarAppearance)[]>([])
  const change = (key: keyof BarAppearance, value: string) => {
    setReset(keys => value === 'inherit' ? [...keys.filter(k => k !== key), key] : keys.filter(k => k !== key))
    setPatch(previous => {
      const next = { ...previous }
      delete next[key]
      if (key === 'style' && validBarStyle(value)) next.style = value
      if (key === 'labelAlign' && validLabelAlignment(value)) next.labelAlign = value
      if ((key === 'color' || key === 'labelColor') && value !== 'keep' && value !== 'inherit') next[key] = value === 'auto' ? null : value
      return next
    })
  }
  const value = (key: keyof BarAppearance) => reset.includes(key) ? 'inherit' : patch[key] === null ? 'auto' : String(patch[key] ?? 'keep')
  return <Dialog open onOpenChange={open => { if (!open) onClose() }}>
    <DialogContent className="max-w-sm">
      <DialogTitle>選択したバーの見た目を変更</DialogTitle>
      <DialogDescription>{ids.length}件に適用します。変更しない項目は各バーの設定を保持します。自分用の表示設定です。</DialogDescription>
      {(['color', 'style', 'labelColor', 'labelAlign'] as const).map(key => <label key={key} className="grid gap-1 text-sm">
        {{ color: 'バーの色', style: 'バーの種類', labelColor: '文字色', labelAlign: '文字位置' }[key]}
        <select className="rounded-md border bg-background p-2" value={value(key)} onChange={e => change(key, e.target.value)}>
          <option value="keep">変更しない（混在した設定も保持）</option>
          <option value="inherit">全体設定に合わせる</option>
          {key === 'style' ? Object.entries(BAR_STYLES).map(([id, label]) => <option key={id} value={id}>{label}</option>)
            : key === 'labelAlign' ? Object.entries(LABEL_ALIGNMENTS).map(([id, label]) => <option key={id} value={id}>{label}</option>)
            : <><option value="auto">自動</option><option value={typeof patch[key] === 'string' ? patch[key] : '#6366f1'}>指定色</option></>}
        </select>
        {(key === 'color' || key === 'labelColor') && typeof patch[key] === 'string' && <input aria-label={`${key === 'color' ? 'バー' : '文字'}の指定色`} type="color" value={patch[key]} onChange={e => change(key, e.target.value)} />}
      </label>)}
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>キャンセル</Button>
        <Button disabled={!ids.length || (!Object.keys(patch).length && !reset.length)} onClick={() => { onApply(applyBarAppearance(preferences, ids, patch, reset)); onClose() }}>{ids.length}件に適用</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
}
