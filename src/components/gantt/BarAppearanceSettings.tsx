'use client'

import { useState } from 'react'
import { X } from 'lucide-react'
import { BarColorPalette } from './BarColorPalette'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { Button } from '@/components/ui/button'
import { applyBarAppearance, resetBarAppearance, sharedBarAppearance } from '@/lib/utils/bulkBarAppearance'
import { BAR_STYLES, LABEL_ALIGNMENTS, validLabelAlignment, setGroupVisibility, resolveBarAppearance, validBarStyle, type BarPreferences, type BarAppearance } from '@/lib/utils/barAppearance'

export function BarAppearanceForm({ preferences, task, isGroup = false, groupIds = [], selectedIds, onChange }: {
  preferences: BarPreferences
  groupIds?: string[]
  selectedIds?: string[]
  isGroup?: boolean
  task?: { id: string; name: string; status: string; start_date?: string | null; end_date?: string | null }
  onChange: (preferences: BarPreferences) => void
}) {
  const target = task?.id ?? ''
  const override = target ? preferences.tasks[target] : undefined
  const defaults = isGroup ? { color: null, style: 'standard' as const, hidden: false, ...preferences.groupDefaults } : preferences.defaults
  const shared = selectedIds?.length ? sharedBarAppearance(preferences, selectedIds, groupIds) : null
  const mixed = shared?.mixed ?? []
  const value = shared?.value ?? (task ? { ...defaults, ...override } : defaults)
  const update = (patch: Partial<BarAppearance>) => onChange(selectedIds?.length
    ? applyBarAppearance(preferences, selectedIds, patch)
    : target
    ? { ...preferences, tasks: { ...preferences.tasks, [target]: { ...override, ...patch } } }
    : isGroup ? { ...preferences, groupDefaults: { ...preferences.groupDefaults, ...patch } }
    : { ...preferences, defaults: { ...preferences.defaults, ...patch } })
  const reset = () => {
    if (selectedIds?.length) return onChange(resetBarAppearance(preferences, selectedIds))
    if (!target) return onChange(isGroup
      ? { ...setGroupVisibility(preferences, groupIds, false), groupDefaults: { color: null, style: 'standard', hidden: false } }
      : { ...preferences, defaults: { color: null, style: 'standard' } })
    const next = { ...preferences.tasks }
    delete next[target]
    onChange({ ...preferences, tasks: next })
  }
  return <div className="flex min-h-0 flex-1 flex-col gap-3">
    <Tabs defaultValue="bar" className="flex min-h-0 flex-1 flex-col">
      <TabsList aria-label="表示設定の項目" className="w-full shrink-0">
        <TabsTrigger value="bar" className="flex-1">バー</TabsTrigger>
        <TabsTrigger value="text" className="flex-1">文字</TabsTrigger>
      </TabsList>
      <TabsContent value="bar" className="min-h-0 flex-1 space-y-3 overflow-y-auto [scrollbar-gutter:stable]">
      {isGroup && target && <label className="grid gap-1 text-xs">グループバーの表示
        <select className="w-full rounded-md border bg-background p-2 text-sm" value={mixed.includes('hidden') ? 'mixed' : value.hidden ? 'hide' : 'show'}
          onChange={e => {
            update({ hidden: e.target.value === 'hide' })
          }}>
          {mixed.includes('hidden') && <option value="mixed" disabled>混在</option>}
          <option value="show">表示する</option><option value="hide">非表示にする</option>
        </select>
      </label>}
      {isGroup && !target && <fieldset className="space-y-2">
        <legend className="text-xs">グループバー全体の表示</legend>
        <div className="flex gap-2">
          <Button variant="outline" size="xs" onClick={() => onChange(setGroupVisibility(preferences, groupIds, false))}>すべて表示</Button>
          <Button variant="outline" size="xs" onClick={() => onChange(setGroupVisibility(preferences, groupIds, true))}>すべて非表示</Button>
        </div>
        <p className="text-xs text-muted-foreground">個別の表示指定も解除して適用します。色・バーの種類は保持します。</p>
      </fieldset>}
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs">バーの色</span>
        <Button variant="outline" size="xs" aria-pressed={!mixed.includes('color') && value.color == null} onClick={() => update({ color: null })}>標準色</Button>
      </div>
      <BarColorPalette color={mixed.includes('color') ? null : value.color} onChange={color => update({ color })} />
      <label className="grid gap-1 text-xs">バーの種類
        <select className="w-full rounded-md border bg-background p-2 text-sm" value={mixed.includes('style') ? 'mixed' : value.style}
          onChange={e => {
            if (validBarStyle(e.target.value)) update({ style: e.target.value })
          }}>
          {mixed.includes('style') && <option value="mixed" disabled>混在</option>}
          {Object.entries(BAR_STYLES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>
      </TabsContent>
      <TabsContent value="text" className="min-h-0 flex-1 space-y-3 overflow-y-auto [scrollbar-gutter:stable]">
      <fieldset className="min-w-0 space-y-3">
        <legend className="sr-only">タスク名</legend>
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs">文字色</span>
          <Button variant="outline" size="xs" aria-pressed={!mixed.includes('labelColor') && value.labelColor == null} onClick={() => update({ labelColor: null })}>テーマ色</Button>
        </div>
        <BarColorPalette label="文字色パレット" color={mixed.includes('labelColor') ? null : value.labelColor ?? null} onChange={labelColor => update({ labelColor })} />
        <label className="grid gap-1 text-xs">表示位置
          <select className="w-full rounded-md border bg-background p-2 text-sm"
            value={mixed.includes('labelAlign') ? 'mixed' : value.labelAlign ?? 'center'}
            onChange={e => {
              if (validLabelAlignment(e.target.value)) update({ labelAlign: e.target.value })
            }}>
            {mixed.includes('labelAlign') && <option value="mixed" disabled>混在</option>}
            {Object.entries(LABEL_ALIGNMENTS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <p className="text-xs text-muted-foreground">バーの左端・中央・右端を基準に配置します。マイルストーンの左・右は菱形の隣、中央は上に表示します。</p>
      </fieldset>
      </TabsContent>
    </Tabs>
      <Button className="shrink-0 self-start" variant="outline" size="xs" onClick={reset}>{target ? '個別設定を解除' : '全体設定を標準に戻す'}</Button>
  </div>
}

export function BarAppearanceSettings({ preferences, groups, onChange, onClose }: {
  onClose: () => void
  groups: { id: string; name: string; status: string }[]
  preferences: BarPreferences
  onChange: (preferences: BarPreferences) => void
}) {
  const [scope, setScope] = useState('tasks')
  const hiddenGroups = groups.filter(task => resolveBarAppearance(preferences, task, 'phase').hidden)
  return <aside id="bar-appearance-panel" aria-label="バーの表示設定" className="workspace-panel flex max-h-[55%] min-h-0 w-full shrink-0 flex-col border-t md:max-h-none md:w-[280px] md:border-l md:border-t-0"
    onKeyDown={e => { if (e.key === 'Escape' && !e.defaultPrevented) { e.stopPropagation(); onClose() } }}>
      <div className="workspace-border flex shrink-0 items-center justify-between border-b px-4 py-3">
        <h3 className="text-sm font-semibold">表示設定</h3>
        <Button variant="ghost" size="icon-sm" aria-label="表示設定を閉じる" onClick={onClose}><X className="size-4" /></Button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-3 p-4">
      <label className="grid shrink-0 gap-1 text-xs">設定対象
        <select className="w-full rounded-md border bg-background p-2 text-sm" value={scope} onChange={e => setScope(e.target.value)}>
          <option value="tasks">通常タスク</option><option value="groups">グループタスク</option>
        </select>
      </label>
      <BarAppearanceForm key={scope} groupIds={groups.map(task => task.id)} isGroup={scope === 'groups'} preferences={preferences} onChange={onChange} />
      {scope === 'groups' && hiddenGroups.length > 0 && <div className="max-h-28 shrink-0 space-y-2 overflow-y-auto border-t pt-3">
        <p className="text-xs font-medium">非表示のグループバー</p>
        {hiddenGroups.map(task => <div key={task.id} className="flex items-center justify-between gap-2 text-xs">
          <span className="truncate">{task.name || '名称未設定'}</span>
          <Button variant="outline" size="xs" aria-label={`${task.name}のバーを再表示`} onClick={() => onChange({ ...preferences,
            tasks: { ...preferences.tasks, [task.id]: { ...preferences.tasks[task.id], hidden: false } } })}>再表示</Button>
        </div>)}
      </div>}
      </div>
    </aside>
}
