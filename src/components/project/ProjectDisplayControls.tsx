'use client'

import { GanttChartSquare, Table2, ClipboardList } from 'lucide-react'
import { useProjectStore } from '@/store/projectStore'
import { useUiStore } from '@/store/uiStore'
import { useT } from '@/components/i18n/LocaleController'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

export function ProjectDisplayControls() {
  const t = useT()
  const viewMode = useUiStore(state => state.viewMode)
  const setViewMode = useUiStore(state => state.setViewMode)
  const role = useProjectStore(state => state.permissions?.role)
  const canReview = role === 'owner' || role === 'editor' || role === 'viewer'
  const modes = [
    { id: 'gantt' as const, label: t('ガントチャート', 'Gantt chart'), Icon: GanttChartSquare },
    { id: 'sheet' as const, label: t('シートビュー', 'Sheet view'), Icon: Table2 },
    ...(canReview ? [{ id: 'review' as const, label: t('タスクレビュー', 'Task Review'), Icon: ClipboardList }] : []),
  ]
  const current = modes.find(mode => mode.id === viewMode) ?? modes[0]
  return <Select value={current.id} onValueChange={value => {
    const mode = modes.find(item => item.id === value)
    if (mode) setViewMode(mode.id)
  }}>
    <SelectTrigger aria-label={t('表示ビュー', 'Project view')} className="h-8 w-40 shrink-0 bg-background text-xs font-medium">
      <SelectValue><current.Icon aria-hidden="true" className="size-4" />{current.label}</SelectValue>
    </SelectTrigger>
    <SelectContent align="start" alignItemWithTrigger={false}>
      {modes.map(({ id, label, Icon }) => <SelectItem key={id} value={id}><Icon aria-hidden="true" className="size-4" />{label}</SelectItem>)}
    </SelectContent>
  </Select>
}
