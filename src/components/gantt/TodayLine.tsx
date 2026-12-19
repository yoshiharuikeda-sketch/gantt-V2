'use client'

import { getLayoutViewport, toLayoutPixels } from '@/lib/utils/appZoom'
import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { AppearanceColorPicker } from './AppearanceColorPicker'
import { BarColorPalette } from './BarColorPalette'
import {
  DEFAULT_TODAY_LINE,
  TODAY_LINE_STYLES,
  formatTodayLineDate,
  isDarkHexColor,
  todayLineDashArray,
  validTodayLineColor,
  type TodayLineAppearance,
  type TodayLineStyle,
} from '@/lib/utils/todayLineAppearance'
import { useLocale, useT } from '@/components/i18n/LocaleController'
import { todayLineStyleLabel } from '@/lib/i18n/messages'

export function TodayLineStyleControls({
  color,
  style,
  showDate,
  mode = 'today',
  showModeSelector = false,
  dateHint,
  onChangeColor,
  onChangeStyle,
  onChangeShowDate,
  onChangeMode,
  onReset,
  resetLabel,
  horizontal = false,
}: {
  horizontal?: boolean
  color: string
  style: TodayLineStyle
  showDate: boolean
  mode?: 'today' | 'progress'
  showModeSelector?: boolean
  dateHint?: string
  onChangeColor: (color: string) => void
  onChangeStyle: (style: TodayLineStyle) => void
  onChangeShowDate: (showDate: boolean) => void
  onChangeMode?: (mode: 'today' | 'progress') => void
  onReset?: () => void
  resetLabel?: string
}) {
  const locale = useLocale()
  const t = useT()
  const resolvedDateHint = dateHint ?? t('今日の日付（MM/DD）を線の上部に表示します。', "Displays today's date (MM/DD) above the line.")
  const resolvedResetLabel = resetLabel ?? t('標準に戻す', 'Reset to default')
  const modeControl = <>
      {showModeSelector && onChangeMode && (
        <div className="space-y-1">
          <label className="grid gap-1 text-xs">
            {t('表示する線', 'Line mode')}
            <select
              className="w-full rounded-md border bg-background p-2 text-sm"
              value={mode}
              onChange={event => onChangeMode(event.target.value === 'progress' ? 'progress' : 'today')}
            >
              <option value="today">{t('今日の日付線', 'Today line')}</option>
              <option value="progress">{t('イナヅマ線', 'Progress line')}</option>
            </select>
          </label>
          {!horizontal && mode === 'progress' && (
            <p className="text-xs text-muted-foreground">{t('タスクごとに今日の日付からバーの進捗位置へ線を出します。未来の0%・完了済み・展開中のフェーズ行は対象外です（折りたたみ中のフェーズは集約進捗率で結びます）。', 'Branches from today to each task’s bar progress position. Future 0%, completed, and expanded phase rows are excluded (collapsed phases use aggregated progress).')}</p>
          )}
        </div>
      )}

  </>
  const dateControl = <>
      <div className="space-y-1">
        <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            className="accent-indigo-600"
            checked={showDate}
            onChange={event => onChangeShowDate(event.target.checked)}
          />
          {t('日付を表示する', 'Show date')}
        </label>
        {!horizontal && resolvedDateHint && <p className="text-xs text-muted-foreground">{resolvedDateHint}</p>}
      </div>

  </>
  const patternControl = <>
      <fieldset className="space-y-1.5">
        <legend className="text-xs">{t('線の種類', 'Line style')}</legend>
        <div className="grid grid-cols-2 gap-1.5">
          {(Object.keys(TODAY_LINE_STYLES) as TodayLineStyle[]).map(key => {
            const selected = style === key
            return (
              <button
                key={key}
                type="button"
                aria-pressed={selected}
                onClick={() => onChangeStyle(key)}
                className={`flex cursor-pointer flex-col items-center gap-1 rounded-md border px-2 py-1.5 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-indigo-600 ${
                  selected
                    ? 'border-primary bg-accent font-medium ring-1 ring-primary'
                    : 'border-border bg-background hover:bg-accent/50'
                }`}
              >
                <svg aria-hidden="true" viewBox="0 0 80 6" className="h-1.5 w-full overflow-visible">
                  <line
                    x1="2"
                    x2="78"
                    y1="3"
                    y2="3"
                    stroke={color}
                    strokeWidth="2"
                    strokeLinecap={key === 'dashed' ? 'butt' : 'round'}
                    strokeDasharray={todayLineDashArray(key)}
                  />
                </svg>
                <span>{todayLineStyleLabel(key, locale)}</span>
              </button>
            )
          })}
        </div>
      </fieldset>

  </>
  const colorControl = <>
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs">{t('線の色', 'Line color')}</span>
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
            <span>{t('任意の色', 'Custom')}</span>
            <input
              type="color"
              aria-label={t('線の色を自由に選択', 'Pick a custom line color')}
              value={color}
              onChange={event => {
                if (validTodayLineColor(event.target.value)) onChangeColor(event.target.value)
              }}
              className="h-6 w-8 cursor-pointer rounded border border-input bg-transparent p-0.5"
            />
          </label>
        </div>
        <BarColorPalette color={color} label={t('線の色', 'Line color')} onChange={onChangeColor} />
      </div>

  </>
  return <div className={horizontal ? 'grid grid-cols-1 gap-5 sm:grid-cols-2 sm:gap-x-8' : 'space-y-3'}>
    {horizontal ? <>
      <div className="min-w-0 space-y-4">
        {modeControl}
        <AppearanceColorPicker label={t('線の色', 'Line color')} color={color} fallback={color} onChange={onChangeColor} />
        <label className="flex items-center justify-between text-xs">{t('任意の色', 'Custom color')}<input type="color" aria-label={t('線の色を自由に選択', 'Pick a custom line color')} value={color}
          className="h-7 w-10 rounded border border-input bg-transparent p-0.5" onChange={event => { if (validTodayLineColor(event.target.value)) onChangeColor(event.target.value) }} /></label>
      </div>
      <div className="min-w-0 space-y-4">{patternControl}{dateControl}</div>
    </> : <>{modeControl}{dateControl}{patternControl}{colorControl}</>}
    {onReset && <Button type="button" variant="ghost" size="xs" className={horizontal ? 'justify-self-end sm:col-span-2' : undefined} onClick={onReset}>{resolvedResetLabel}</Button>}
  </div>
}

