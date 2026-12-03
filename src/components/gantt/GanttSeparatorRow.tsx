'use client'

import { useState } from 'react'
import { Ellipsis } from 'lucide-react'
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from '@/components/ui/dropdown-menu'
import type { GanttSeparator } from '@/lib/utils/ganttSeparators'

export function GanttSeparatorRow({ separator, height, onChange, onDelete, readOnly = false }: {
  readOnly?: boolean
  separator: GanttSeparator
  height: number
  onChange: (separator: GanttSeparator) => void
  onDelete: () => void
}) {
  const [open, setOpen] = useState(false)
  return <div role="group" aria-label="区切り行" className="workspace-surface group relative flex shrink-0 items-center border-b border-slate-200"
    style={{ height }} onKeyDown={event => event.stopPropagation()}
    onContextMenu={event => { event.preventDefault(); event.stopPropagation(); if (!readOnly) setOpen(true) }}>
    <div aria-hidden="true" className="workspace-border w-full border-t-2" />
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger disabled={readOnly} aria-label="区切り行の設定" title="区切り行の設定"
        className="workspace-surface absolute right-2 rounded p-1 opacity-0 hover:bg-accent focus:opacity-100 focus-visible:outline-2 focus-visible:outline-indigo-500 group-hover:opacity-100 group-focus-within:opacity-100">
        <Ellipsis className="size-4" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuItem onClick={() => onChange({ ...separator, showLine: !separator.showLine })}>{separator.showLine ? 'ガント側の区切り線を非表示' : 'ガント側の区切り線を表示'}</DropdownMenuItem>
        <DropdownMenuItem variant="destructive" onClick={onDelete}>区切り行を削除</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  </div>
}
