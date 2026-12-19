'use client'

import { ChartTextSettingsControls, TaskPanelSettingsControls } from './GanttTextSettings'
import { getLayoutViewport, toLayoutPixels } from '@/lib/utils/appZoom'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { GripHorizontal, X } from 'lucide-react'
import { AppearanceColorPicker } from './AppearanceColorPicker'
import { BarAppearancePreview } from './BarAppearancePreview'
import { BarColorPalette } from './BarColorPalette'
import { MilestoneGraphic } from './MilestoneGraphic'
import { MILESTONE_SHAPES, MILESTONE_SIZES, validMilestoneSize, type MilestoneShape, type MilestoneSize } from '@/lib/utils/milestoneAppearance'
import { LineBarGraphic } from './LineBarGraphic'
import { TodayLineStyleControls } from './TodayLine'
import { CalendarStyleControls } from './CalendarStyleControls'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { Button } from '@/components/ui/button'
import { applyBarAppearance, resetBarAppearance, sharedBarAppearance } from '@/lib/utils/bulkBarAppearance'
import { BAR_PATTERNS, resolvedBarPattern, type BarPattern, DEFAULT_BAR_COLORS, LABEL_ALIGNMENTS, LINE_END_CAPS, LINE_PATTERNS, validLabelAlignment, setGroupVisibility, resolveBarAppearance, barSurface, groupBarSurface, type BarPreferences, type BarAppearance, type LabelAlignment, type LineEndCap, type LinePattern } from '@/lib/utils/barAppearance'
import { DEFAULT_ELAPSED_TIME, ELAPSED_TIME_UNITS, validElapsedTimeUnit, validIsoDate, type ElapsedTimeSettings, type ElapsedTimeUnit } from '@/lib/utils/elapsedTime'
import { DEFAULT_TODAY_LINE, type TodayLineAppearance } from '@/lib/utils/todayLineAppearance'
import { DEFAULT_CALENDAR_STYLE, type CalendarStyleSettings } from '@/lib/utils/calendarStyle'
import { useLocale, useT } from '@/components/i18n/LocaleController'
import { barStyleLabel, elapsedUnitLabel, labelAlignmentLabel, lineEndCapLabel, linePatternLabel } from '@/lib/i18n/messages'