export function TodayLineStroke({ appearance, left }: { appearance: TodayLineAppearance; left: number }) {
  return <svg aria-hidden="true" className="pointer-events-none absolute inset-y-0 h-full w-0.5 overflow-visible" style={{ left }}>
    <line x1="1" x2="1" y1="0" y2="100%" stroke={appearance.color} strokeWidth="2"
      strokeLinecap={appearance.style === 'dashed' ? 'butt' : 'round'} strokeDasharray={todayLineDashArray(appearance.style)} />
  </svg>
}

export function TodayLine({
  x,
  appearance,
  onChange,
  progressPoints,
  width,
  height,
  todayDate,
  stickyTop = 56,
  readOnly = false,
}: {
  readOnly?: boolean
  x: number
  progressPoints?: string
  width?: number
  height?: number
  todayDate?: string
  stickyTop?: number
  appearance: TodayLineAppearance
  onChange: (appearance: TodayLineAppearance) => void
}) {
  const t = useT()
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const [editing, setEditing] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const lineRef = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    const element = menuRef.current
    if (!menu || !element) return
    const bounds = element.getBoundingClientRect()
    element.style.left = `${Math.max(8, Math.min(toLayoutPixels(menu.x), getLayoutViewport().width - toLayoutPixels(bounds.width) - 8))}px`
    element.style.top = `${Math.max(8, Math.min(toLayoutPixels(menu.y), getLayoutViewport().height - toLayoutPixels(bounds.height) - 8))}px`
    element.querySelector('button')?.focus()
    const outside = (event: PointerEvent) => { if (event.target instanceof Node && !element.contains(event.target)) setMenu(null) }
    const dismiss = () => setMenu(null)
    document.addEventListener('pointerdown', outside)
    window.addEventListener('resize', dismiss)
    window.addEventListener('scroll', dismiss, true)
    return () => {
      document.removeEventListener('pointerdown', outside)
      window.removeEventListener('resize', dismiss)
      window.removeEventListener('scroll', dismiss, true)
    }
  }, [menu])
  const openEditor = () => { if (!readOnly) { setMenu(null); setEditing(true) } }
  const openContextMenu = (event: React.MouseEvent<Element>) => {
    event.preventDefault()
    event.stopPropagation()
    if (readOnly) return
    const bounds = event.currentTarget.getBoundingClientRect()
    setMenu({ x: event.clientX || bounds.right, y: event.clientY || bounds.top })
  }
  const strokeLineCap = appearance.style === 'dashed' ? 'butt' : 'round'
  const dateLabel = todayDate ? formatTodayLineDate(todayDate) : ''
  const badgeWidth = 42
  const maxBadgeLeft = Math.max(2, (width ?? x + badgeWidth) - badgeWidth - 2)
  const badgeLeft = Math.max(2, Math.min(maxBadgeLeft, x - badgeWidth / 2))
  return <>
    {appearance.mode === 'progress' && progressPoints && <svg width={width} height={height} aria-label={t('イナヅマ線', 'Progress line')} className="pointer-events-none absolute left-0 top-0 z-10 overflow-hidden">
      <polyline points={progressPoints} fill="none" stroke={appearance.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap={strokeLineCap} strokeDasharray={todayLineDashArray(appearance.style)} className="cursor-context-menu" style={{ pointerEvents: 'stroke' }} onClick={openEditor} onContextMenu={openContextMenu} />
    </svg>}
    <button ref={lineRef} disabled={readOnly} type="button" aria-label={t('今日の日付線の表示設定', 'Today line appearance settings')} aria-haspopup="menu"
      title={readOnly ? t('今日の日付線', 'Today line') : t('今日の日付線（クリック・右クリックで色・線種・日付表示を変更）', 'Today line (click or right-click to change color, style, or date display)')}
      className="absolute inset-y-0 z-10 w-3 cursor-context-menu rounded-none hover:bg-blue-400/10 focus-visible:outline-2 focus-visible:outline-indigo-500"
      style={{ left: x - 5, ...(appearance.mode === 'progress' ? { bottom: 'auto', height: 12 } : {}) }} onClick={openEditor}
      onContextMenu={openContextMenu}>
      {appearance.mode !== 'progress' && <TodayLineStroke appearance={appearance} left={5} />}
    </button>
    {appearance.showDate && dateLabel && (
      <div className="pointer-events-none absolute inset-y-0 z-[15] min-h-6" style={{ left: badgeLeft, width: badgeWidth }}>
        <div className="sticky pt-0.5" style={{ top: stickyTop }}>
          <button
            type="button"
            disabled={readOnly}
            data-today-line-date
            aria-label={t(`今日の日付 ${dateLabel}`, `Today's date ${dateLabel}`)}
            title={readOnly ? t(`今日の日付（${dateLabel}）`, `Today's date (${dateLabel})`) : t(`今日の日付（${dateLabel}・クリックで設定を変更）`, `Today's date (${dateLabel} — click to change settings)`)}
            onClick={openEditor}
            onContextMenu={openContextMenu}
            className="pointer-events-auto inline-flex h-[18px] w-full cursor-pointer items-center justify-center rounded-sm border border-slate-900/15 px-1 text-[10px] font-semibold leading-none tabular-nums shadow-xs disabled:cursor-default focus-visible:outline-2 focus-visible:outline-indigo-500"
            style={{ backgroundColor: appearance.color, color: isDarkHexColor(appearance.color) ? '#ffffff' : '#0f172a' }}
          >
            {dateLabel}
          </button>
        </div>
      </div>
    )}
    {menu && createPortal(<div ref={menuRef} role="menu" aria-label={t('今日の日付線の設定', 'Today line settings')}
      className="fixed z-50 max-w-[calc(calc(var(--app-vw)*100)-16px)] rounded-lg border bg-popover p-1 text-sm text-popover-foreground shadow-lg"
      style={{ left: toLayoutPixels(menu.x), top: toLayoutPixels(menu.y) }} onContextMenu={event => event.preventDefault()}
      onKeyDown={event => {
        if (event.key === 'Escape' || event.key === 'Tab') {
          event.preventDefault(); setMenu(null); lineRef.current?.focus({ preventScroll: true })
        }
      }}>
      <button type="button" role="menuitem" className="rounded px-3 py-2 hover:bg-accent focus:bg-accent focus:outline-none" onClick={openEditor}>{t('線種・色・日付表示を変更…', 'Change style, color, or date…')}</button>
    </div>, document.body)}
    <Dialog open={editing} onOpenChange={open => { setEditing(open); if (!open) lineRef.current?.focus({ preventScroll: true }) }}>
      <DialogContent className="max-h-[calc(calc(var(--app-vh)*100)-2rem)] overflow-y-auto">
        <DialogTitle>{t('今日の日付線の表示設定', 'Today Line Appearance')}</DialogTitle>
        <DialogDescription>{t('変更はすぐに反映され、プロジェクト共通の設定としてデータベースに保存されます。', 'Changes apply immediately and are saved as shared project settings.')}</DialogDescription>
        <TodayLineStyleControls
          showModeSelector
          mode={appearance.mode ?? 'today'}
          color={appearance.color}
          style={appearance.style}
          showDate={appearance.showDate ?? false}
          onChangeMode={mode => onChange({ ...appearance, mode })}
          onChangeColor={color => onChange({ ...appearance, color })}
          onChangeStyle={style => onChange({ ...appearance, style })}
          onChangeShowDate={showDate => onChange({ ...appearance, showDate })}
          onReset={() => onChange({ ...DEFAULT_TODAY_LINE })}
        />
      </DialogContent>
    </Dialog>
  </>
}
