'use client'

import { useState } from 'react'
import { Ellipsis } from 'lucide-react'
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from '@/components/ui/dropdown-menu'
import type { GanttSeparator } from '@/lib/utils/ganttSeparators'
import { useT } from '@/components/i18n/LocaleController'

export function GanttSeparatorRow({ separator, height, onChange, onDelete, readOnly = false }: {
  readOnly?: boolean
  separator: GanttSeparator
  height: number
  onChange: (separator: GanttSeparator) => void
  onDelete: () => void
}) {
  const t = useT()
  const [open, setOpen] = useState(false)
  return <div role="group" aria-label={t('区切り行', 'Separator row')} className="workspace-surface group relative flex shrink-0 items-center border-b border-slate-200"
    style={{ height }} onKeyDown={event => event.stopPropagation()}
    onContextMenu={event => { event.preventDefault(); event.stopPropagation(); if (!readOnly) setOpen(true) }}>
    <div aria-hidden="true" className="workspace-border w-full border-t-2" />
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger disabled={readOnly} aria-label={t('区切り行の設定', 'Separator row settings')} title={t('区切り行の設定', 'Separator row settings')}
        className="workspace-surface absolute right-2 rounded p-1 opacity-0 hover:bg-accent focus:opacity-100 focus-visible:outline-2 focus-visible:outline-indigo-500 group-hover:opacity-100 group-focus-within:opacity-100">
        <Ellipsis className="size-4" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuItem onClick={() => onChange({ ...separator, showLine: !separator.showLine })}>{separator.showLine ? t('ガント側の区切り線を非表示', 'Hide timeline divider line') : t('ガント側の区切り線を表示', 'Show timeline divider line')}</DropdownMenuItem>
        <DropdownMenuItem variant="destructive" onClick={onDelete}>{t('区切り行を削除', 'Delete separator row')}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  </div>
}
