'use client'

import { useState } from 'react'
import { X } from 'lucide-react'
import { BarColorPalette } from './BarColorPalette'
import { LineBarGraphic } from './LineBarGraphic'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { Button } from '@/components/ui/button'
import { applyBarAppearance, resetBarAppearance, sharedBarAppearance } from '@/lib/utils/bulkBarAppearance'
import { BAR_STYLES, DEFAULT_BAR_COLORS, LABEL_ALIGNMENTS, LINE_END_CAPS, LINE_PATTERNS, validLabelAlignment, setGroupVisibility, resolveBarAppearance, validBarStyle, type BarPreferences, type BarAppearance, type LineEndCap, type LinePattern } from '@/lib/utils/barAppearance'
import { DEFAULT_ELAPSED_TIME, ELAPSED_TIME_UNITS, validElapsedTimeUnit, validIsoDate, type ElapsedTimeSettings } from '@/lib/utils/elapsedTime'

export function BarAppearanceForm({ preferences, task, isGroup = false, isMilestone: isMilestoneProp, groupIds = [], selectedIds, onChange }: {
  preferences: BarPreferences
  groupIds?: string[]
  selectedIds?: string[]
  isGroup?: boolean
  isMilestone?: boolean
  task?: { id: string; name: string; status: string; start_date?: string | null; end_date?: string | null }
  onChange: (preferences: BarPreferences) => void
}) {
  const target = task?.id ?? ''
  const isMilestone = isMilestoneProp ?? (!isGroup && !selectedIds?.length && Boolean(task?.start_date && task.start_date === task.end_date))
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
      {!isMilestone && <>
      <label className="grid gap-1 text-xs">バーの種類
        <select className="w-full rounded-md border bg-background p-2 text-sm" value={mixed.includes('style') ? 'mixed' : value.style}
          onChange={e => {
            if (validBarStyle(e.target.value)) update({ style: e.target.value })
          }}>
          {mixed.includes('style') && <option value="mixed" disabled>混在</option>}
          {Object.entries(BAR_STYLES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>
      {(value.style === 'line' || mixed.includes('style')) && (() => {
        const previewColor = (!mixed.includes('color') && value.color) || (isGroup ? DEFAULT_BAR_COLORS.phase : DEFAULT_BAR_COLORS.task)
        const activePattern: LinePattern = value.linePattern ?? 'solid'
        const activeEndCap: LineEndCap = value.lineEndCap ?? 'none'
        const patternEntries = Object.entries(LINE_PATTERNS) as [LinePattern, string][]
        const endCapEntries = Object.entries(LINE_END_CAPS) as [LineEndCap, string][]
        return <div className="space-y-3 rounded-md border border-border/70 bg-muted/20 p-2.5">
          <fieldset className="space-y-1.5">
            <legend className="text-xs">線の種類{mixed.includes('linePattern') && <span className="ml-1 text-muted-foreground">（混在）</span>}</legend>
            <div className="space-y-1">
              {patternEntries.map(([key, label]) => {
                const selected = !mixed.includes('linePattern') && activePattern === key
                return <button key={key} type="button" aria-label={label} title={label} aria-pressed={selected}
                  onClick={() => update({ linePattern: key })}
                  className={`flex h-7 w-full cursor-pointer items-center justify-center rounded-md border px-3 transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-indigo-600 ${
                    selected ? 'border-primary bg-accent ring-1 ring-primary' : 'border-border bg-background hover:bg-accent/50'
                  }`}>
                  <LineBarGraphic inline width={160} color={previewColor} pattern={key} endCap="none" />
                </button>
              })}
            </div>
          </fieldset>
          <fieldset className="space-y-1.5">
            <legend className="text-xs">両端の記号{mixed.includes('lineEndCap') && <span className="ml-1 text-muted-foreground">（混在）</span>}</legend>
            <div className="grid grid-cols-2 gap-1.5">
              {endCapEntries.map(([key, label]) => {
                const selected = !mixed.includes('lineEndCap') && activeEndCap === key
                return <button key={key} type="button" aria-label={label} title={label} aria-pressed={selected}
                  onClick={() => update({ lineEndCap: key })}
                  className={`flex h-7 w-full cursor-pointer items-center justify-center rounded-md border px-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-indigo-600 ${
                    selected ? 'border-primary bg-accent ring-1 ring-primary' : 'border-border bg-background hover:bg-accent/50'
                  }`}>
                  <LineBarGraphic inline width={72} color={previewColor} pattern={mixed.includes('linePattern') ? 'solid' : activePattern} endCap={key} />
                </button>
              })}
            </div>
          </fieldset>
        </div>
      })()}
      </>}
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

export function BarAppearanceSettings({ preferences, groups, projectStartDate, earliestTaskStartDate, defaultElapsedStartDate, onChange, onChangeElapsedTime, onClose }: {
  onClose: () => void
  groups: { id: string; name: string; status: string }[]
  preferences: BarPreferences
  projectStartDate?: string | null
  earliestTaskStartDate?: string | null
  defaultElapsedStartDate: string
  onChange: (preferences: BarPreferences) => void
  onChangeElapsedTime: (patch: Partial<ElapsedTimeSettings>) => void
}) {
  const [section, setSection] = useState<'bars' | 'elapsed'>('bars')
  const [scope, setScope] = useState('tasks')
  const hiddenGroups = groups.filter(task => resolveBarAppearance(preferences, task, 'phase').hidden)
  const elapsed = preferences.elapsedTime ?? DEFAULT_ELAPSED_TIME
  const updateElapsed = (patch: Partial<ElapsedTimeSettings>) => onChangeElapsedTime(patch)
  return <aside id="bar-appearance-panel" aria-label="バーの表示設定" className="workspace-panel flex max-h-[55%] min-h-0 w-full shrink-0 flex-col border-t md:max-h-none md:w-[280px] md:border-l md:border-t-0"
    onKeyDown={e => { if (e.key === 'Escape' && !e.defaultPrevented) { e.stopPropagation(); onClose() } }}>
      <div className="workspace-border flex shrink-0 items-center justify-between border-b px-4 py-3">
        <h3 className="text-sm font-semibold">表示設定</h3>
        <Button variant="ghost" size="icon-sm" aria-label="表示設定を閉じる" onClick={onClose}><X className="size-4" /></Button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-3 p-4">
      <Tabs value={section} onValueChange={v => { if (v === 'bars' || v === 'elapsed') setSection(v) }} className="flex min-h-0 flex-1 flex-col">
        <TabsList aria-label="表示設定の種類" className="w-full shrink-0">
          <TabsTrigger value="bars" className="flex-1">バー・文字</TabsTrigger>
          <TabsTrigger value="elapsed" className="flex-1">経過日数</TabsTrigger>
        </TabsList>
        <TabsContent value="bars" className="mt-3 flex min-h-0 flex-1 flex-col gap-3">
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
        </TabsContent>
        <TabsContent value="elapsed" className="mt-3 min-h-0 flex-1 space-y-4 overflow-y-auto [scrollbar-gutter:stable]">
          <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
            <input type="checkbox" className="accent-indigo-600" checked={elapsed.enabled}
              onChange={e => updateElapsed({ enabled: e.target.checked, startDate: e.target.checked ? (elapsed.startDate ?? defaultElapsedStartDate) : elapsed.startDate })} />
            経過日数を表示する
          </label>
          <label className="grid gap-1 text-xs">単位
            <select className="w-full rounded-md border bg-background p-2 text-sm" value={elapsed.unit}
              onChange={e => { if (validElapsedTimeUnit(e.target.value)) updateElapsed({ unit: e.target.value }) }}>
              {Object.entries(ELAPSED_TIME_UNITS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          <div className="space-y-2">
            <label className="grid gap-1 text-xs">カウント開始日
              <input type="date" className="w-full rounded-md border bg-background p-2 text-sm" value={elapsed.startDate ?? ''}
                onChange={e => {
                  const value = e.target.value
                  if (!value) updateElapsed({ startDate: null })
                  else if (validIsoDate(value)) updateElapsed({ startDate: value })
                }} />
            </label>
            {(validIsoDate(projectStartDate) || validIsoDate(earliestTaskStartDate)) && <div className="flex flex-wrap gap-1.5">
              {validIsoDate(projectStartDate) && <Button type="button" variant="outline" size="xs"
                disabled={elapsed.startDate === projectStartDate}
                onClick={() => updateElapsed({ startDate: projectStartDate })}>プロジェクト開始日</Button>}
              {validIsoDate(earliestTaskStartDate) && earliestTaskStartDate !== projectStartDate && <Button type="button" variant="outline" size="xs"
                disabled={elapsed.startDate === earliestTaskStartDate}
                onClick={() => updateElapsed({ startDate: earliestTaskStartDate })}>先頭タスク開始日</Button>}
            </div>}
          </div>
          {elapsed.enabled && !elapsed.startDate && <p role="status" className="text-xs text-amber-600">カウント開始日を設定すると時間行の下に表示されます。</p>}
          <p className="text-xs text-muted-foreground">開始日当日を1（1日 / 1週 / 1ヶ月）、開始日より前をマイナス表示します。プロジェクト共通設定として保存され、PDF出力にも反映されます。</p>
        </TabsContent>
      </Tabs>
      </div>
    </aside>
}