export function BarAppearanceForm({ preferences, task, isGroup = false, isMilestone: isMilestoneProp, groupIds = [], selectedIds, milestoneIds = [], horizontal = false, readOnly = false, chartTextSettings, onChange }: {
  preferences: BarPreferences
  horizontal?: boolean
  readOnly?: boolean
  chartTextSettings?: ReactNode
  groupIds?: string[]
  selectedIds?: string[]
  milestoneIds?: string[]
  isGroup?: boolean
  isMilestone?: boolean
  task?: { id: string; name: string; status: string; start_date?: string | null; end_date?: string | null }
  onChange: (preferences: BarPreferences) => void
}) {
  const locale = useLocale()
  const t = useT()
  const target = task?.id ?? ''
  const isMilestone = isMilestoneProp ?? (!isGroup && !selectedIds?.length && Boolean(task?.start_date && task.start_date === task.end_date))
  const override = target ? preferences.tasks[target] : undefined
  const defaults = isGroup ? { color: null, style: 'standard' as const, hidden: false, ...preferences.groupDefaults } : isMilestone ? { ...preferences.defaults, ...preferences.milestoneDefaults } : preferences.defaults
  const shared = selectedIds?.length ? sharedBarAppearance(preferences, selectedIds, groupIds, isMilestone ? selectedIds : milestoneIds) : null
  const mixed = shared?.mixed ?? []
  const value = shared?.value ?? (task ? { ...defaults, ...override } : defaults)
  const update = (patch: Partial<BarAppearance>) => onChange(selectedIds?.length
    ? applyBarAppearance(preferences, selectedIds, patch)
    : target
    ? { ...preferences, tasks: { ...preferences.tasks, [target]: { ...override, ...patch } } }
    : isMilestone ? { ...preferences, milestoneDefaults: { ...preferences.milestoneDefaults, ...patch } }
    : isGroup ? { ...preferences, groupDefaults: { ...preferences.groupDefaults, ...patch } }
    : { ...preferences, defaults: { ...preferences.defaults, ...patch } })
  const reset = () => {
    if (selectedIds?.length) return onChange(resetBarAppearance(preferences, selectedIds))
    if (!target && isMilestone) return onChange({ ...preferences, milestoneDefaults: {} })
    if (!target) return onChange(isGroup
      ? { ...setGroupVisibility(preferences, groupIds, false), groupDefaults: { color: null, style: 'standard', hidden: false } }
      : { ...preferences, defaults: { color: null, style: 'standard' } })
    const next = { ...preferences.tasks }
    delete next[target]
    onChange({ ...preferences, tasks: next })
  }
  const dateControl = horizontal && !target && !selectedIds?.length ? <label className="flex items-center justify-between gap-3 text-xs">
    {t('開始日・終了日', 'Start and end dates')}
    <input type="checkbox" aria-label={t('開始日・終了日を表示', 'Show start and end dates')} checked={value.showDates ?? false} onChange={event => update({ showDates: event.target.checked })} className="size-4 accent-primary" />
  </label> : (
      <label className="grid gap-1 text-xs">{t('開始日・終了日', 'Start and end dates')}
        <select className="w-full rounded-md border bg-background p-2 text-sm"
          value={mixed.includes('showDates') ? 'mixed' : target && !selectedIds?.length && override?.showDates === undefined ? 'inherit' : value.showDates ? 'show' : 'hide'}
          onChange={event => event.target.value === 'inherit'
            ? onChange(applyBarAppearance(preferences, selectedIds?.length ? selectedIds : [target], {}, ['showDates']))
            : update({ showDates: event.target.value === 'show' })}>
          {mixed.includes('showDates') && <option value="mixed" disabled>{t('混在', 'Mixed')}</option>}
          {(target || selectedIds?.length) && <option value="inherit">{t('全体設定に従う', 'Use global setting')}</option>}
          <option value="show">{t('表示する', 'Show')}</option>
          <option value="hide">{t('非表示にする', 'Hide')}</option>
        </select>
      </label>
  )
  const barControls = <>
      {isGroup && target && <label className="grid gap-1 text-xs">{t('グループバーの表示', 'Group bar visibility')}
        <select className="w-full rounded-md border bg-background p-2 text-sm" value={mixed.includes('hidden') ? 'mixed' : value.hidden ? 'hide' : 'show'}
          onChange={e => {
            update({ hidden: e.target.value === 'hide' })
          }}>
          {mixed.includes('hidden') && <option value="mixed" disabled>{t('混在', 'Mixed')}</option>}
          <option value="show">{t('表示する', 'Show')}</option><option value="hide">{t('非表示にする', 'Hide')}</option>
        </select>
      </label>}
      {isGroup && !target && <fieldset className="space-y-2">
        <legend className="text-xs">{t('グループバー全体の表示', 'All group bars visibility')}</legend>
        <div className="flex gap-2">
          <Button variant="outline" size="xs" onClick={() => onChange(setGroupVisibility(preferences, groupIds, false))}>{t('すべて表示', 'Show all')}</Button>
          <Button variant="outline" size="xs" onClick={() => onChange(setGroupVisibility(preferences, groupIds, true))}>{t('すべて非表示', 'Hide all')}</Button>
        </div>
        <p className="text-xs text-muted-foreground">{t('個別の表示指定も解除して適用します。色・バーの種類は保持します。', 'Clears individual visibility overrides. Keeps bar color and style.')}</p>
      </fieldset>}
      {horizontal ? <AppearanceColorPicker label={t('バーの色', 'Bar color')} color={mixed.includes('color') ? null : value.color} fallback={isGroup ? DEFAULT_BAR_COLORS.phase : isMilestone ? DEFAULT_BAR_COLORS.milestone : DEFAULT_BAR_COLORS.task}
        mixed={mixed.includes('color')} onChange={color => update({ color })} onReset={() => update({ color: null })} /> : <>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs">{t('バーの色', 'Bar color')}</span>
        <Button variant="outline" size="xs" aria-pressed={!mixed.includes('color') && value.color == null} onClick={() => update({ color: null })}>{t('標準色', 'Default')}</Button>
      </div>
      <BarColorPalette color={mixed.includes('color') ? null : value.color} onChange={color => update({ color })} />
      </>}
      {isMilestone && <>
        <fieldset className="space-y-2">
          <legend className="text-xs">{t('マイルストーンの形', 'Milestone shape')}</legend>
          <div className="grid grid-cols-2 gap-2">
            {(Object.keys(MILESTONE_SHAPES) as MilestoneShape[]).map(shape => <Button key={shape} type="button" variant="outline" size="sm"
              aria-pressed={!mixed.includes('milestoneShape') && (value.milestoneShape ?? 'diamond') === shape}
              className={!mixed.includes('milestoneShape') && (value.milestoneShape ?? 'diamond') === shape ? 'border-primary bg-accent ring-1 ring-primary' : undefined}
              onClick={() => update({ milestoneShape: shape })}>
              <MilestoneGraphic shape={shape} size={12} color={value.color ?? DEFAULT_BAR_COLORS.milestone} />
              {t(MILESTONE_SHAPES[shape], { diamond: 'Diamond', circle: 'Circle', square: 'Square', triangle: 'Triangle' }[shape])}
            </Button>)}
          </div>
        </fieldset>
        <label className="grid gap-1 text-xs">{t('マイルストーンの大きさ', 'Milestone size')}
          <select className="w-full rounded-md border bg-background p-2 text-sm" value={mixed.includes('milestoneSize') ? 'mixed' : value.milestoneSize ?? 'normal'}
            onChange={event => { if (validMilestoneSize(event.target.value)) update({ milestoneSize: event.target.value }) }}>
            {mixed.includes('milestoneSize') && <option value="mixed" disabled>{t('混在', 'Mixed')}</option>}
            {(Object.keys(MILESTONE_SIZES) as MilestoneSize[]).map(size => <option key={size} value={size}>{t(MILESTONE_SIZES[size], { small: 'Small', normal: 'Standard', large: 'Large' }[size])}</option>)}
          </select>
        </label>
      </>}
      {!isMilestone && <>
      <fieldset className="space-y-2">
        <legend className="text-xs">{t('バーの種類', 'Bar style')}{mixed.includes('style') && <span className="ml-1 text-muted-foreground">{t('（混在）', ' (Mixed)')}</span>}</legend>
        <div className="grid grid-cols-2 gap-2">
          {(['standard', 'line'] as const).map(style => {
            const label = barStyleLabel(style, locale)
            const selected = !mixed.includes('style') && (style === 'line' ? value.style === 'line' : value.style !== 'line')
            const color = (!mixed.includes('color') && value.color) || (isGroup ? DEFAULT_BAR_COLORS.phase : DEFAULT_BAR_COLORS.task)
            return <button key={style} type="button" aria-label={label} title={label} aria-pressed={selected} onClick={() => update(style === 'line' || isGroup ? { style } : { style, barPattern: resolvedBarPattern(value) })}
              className={`flex h-16 min-w-0 cursor-pointer flex-col items-center justify-center gap-1 rounded-md border px-3 transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-indigo-600 ${selected ? 'border-primary bg-accent ring-1 ring-primary' : 'border-border bg-background hover:bg-accent/50'}`}>
              <span aria-hidden="true" className="flex h-6 items-center justify-center">
                {style === 'line' ? <LineBarGraphic inline width={64} color={color} pattern={value.linePattern ?? 'solid'} endCap={value.lineEndCap ?? 'none'} /> : <span className="block w-16" style={{ height: isGroup ? 10 : 14, ...(isGroup ? groupBarSurface(color, style, value.barPattern) : barSurface(color, style, value.barPattern)) }} />}
              </span>
              <span className="text-xs">{label}</span>
            </button>
          })}
        </div>
      </fieldset>
      {!isGroup && (value.style !== 'line' || mixed.includes('style')) && <fieldset className="space-y-2">
        <legend className="text-xs">{t('バーの模様', 'Bar pattern')}{mixed.includes('barPattern') && <span className="ml-1 text-muted-foreground">{t('（混在）', ' (Mixed)')}</span>}</legend>
        <div className="grid grid-cols-3 gap-2">
          {(Object.keys(BAR_PATTERNS) as BarPattern[]).map(pattern => {
            const label = t(BAR_PATTERNS[pattern], { light: 'Light fill', outline: 'Outline', striped: 'Hatched' }[pattern])
            const selected = !mixed.includes('barPattern') && resolvedBarPattern(value) === pattern
            const color = (!mixed.includes('color') && value.color) || (isGroup ? DEFAULT_BAR_COLORS.phase : DEFAULT_BAR_COLORS.task)
            return <button key={pattern} type="button" aria-label={label} title={label} aria-pressed={selected} onClick={() => update({ style: 'standard', barPattern: pattern })}
              className={`flex h-16 min-w-0 cursor-pointer flex-col items-center justify-center gap-1 rounded-md border px-2 text-xs focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-indigo-600 ${selected ? 'border-primary bg-accent ring-1 ring-primary' : 'border-border bg-background hover:bg-accent/50'}`}>
              <span aria-hidden="true" className="relative block h-3 w-12 overflow-hidden" style={barSurface(color, 'standard', pattern)}><span className="absolute inset-y-0 left-0 w-2/5" style={{ backgroundColor: color + '88' }} /></span>{label}
            </button>
          })}
        </div>
      </fieldset>}
      {(value.style === 'line' || mixed.includes('style')) && (() => {
        const previewColor = (!mixed.includes('color') && value.color) || (isGroup ? DEFAULT_BAR_COLORS.phase : isMilestone ? DEFAULT_BAR_COLORS.milestone : DEFAULT_BAR_COLORS.task)
        const activePattern: LinePattern = value.linePattern ?? 'solid'
        const activeEndCap: LineEndCap = value.lineEndCap ?? 'none'
        const patternKeys = Object.keys(LINE_PATTERNS) as LinePattern[]
        const endCapKeys = Object.keys(LINE_END_CAPS) as LineEndCap[]
        return <div className="space-y-3 rounded-md border border-border/70 bg-muted/20 p-2.5">
          <fieldset className="space-y-1.5">
            <legend className="text-xs">{t('線の種類', 'Line style')}{mixed.includes('linePattern') && <span className="ml-1 text-muted-foreground">{t('（混在）', ' (Mixed)')}</span>}</legend>
            <div className="grid grid-cols-2 gap-1.5">
              {patternKeys.map(key => {
                const label = linePatternLabel(key, locale)
                const selected = !mixed.includes('linePattern') && activePattern === key
                return <button key={key} type="button" aria-label={label} title={label} aria-pressed={selected}
                  onClick={() => update({ linePattern: key })}
                  className={`flex h-7 w-full cursor-pointer items-center justify-center rounded-md border px-3 transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-indigo-600 ${
                    selected ? 'border-primary bg-accent ring-1 ring-primary' : 'border-border bg-background hover:bg-accent/50'
                  }`}>
                  <LineBarGraphic inline width={72} color={previewColor} pattern={key} endCap="none" />
                </button>
              })}
            </div>
          </fieldset>
          <fieldset className="space-y-1.5">
            <legend className="text-xs">{t('両端の記号', 'End caps')}{mixed.includes('lineEndCap') && <span className="ml-1 text-muted-foreground">{t('（混在）', ' (Mixed)')}</span>}</legend>
            <div className="grid grid-cols-2 gap-1.5">
              {endCapKeys.map(key => {
                const label = lineEndCapLabel(key, locale)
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
  </>
  const textControls = <>
      <fieldset className="min-w-0 space-y-3">
        <legend className="sr-only">{t('タスク名', 'Task name')}</legend>
        {horizontal ? <AppearanceColorPicker label={t('文字色', 'Text color')} color={mixed.includes('labelColor') ? null : value.labelColor ?? null} fallback="var(--foreground)" resetLabel={t('テーマ色', 'Theme')}
          mixed={mixed.includes('labelColor')} onChange={labelColor => update({ labelColor })} onReset={() => update({ labelColor: null })} /> : <>
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs">{t('文字色', 'Text color')}</span>
          <Button variant="outline" size="xs" aria-pressed={!mixed.includes('labelColor') && value.labelColor == null} onClick={() => update({ labelColor: null })}>{t('テーマ色', 'Theme')}</Button>
        </div>
        <BarColorPalette label={t('文字色パレット', 'Text color palette')} color={mixed.includes('labelColor') ? null : value.labelColor ?? null} onChange={labelColor => update({ labelColor })} />
        </>}
        {horizontal ? <fieldset className="space-y-2">
          <legend className="text-xs">{t('タスク名の位置', 'Task name alignment')}</legend>
          <div className="grid grid-cols-3 gap-1">
            {(Object.keys(LABEL_ALIGNMENTS) as LabelAlignment[]).map(key => <Button key={key} type="button" size="sm" variant="outline" className={!mixed.includes('labelAlign') && (value.labelAlign ?? 'center') === key ? 'border-primary bg-accent ring-1 ring-primary' : undefined} aria-pressed={!mixed.includes('labelAlign') && (value.labelAlign ?? 'center') === key} onClick={() => update({ labelAlign: key })}>{labelAlignmentLabel(key, locale)}</Button>)}
          </div>
        </fieldset> : <>
        <label className="grid gap-1 text-xs">{t('表示位置', 'Label alignment')}
          <select className="w-full rounded-md border bg-background p-2 text-sm"
            value={mixed.includes('labelAlign') ? 'mixed' : value.labelAlign ?? 'center'}
            onChange={e => {
              if (validLabelAlignment(e.target.value)) update({ labelAlign: e.target.value })
            }}>
            {mixed.includes('labelAlign') && <option value="mixed" disabled>{t('混在', 'Mixed')}</option>}
            {(Object.keys(LABEL_ALIGNMENTS) as LabelAlignment[]).map(key => <option key={key} value={key}>{labelAlignmentLabel(key, locale)}</option>)}
          </select>
        </label>
        </>}
      </fieldset>
    {dateControl}
  </>
  return <div className="flex min-h-0 flex-1 flex-col gap-4">
    {horizontal ? <>
      <div className="grid min-h-0 grid-cols-1 gap-5 overflow-y-auto sm:grid-cols-2 sm:gap-6">
        <fieldset disabled={readOnly} className="min-w-0 space-y-3">{barControls}</fieldset>
        <div className="min-w-0 space-y-4 border-t border-border pt-4 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-6"><fieldset disabled={readOnly} className="space-y-4">{textControls}</fieldset>{chartTextSettings}</div>
      </div>
      <BarAppearancePreview appearance={value} color={value.color ?? (isGroup ? DEFAULT_BAR_COLORS.phase : isMilestone ? DEFAULT_BAR_COLORS.milestone : DEFAULT_BAR_COLORS.task)} isGroup={isGroup} isMilestone={isMilestone} />
    </> : <Tabs defaultValue="bar" className="flex min-h-0 flex-1 flex-col">
      <TabsList aria-label={t('表示設定の項目', 'Appearance categories')} className="w-full shrink-0">
        <TabsTrigger value="bar" className="flex-1">{t('バー', 'Bar')}</TabsTrigger>
        <TabsTrigger value="text" className="flex-1">{t('文字', 'Text')}</TabsTrigger>
      </TabsList>
      <TabsContent value="bar" className="min-h-0 flex-1 space-y-3 overflow-y-auto [scrollbar-gutter:stable]">{barControls}</TabsContent>
      <TabsContent value="text" className="min-h-0 flex-1 space-y-3 overflow-y-auto [scrollbar-gutter:stable]">{textControls}</TabsContent>
    </Tabs>}
    <div className="flex shrink-0 justify-end border-t border-border pt-2">
      <Button variant="ghost" size="xs" disabled={readOnly} onClick={reset}>{target ? t('個別設定を解除', 'Clear custom style') : t('全体設定を標準に戻す', 'Reset defaults')}</Button>
    </div>
  </div>
}

export function BarAppearanceSettings({ timelineSettings, readOnly = false, preferences, groups, projectStartDate, earliestTaskStartDate, defaultElapsedStartDate, onChange, onChangeElapsedTime, onChangeTodayLine, onChangeCalendarStyle, onClose }: {
  timelineSettings: ReactNode
  readOnly?: boolean
  onClose: () => void
  groups: { id: string; name: string; status: string }[]
  preferences: BarPreferences
  projectStartDate?: string | null
  earliestTaskStartDate?: string | null
  defaultElapsedStartDate: string
  onChange: (preferences: BarPreferences) => void
  onChangeElapsedTime: (patch: Partial<ElapsedTimeSettings>) => void
  onChangeTodayLine: (todayLine: TodayLineAppearance) => void
  onChangeCalendarStyle: (patch: Partial<CalendarStyleSettings>) => void
}) {
  const locale = useLocale()
  const t = useT()
  const [section, setSection] = useState<'bars' | 'calendar' | 'todayLine' | 'elapsed' | 'panel' | 'timeline'>(readOnly ? 'panel' : 'bars')
  const [scope, setScope] = useState('tasks')
  const panelRef = useRef<HTMLDivElement>(null)
  const dragOrigin = useRef<{ pointerX: number; pointerY: number; left: number; top: number } | null>(null)
  const [dragging, setDragging] = useState(false)
  const [position, setPosition] = useState<{ left: number; top: number }>(() => {
    if (typeof window === 'undefined') return { left: 24, top: 112 }
    const panelWidth = Math.min(780, getLayoutViewport().width - 16)
    return { left: Math.max(8, (getLayoutViewport().width - panelWidth) / 2), top: Math.max(8, Math.min(40, (getLayoutViewport().height - 640) / 2)) }
  })

  useEffect(() => {
    const clamp = () => {
      const rect = panelRef.current?.getBoundingClientRect()
      const w = rect ? toLayoutPixels(rect.width) : 780
      const h = rect ? toLayoutPixels(rect.height) : 420
      setPosition(prev => ({
        left: Math.max(8, Math.min(getLayoutViewport().width - w - 8, prev.left)),
        top: Math.max(8, Math.min(getLayoutViewport().height - Math.min(h, 80) - 8, prev.top)),
      }))
    }
    const onPointerMove = (event: PointerEvent) => {
      const origin = dragOrigin.current
      if (!origin) return
      const rect = panelRef.current?.getBoundingClientRect()
      const w = rect ? toLayoutPixels(rect.width) : 780
      const nextLeft = Math.max(8, Math.min(getLayoutViewport().width - w - 8, origin.left + toLayoutPixels(event.clientX - origin.pointerX)))
      const nextTop = Math.max(8, Math.min(getLayoutViewport().height - 56, origin.top + toLayoutPixels(event.clientY - origin.pointerY)))
      setPosition({ left: nextLeft, top: nextTop })
    }
    const onPointerUp = () => {
      if (!dragOrigin.current) return
      dragOrigin.current = null
      setDragging(false)
    }
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerUp)
    window.addEventListener('resize', clamp)
    return () => {
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerUp)
      window.removeEventListener('resize', clamp)
    }
  }, [])

  const hiddenGroups = groups.filter(task => resolveBarAppearance(preferences, task, 'phase').hidden)
  const elapsed = preferences.elapsedTime ?? DEFAULT_ELAPSED_TIME
  const todayLine = preferences.todayLine ?? DEFAULT_TODAY_LINE
  const calendarStyle = preferences.calendarStyle ?? DEFAULT_CALENDAR_STYLE
  const updateElapsed = (patch: Partial<ElapsedTimeSettings>) => onChangeElapsedTime(patch)

  if (typeof document === 'undefined') return null
  return createPortal(
    <div
      ref={panelRef}
      id="bar-appearance-panel"
      role="dialog"
      aria-modal="false"
      aria-label={t('バーの表示設定', 'Bar appearance settings')}
      style={{ left: position.left, top: position.top, maxHeight: `calc(calc(var(--app-vh)*100) - ${position.top + 8}px)` }}
      onKeyDown={e => { if (e.key === 'Escape' && !e.defaultPrevented) { e.stopPropagation(); onClose() } }}
      className="fixed z-40 flex max-h-[calc(calc(var(--app-vh)*100)-16px)] w-[780px] max-w-[calc(calc(var(--app-vw)*100)-16px)] flex-col overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-2xl ring-1 ring-foreground/10"
    >
      <div
        onPointerDown={event => {
          if (event.button !== 0) return
          if (event.target instanceof Element && event.target.closest('button')) return
          event.preventDefault()
          dragOrigin.current = {
            pointerX: event.clientX,
            pointerY: event.clientY,
            left: position.left,
            top: position.top,
          }
          setDragging(true)
        }}
        className={`flex shrink-0 select-none items-center justify-between border-b border-border px-3.5 py-2.5 ${
          dragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      >
        <div className="flex items-center gap-2">
          <GripHorizontal aria-hidden="true" className="size-4 text-muted-foreground" />
          <h3 className="text-sm font-semibold">{t('表示設定', 'Appearance')}</h3>
        </div>
        <Button variant="ghost" size="icon-sm" aria-label={t('表示設定を閉じる', 'Close appearance settings')} onClick={onClose}>
          <X className="size-4" />
        </Button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-3 p-4 sm:px-5">
      <Tabs value={section} onValueChange={v => { if (v === 'bars' || v === 'calendar' || v === 'todayLine' || v === 'elapsed' || v === 'panel' || v === 'timeline') setSection(v) }} className="flex min-h-0 flex-1 flex-col">
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
        <TabsList aria-label={t('表示設定の種類', 'Appearance sections')} className="h-auto max-w-full shrink-0 flex-wrap">
          <TabsTrigger value="bars" className="px-3 text-xs">{t('バー', 'Bars')}</TabsTrigger>
          <TabsTrigger disabled={readOnly} value="calendar" className="px-3 text-xs">{t('休日', 'Days')}</TabsTrigger>
          <TabsTrigger disabled={readOnly} value="todayLine" className="px-3 text-xs">{t('日付線', 'Today')}</TabsTrigger>
          <TabsTrigger disabled={readOnly} value="elapsed" className="px-3 text-xs">{t('経過', 'Elapsed')}</TabsTrigger>
          <TabsTrigger value="panel" className="px-3 text-xs">{t('タスクパネル', 'Task panel')}</TabsTrigger>
          <TabsTrigger value="timeline" className="px-3 text-xs">{t('タイムライン', 'Timeline')}</TabsTrigger>
        </TabsList>
        {section === 'bars' && <div role="group" aria-label={t('設定対象', 'Target')} className="flex gap-1">
          <Button type="button" variant="outline" size="sm" className={scope === 'tasks' ? 'border-primary bg-accent ring-1 ring-primary' : undefined} aria-pressed={scope === 'tasks'} onClick={() => setScope('tasks')}>{t('通常タスク', 'Regular tasks')}</Button>
          <Button type="button" variant="outline" size="sm" className={scope === 'groups' ? 'border-primary bg-accent ring-1 ring-primary' : undefined} aria-pressed={scope === 'groups'} onClick={() => setScope('groups')}>{t('グループ', 'Groups')}</Button>
          <Button type="button" variant="outline" size="sm" className={scope === 'milestones' ? 'border-primary bg-accent ring-1 ring-primary' : undefined} aria-pressed={scope === 'milestones'} onClick={() => setScope('milestones')}>{t('マイルストーン', 'Milestones')}</Button>
        </div>}
        </div>
        <TabsContent value="timeline" className="mt-3 min-h-0 space-y-4 overflow-y-auto text-sm">
          {timelineSettings}
        </TabsContent>
        <TabsContent value="panel" className="mt-4 min-h-0 overflow-y-auto"><TaskPanelSettingsControls /></TabsContent>
        <TabsContent value="bars" className="mt-4 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto">
          <BarAppearanceForm horizontal readOnly={readOnly} chartTextSettings={<ChartTextSettingsControls />} isMilestone={scope === 'milestones'} key={scope} groupIds={groups.map(task => task.id)} isGroup={scope === 'groups'} preferences={preferences} onChange={onChange} />
          {scope === 'groups' && hiddenGroups.length > 0 && <div className="max-h-28 shrink-0 space-y-2 overflow-y-auto border-t pt-3">
            <p className="text-xs font-medium">{t('非表示のグループバー', 'Hidden group bars')}</p>
            {hiddenGroups.map(task => <div key={task.id} className="flex items-center justify-between gap-2 text-xs">
              <span className="truncate">{task.name || t('名称未設定', 'Untitled')}</span>
              <Button disabled={readOnly} variant="outline" size="xs" aria-label={t(`${task.name}のバーを再表示`, `Show bar for ${task.name || 'Untitled'}`)} onClick={() => onChange({ ...preferences,
                tasks: { ...preferences.tasks, [task.id]: { ...preferences.tasks[task.id], hidden: false } } })}>{t('再表示', 'Show')}</Button>
            </div>)}
          </div>}
        </TabsContent>
        <TabsContent value="calendar" className="mt-3 min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]">
          <CalendarStyleControls horizontal
            value={calendarStyle}
            onChange={onChangeCalendarStyle}
            onReset={() => onChangeCalendarStyle({
              ...DEFAULT_CALENDAR_STYLE,
              shadedWeekdays: [...DEFAULT_CALENDAR_STYLE.shadedWeekdays],
              customHolidays: [],
              customWorkdays: [],
            })}
          />
        </TabsContent>
        <TabsContent value="todayLine" className="mt-3 min-h-0 flex-1 space-y-3 overflow-y-auto [scrollbar-gutter:stable]">
          <TodayLineStyleControls horizontal
            showModeSelector
            mode={todayLine.mode ?? 'today'}
            color={todayLine.color}
            style={todayLine.style}
            showDate={todayLine.showDate ?? false}
            onChangeMode={mode => onChangeTodayLine({ ...todayLine, mode })}
            onChangeColor={color => onChangeTodayLine({ ...todayLine, color })}
            onChangeStyle={style => onChangeTodayLine({ ...todayLine, style })}
            onChangeShowDate={showDate => onChangeTodayLine({ ...todayLine, showDate })}
            onReset={() => onChangeTodayLine({ ...DEFAULT_TODAY_LINE })}
          />
        </TabsContent>
        <TabsContent value="elapsed" className="mt-4 grid min-h-0 grid-cols-1 items-start content-start gap-5 overflow-y-auto sm:grid-cols-2 sm:gap-x-8">
          <label className="flex cursor-pointer items-center gap-2 self-start text-sm font-medium sm:col-span-2">
            <input type="checkbox" className="accent-indigo-600" checked={elapsed.enabled}
              onChange={e => updateElapsed({ enabled: e.target.checked, startDate: e.target.checked ? (elapsed.startDate ?? defaultElapsedStartDate) : elapsed.startDate })} />
            {t('経過日数を表示する', 'Show elapsed time')}
          </label>
          <label className="grid gap-1 text-xs">{t('単位', 'Unit')}
            <select className="w-full rounded-md border bg-background p-2 text-sm" value={elapsed.unit}
              onChange={e => { if (validElapsedTimeUnit(e.target.value)) updateElapsed({ unit: e.target.value }) }}>
              {(Object.keys(ELAPSED_TIME_UNITS) as ElapsedTimeUnit[]).map(key => <option key={key} value={key}>{elapsedUnitLabel(key, locale)}</option>)}
            </select>
          </label>
          <div className="space-y-2">
            <label className="grid gap-1 text-xs">{t('カウント開始日', 'Start date')}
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
                onClick={() => updateElapsed({ startDate: projectStartDate })}>{t('プロジェクト開始日', 'Project start')}</Button>}
              {validIsoDate(earliestTaskStartDate) && earliestTaskStartDate !== projectStartDate && <Button type="button" variant="outline" size="xs"
                disabled={elapsed.startDate === earliestTaskStartDate}
                onClick={() => updateElapsed({ startDate: earliestTaskStartDate })}>{t('先頭タスク開始日', 'First task start')}</Button>}
            </div>}
          </div>
          {elapsed.enabled && !elapsed.startDate && <p role="status" className="text-xs text-amber-600">{t('カウント開始日を設定すると時間行の下に表示されます。', 'Set a start date to show elapsed time below the timeline header.')}</p>}
        </TabsContent>
      </Tabs>
      </div>
    </div>,
    document.body,
  )
}
