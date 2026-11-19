'use client'

import { useState } from 'react'
import { X } from 'lucide-react'
import { BarColorPalette } from './BarColorPalette'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { Button } from '@/components/ui/button'
import { BAR_STYLES, LABEL_ALIGNMENTS, validLabelAlignment, setGroupVisibility, barLabelColor, barSurface, resolveBarAppearance, validBarStyle, type BarPreferences, type BarAppearance } from '@/lib/utils/barAppearance'

export function BarAppearanceForm({ preferences, task, isGroup = false, groupIds = [], onChange }: {
  preferences: BarPreferences
  groupIds?: string[]
  isGroup?: boolean
  task?: { id: string; name: string; status: string; start_date?: string | null; end_date?: string | null }
  onChange: (preferences: BarPreferences) => void
}) {
  const milestone = !isGroup && task?.start_date != null && task.start_date === task.end_date
  const target = task?.id ?? ''
  const override = target ? preferences.tasks[target] : undefined
  const defaults = isGroup ? { color: null, style: 'standard' as const, hidden: false, ...preferences.groupDefaults } : preferences.defaults
  const value = task ? { ...defaults, ...override } : defaults
  const preview = resolveBarAppearance(preferences, task ?? { id: '', status: 'in_progress' }, isGroup ? 'phase' : 'task')
  const update = (patch: Partial<BarAppearance>) => onChange(target
    ? { ...preferences, tasks: { ...preferences.tasks, [target]: { ...override, ...patch } } }
    : isGroup ? { ...preferences, groupDefaults: { ...preferences.groupDefaults, ...patch } }
    : { ...preferences, defaults: { ...preferences.defaults, ...patch } })
  const reset = () => {
    if (!target) return onChange(isGroup
      ? { ...setGroupVisibility(preferences, groupIds, false), groupDefaults: { color: null, style: 'standard', hidden: false } }
      : { ...preferences, defaults: { color: null, style: 'standard' } })
    const next = { ...preferences.tasks }
    delete next[target]
    onChange({ ...preferences, tasks: next })
  }
  return <div className="flex min-h-0 flex-1 flex-col gap-3">
    <div className="shrink-0 rounded-md border border-border bg-background p-2" role="group" aria-label="表示プレビュー">
      <p className="mb-2 text-xs font-medium text-muted-foreground">プレビュー</p>
      {milestone ? <div className="relative h-12 overflow-hidden" aria-label="マイルストーンのプレビュー">
        <div className="absolute size-3.5" style={{ left: 'calc(50% - 7px)', top: preview.labelAlign === 'center' ? 'calc(65% - 7px)' : 'calc(50% - 7px)', transform: 'rotate(45deg)', backgroundColor: preview.color }} />
        <span data-preview-label className="pointer-events-none absolute truncate text-xs font-medium"
          style={{ color: barLabelColor({ labelColor: preview.labelColor }), ...(preview.labelAlign === 'center'
            ? { left: 0, right: 0, top: 0, textAlign: 'center' }
            : preview.labelAlign === 'right' ? { left: 'calc(50% + 14px)', right: 0, top: '50%', transform: 'translateY(-50%)', textAlign: 'left' }
              : { left: 0, right: 'calc(50% + 14px)', top: '50%', transform: 'translateY(-50%)', textAlign: 'right' }) }}>
          {task?.name || 'マイルストーン'}
        </span>
      </div> : <div className="relative h-10 overflow-hidden" aria-label="バーのプレビュー">
        <div className="absolute inset-0" style={isGroup && preview.style === 'standard'
          ? { backgroundColor: preview.color, clipPath: 'polygon(0 0,100% 0,100% 100%,calc(100% - 6px) 50%,6px 50%,0 100%)' }
          : barSurface(preview.color, preview.style)} />
        {!isGroup && preview.style !== 'line' && <div className="absolute inset-y-0 left-0 w-1/2" style={{ backgroundColor: preview.color + '55' }} />}
        <div className="absolute inset-x-0 top-0 h-full">
          <span data-preview-label className="pointer-events-none absolute inset-x-1 text-xs font-medium"
            style={{ top: preview.style === 'line' ? 0 : '25%', color: barLabelColor(preview), textAlign: preview.labelAlign ?? 'left' }}>
            {task?.name || (isGroup ? 'グループバー' : 'タスク名')}
          </span>
        </div>
      </div>}
      <p className="text-xs text-muted-foreground">{isGroup ? '標準はグループ専用の形状です。非表示でも子タスクと日付は維持されます。' : 'マイルストーンは菱形を維持し、指定色を反映します。'}</p>
    </div>
    <Tabs defaultValue="bar" className="flex min-h-0 flex-1 flex-col">
      <TabsList aria-label="表示設定の項目" className="w-full shrink-0">
        <TabsTrigger value="bar" className="flex-1">バー</TabsTrigger>
        <TabsTrigger value="text" className="flex-1">文字</TabsTrigger>
      </TabsList>
      <TabsContent value="bar" className="min-h-0 flex-1 space-y-3 overflow-y-auto [scrollbar-gutter:stable]">
      {isGroup && target && <label className="grid gap-1 text-xs">グループバーの表示
        <select className="w-full rounded-md border bg-background p-2 text-sm" value={target && override?.hidden === undefined ? 'inherit' : value.hidden ? 'hide' : 'show'}
          onChange={e => {
            if (e.target.value === 'inherit') {
              const next = { ...override }; delete next.hidden
              onChange({ ...preferences, tasks: { ...preferences.tasks, [target]: next } })
            } else update({ hidden: e.target.value === 'hide' })
          }}>
          {target && <option value="inherit">全体設定に合わせる</option>}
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
      <label className="grid gap-1 text-xs">バーの色
        <select className="w-full rounded-md border bg-background p-2 text-sm" value={target && override?.color === undefined ? 'inherit' : value.color === null ? 'auto' : 'custom'}
          onChange={e => {
            if (e.target.value === 'inherit') {
              const next = { ...override }; delete next.color
              onChange({ ...preferences, tasks: { ...preferences.tasks, [target]: next } })
            } else update({ color: e.target.value === 'auto' ? null : '#6366f1' })
          }}>
          {target && <option value="inherit">全体設定に合わせる</option>}
          <option value="auto">自動（ステータス・タスク種別）</option><option value="custom">指定色</option>
        </select>
      </label>
      <BarColorPalette color={value.color} onChange={color => update({ color })} />
      {value.color && <p className="flex items-center gap-2 text-xs text-slate-600">
        現在の色 <span className="inline-block h-4 w-4 rounded-sm border border-slate-300" style={{ backgroundColor: value.color }} aria-hidden="true" />
        <span>{value.color.toUpperCase()}</span>
      </p>}
      <label className="grid gap-1 text-xs">バーの種類
        <select className="w-full rounded-md border bg-background p-2 text-sm" value={target && override?.style === undefined ? 'inherit' : value.style}
          onChange={e => {
            if (e.target.value === 'inherit') {
              const next = { ...override }; delete next.style
              onChange({ ...preferences, tasks: { ...preferences.tasks, [target]: next } })
            } else if (validBarStyle(e.target.value)) update({ style: e.target.value })
          }}>
          {target && <option value="inherit">全体設定に合わせる</option>}
          {Object.entries(BAR_STYLES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>
      </TabsContent>
      <TabsContent value="text" className="min-h-0 flex-1 space-y-3 overflow-y-auto [scrollbar-gutter:stable]">
      <fieldset className="min-w-0 space-y-3">
        <legend className="sr-only">タスク名</legend>
        <label className="grid gap-1 text-xs">文字色
          <select className="w-full rounded-md border bg-background p-2 text-sm"
            value={target && override?.labelColor === undefined ? 'inherit' : value.labelColor == null ? 'auto' : 'custom'}
            onChange={e => {
              if (e.target.value === 'inherit') {
                const next = { ...override }; delete next.labelColor
                onChange({ ...preferences, tasks: { ...preferences.tasks, [target]: next } })
              } else update({ labelColor: e.target.value === 'auto' ? null : '#6366f1' })
            }}>
            {target && <option value="inherit">全体設定に合わせる</option>}
            <option value="auto">自動（テーマに合わせる）</option><option value="custom">指定色</option>
          </select>
        </label>
        <BarColorPalette label="文字色パレット" color={value.labelColor ?? null} onChange={labelColor => update({ labelColor })} />
        <label className="grid gap-1 text-xs">表示位置
          <select className="w-full rounded-md border bg-background p-2 text-sm"
            value={target && override?.labelAlign === undefined ? 'inherit' : value.labelAlign ?? 'left'}
            onChange={e => {
              if (e.target.value === 'inherit') {
                const next = { ...override }; delete next.labelAlign
                onChange({ ...preferences, tasks: { ...preferences.tasks, [target]: next } })
              } else if (validLabelAlignment(e.target.value)) update({ labelAlign: e.target.value })
            }}>
            {target && <option value="inherit">全体設定に合わせる</option>}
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
      <p className="text-xs text-muted-foreground">自分用の表示設定です。個別設定はバーを右クリックしてください。</p>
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
