'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { addMonths, eachDayOfInterval, endOfMonth, endOfWeek, format, startOfMonth, startOfWeek } from 'date-fns'
import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { AppearanceColorPicker } from './AppearanceColorPicker'
import { BarColorPalette } from './BarColorPalette'
import { useLocale, useT } from '@/components/i18n/LocaleController'
import {
  CALENDAR_SHADE_PATTERNS,
  applyCustomHolidayRange,
  calendarShadeCss,
  calendarShadePatternLabel,
  dayShadeKind,
  isoDateRange,
  toggleShadedWeekday,
  updateCustomDateOverride,
  weekdayShortLabel,
  type CalendarShadePattern,
  type CalendarStyleSettings,
} from '@/lib/utils/calendarStyle'
import { japaneseHolidayName } from '@/lib/utils/japaneseHolidays'

const weekdayOrder = (weekStartsOn: 0 | 1 = 1) => Array.from({ length: 7 }, (_, index) => (weekStartsOn + index) % 7)
const SHADE_PATTERNS = Object.keys(CALENDAR_SHADE_PATTERNS) as CalendarShadePattern[]

function CustomDateCalendar({
  value,
  field = 'customHolidays',
  onChange,
}: {
  value: CalendarStyleSettings
  field?: 'customHolidays' | 'customWorkdays'
  onChange: (dates: string[]) => void
}) {
  const locale = useLocale()
  const t = useT()
  const isWorkdayMode = field === 'customWorkdays'
  const selectedDates = value[field]
  const todayIso = useMemo(() => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Tokyo' }), [])
  const [month, setMonth] = useState(() => {
    const initial = selectedDates[0]
    if (initial) {
      const [y, m] = initial.split('-').map(Number)
      return new Date(y, m - 1, 1)
    }
    return startOfMonth(new Date())
  })
  const [drag, setDrag] = useState<{ start: string; end: string; mode: 'add' | 'remove' } | null>(null)
  const dragRef = useRef(drag)
  useEffect(() => { dragRef.current = drag }, [drag])
  const anchorRef = useRef<string | null>(null)
  const customRef = useRef(selectedDates)
  useEffect(() => { customRef.current = selectedDates }, [selectedDates])
  const onChangeRef = useRef(onChange)
  useEffect(() => { onChangeRef.current = onChange }, [onChange])

  useEffect(() => {
    const commitDrag = () => {
      const active = dragRef.current
      if (!active) return
      dragRef.current = null
      setDrag(null)
      onChangeRef.current(applyCustomHolidayRange(customRef.current, active.start, active.end, active.mode))
    }
    window.addEventListener('pointerup', commitDrag)
    window.addEventListener('pointercancel', commitDrag)
    return () => {
      window.removeEventListener('pointerup', commitDrag)
      window.removeEventListener('pointercancel', commitDrag)
    }
  }, [])

  const days = useMemo(() => {
    const start = startOfWeek(startOfMonth(month), { weekStartsOn: value.weekStartsOn ?? 1 })
    const end = endOfWeek(endOfMonth(month), { weekStartsOn: value.weekStartsOn ?? 1 })
    return eachDayOfInterval({ start, end })
  }, [month, value.weekStartsOn])

  const previewSet = useMemo(() => {
    if (!drag) return null
    return new Set(applyCustomHolidayRange(selectedDates, drag.start, drag.end, drag.mode))
  }, [drag, selectedDates])

  const dragRangeSet = useMemo(() => (drag ? new Set(isoDateRange(drag.start, drag.end)) : null), [drag])
  const selectedSet = useMemo(() => new Set(selectedDates), [selectedDates])
  const activeMonth = month.getMonth()
  const monthHeading = locale === 'en' ? format(month, 'MMM yyyy') : `${month.getFullYear()}年${month.getMonth() + 1}月`

  return (
    <div className="select-none space-y-2">
      <div className="flex items-center justify-between gap-1">
        <Button type="button" variant="ghost" size="icon-xs" aria-label={t('前の月', 'Previous month')} onClick={() => setMonth(m => addMonths(m, -1))}>
          <ChevronLeft className="size-3.5" />
        </Button>
        <div className="flex items-center gap-1.5">
          <span className="text-xs font-semibold tabular-nums">{monthHeading}</span>
          <Button type="button" variant="ghost" size="xs" className="h-5 px-1.5 text-[10px]" onClick={() => setMonth(startOfMonth(new Date()))}>
            {t('今日', 'Today')}
          </Button>
        </div>
        <Button type="button" variant="ghost" size="icon-xs" aria-label={t('次の月', 'Next month')} onClick={() => setMonth(m => addMonths(m, 1))}>
          <ChevronRight className="size-3.5" />
        </Button>
      </div>

      <div className="grid grid-cols-7 gap-0.5 text-center">
        {weekdayOrder(value.weekStartsOn).map(dow => (
          <span key={dow} className={`py-0.5 text-[10px] font-medium ${dow === 0 ? 'workspace-sun-ink' : dow === 6 ? 'workspace-sat-ink' : 'text-muted-foreground'}`}>
            {locale === 'en' ? weekdayShortLabel(dow, locale).slice(0, 2) : weekdayShortLabel(dow, locale)}
          </span>
        ))}
        {days.map(date => {
          const iso = format(date, 'yyyy-MM-dd')
          const dow = date.getDay()
          const inMonth = date.getMonth() === activeMonth
          const isSelected = previewSet ? previewSet.has(iso) : selectedSet.has(iso)
          const inDrag = dragRangeSet?.has(iso) ?? false
          const isToday = iso === todayIso
          const holiday = value.shadeHolidays ? japaneseHolidayName(iso, locale) : null
          const baseShade = dayShadeKind(iso, dow, { ...value, [field]: [] })
          const title = holiday ? `${iso.replaceAll('-', '/')} ${holiday}` : iso.replaceAll('-', '/')

          return (
            <button
              key={iso}
              type="button"
              title={title}
              aria-label={title}
              aria-pressed={isSelected}
              onPointerDown={event => {
                if (event.button !== 0) return
                event.preventDefault()
                const mode: 'add' | 'remove' = selectedSet.has(iso) ? 'remove' : 'add'
                if (event.shiftKey && anchorRef.current) {
                  onChange(applyCustomHolidayRange(selectedDates, anchorRef.current, iso, mode))
                  anchorRef.current = iso
                  return
                }
                anchorRef.current = iso
                const nextDrag = { start: iso, end: iso, mode }
                dragRef.current = nextDrag
                setDrag(nextDrag)
              }}
              onPointerEnter={() => {
                if (!dragRef.current) return
                const nextDrag = { ...dragRef.current, end: iso }
                dragRef.current = nextDrag
                setDrag(nextDrag)
              }}
              onKeyDown={event => {
                if (event.key !== 'Enter' && event.key !== ' ') return
                event.preventDefault()
                const mode: 'add' | 'remove' = selectedSet.has(iso) ? 'remove' : 'add'
                onChange(applyCustomHolidayRange(selectedDates, iso, iso, mode))
                anchorRef.current = iso
              }}
              className={`relative flex h-7 cursor-pointer items-center justify-center rounded text-[11px] tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-indigo-600 ${
                isSelected
                  ? isWorkdayMode
                    ? 'bg-emerald-600 font-semibold text-white'
                    : 'bg-primary font-semibold text-primary-foreground'
                  : inDrag
                    ? 'bg-accent text-foreground'
                    : baseShade
                      ? 'bg-muted/70 hover:bg-accent'
                      : 'hover:bg-accent'
              } ${!inMonth && !isSelected ? 'opacity-40' : ''} ${isToday && !isSelected ? 'ring-1 ring-indigo-500' : ''} ${
                !isSelected && (dow === 0 || holiday) ? 'workspace-sun-ink' : !isSelected && dow === 6 ? 'workspace-sat-ink' : ''
              }`}
            >
              {date.getDate()}
            </button>
          )
        })}
      </div>

      {selectedDates.length > 0 && (
        <div className="flex items-center justify-between border-t pt-2 text-[11px] text-muted-foreground">
          <span>{t(`${selectedDates.length}日選択中`, `${selectedDates.length} selected`)}</span>
          <Button type="button" variant="ghost" size="xs" className="h-5 px-1.5 text-[11px]" onClick={() => onChange([])}>
            {t('クリア', 'Clear')}
          </Button>
        </div>
      )}
    </div>
  )
}

export function CalendarStyleControls({
  value,
  onChange,
  onReset,
  resetLabel,
  horizontal = false,
}: {
  value: CalendarStyleSettings
  horizontal?: boolean
  onChange: (patch: Partial<CalendarStyleSettings>) => void
  onReset?: () => void
  resetLabel?: string
}) {
  const locale = useLocale()
  const t = useT()
  const [colorTarget, setColorTarget] = useState<'satColor' | 'sunColor' | 'weekdayColor'>('sunColor')

  return (
    <div className={horizontal ? "grid grid-cols-1 gap-5 sm:grid-cols-2 sm:gap-x-8" : "space-y-3"}>
      <div className="min-w-0 space-y-3">
      <label className="flex items-center justify-between gap-3 text-xs">
        {t('週の開始曜日', 'Week starts on')}
        <select className="rounded-md border border-border bg-background px-2 py-1 text-xs"
          value={value.weekStartsOn ?? 1} onChange={event => onChange({ weekStartsOn: event.target.value === '0' ? 0 : 1 })}>
          <option value="1">{t('月曜日', 'Monday')}</option>
          <option value="0">{t('日曜日', 'Sunday')}</option>
        </select>
      </label>
      <fieldset className="space-y-1.5">
        <legend className="text-xs font-medium">{t('網掛けする曜日', 'Shaded weekdays')}</legend>
        <div className="grid grid-cols-7 gap-1">
          {weekdayOrder(value.weekStartsOn).map(day => {
            const active = value.shadedWeekdays.includes(day)
            const label = weekdayShortLabel(day, locale)
            const tone = day === 0 ? 'workspace-sun-ink' : day === 6 ? 'workspace-sat-ink' : ''
            return (
              <button
                key={day}
                type="button"
                aria-pressed={active}
                aria-label={label}
                onClick={() => onChange({ shadedWeekdays: toggleShadedWeekday(value.shadedWeekdays, day) })}
                className={`flex h-7 cursor-pointer items-center justify-center rounded-md border text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-indigo-600 ${
                  active
                    ? `border-primary bg-accent ring-1 ring-primary ${tone}`
                    : `border-border bg-background hover:bg-accent/50 ${tone || 'text-muted-foreground'}`
                }`}
              >
                {locale === 'en' ? label.slice(0, 2) : label}
              </button>
            )
          })}
        </div>
      </fieldset>

      <fieldset className="space-y-1.5">
        <legend className="text-xs font-medium">{t('網掛けのパターン', 'Shading pattern')}</legend>
        <div className="grid grid-cols-2 gap-1.5">
          {SHADE_PATTERNS.map(pattern => {
            const active = value.shadePattern === pattern
            const label = calendarShadePatternLabel(pattern, locale)
            return (
              <button
                key={pattern}
                type="button"
                aria-pressed={active}
                onClick={() => onChange({ shadePattern: pattern })}
                className={`flex cursor-pointer items-center gap-2 rounded-md border px-2 py-1.5 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-indigo-600 ${
                  active ? 'border-primary bg-accent font-medium ring-1 ring-primary' : 'border-border bg-background hover:bg-accent/50'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="h-4 w-5 shrink-0 rounded-xs border border-border/80"
                  style={calendarShadeCss(value.sunColor, pattern)}
                />
                <span className="truncate">{label}</span>
              </button>
            )
          })}
        </div>
      </fieldset>

      {horizontal ? <div className="space-y-1">
        <AppearanceColorPicker label={t('土曜の色', 'Saturday color')} color={value.satColor} fallback={value.satColor} onChange={satColor => onChange({ satColor })} />
        <AppearanceColorPicker label={t('日曜・祝日の色', 'Sunday / holiday color')} color={value.sunColor} fallback={value.sunColor} onChange={sunColor => onChange({ sunColor })} />
        <AppearanceColorPicker label={t('平日の色', 'Weekday color')} color={value.weekdayColor} fallback={value.weekdayColor} onChange={weekdayColor => onChange({ weekdayColor })} />
      </div> : <>
      <fieldset className="space-y-2">
        <legend className="text-xs font-medium">{t('網掛けの色', 'Shading colors')}</legend>
        <div className="grid grid-cols-3 gap-1.5">
          {([
            ['satColor', t('土', 'Sat'), value.satColor],
            ['sunColor', t('日・祝', 'Sun/Hol'), value.sunColor],
            ['weekdayColor', t('平日', 'Other'), value.weekdayColor],
          ] as const).map(([key, label, color]) => {
            const active = colorTarget === key
            return (
              <button
                key={key}
                type="button"
                aria-pressed={active}
                onClick={() => setColorTarget(key)}
                className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-md border px-1.5 py-1 text-[11px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-indigo-600 ${
                  active ? 'border-primary bg-accent font-medium ring-1 ring-primary' : 'border-border bg-background hover:bg-accent/50'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="size-3 shrink-0 rounded-xs border border-slate-400/50"
                  style={{ backgroundColor: color }}
                />
                <span className="truncate">{label}</span>
              </button>
            )
          })}
        </div>
        <BarColorPalette
          key={colorTarget}
          color={value[colorTarget]}
          label={t('網掛けの色パレット', 'Shading color palette')}
          onChange={color => onChange({ [colorTarget]: color })}
        />
      </fieldset>

      </>}
      </div>
      <div className="min-w-0 space-y-4">
      <div className="space-y-2">
        <label className="flex cursor-pointer items-center gap-2 text-xs">
          <input
            type="checkbox"
            className="accent-indigo-600"
            checked={value.shadeHolidays}
            onChange={e => onChange({ shadeHolidays: e.target.checked })}
          />
          {t('日本の祝日を網掛け', 'Shade JP holidays')}
        </label>
        <label className="flex cursor-pointer items-center gap-2 text-xs">
          <input
            type="checkbox"
            className="accent-indigo-600"
            checked={value.shadeInWeekView}
            onChange={e => onChange({ shadeInWeekView: e.target.checked })}
          />
          {t('週表示でも網掛け', 'Shade in week view')}
        </label>
        <label className="flex cursor-pointer items-center gap-2 text-xs">
          <input
            type="checkbox"
            className="accent-indigo-600"
            checked={value.shadeInMonthView}
            onChange={e => onChange({ shadeInMonthView: e.target.checked })}
          />
          {t('月表示でも網掛け', 'Shade in month view')}
        </label>
        <label className="flex cursor-pointer items-center gap-2 text-xs">
          <input
            type="checkbox"
            className="accent-indigo-600"
            checked={value.showWeekdays}
            onChange={e => onChange({ showWeekdays: e.target.checked })}
          />
          {t('曜日を表示', 'Show weekdays')}
        </label>
        <label className="flex cursor-pointer items-center gap-2 text-xs">
          <input
            type="checkbox"
            className="accent-indigo-600"
            checked={value.emphasizeBoundaries}
            onChange={e => onChange({ emphasizeBoundaries: e.target.checked })}
          />
          {t('週・月・年境界を強調', 'Emphasize boundaries')}
        </label>
      </div>

      {([
        { field: 'customHolidays', title: t('追加の網掛け日', 'Custom dates'), dates: value.customHolidays },
        { field: 'customWorkdays', title: t('稼働日にする日（網掛け解除）', 'Working days (no shading)'), dates: value.customWorkdays },
      ] as const).map(section => (
      <div key={section.field} className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium">{section.title}</span>
          {section.dates.length > 0 && (
            <button
              type="button"
              onClick={() => onChange({ [section.field]: [] })}
              className="text-[11px] text-muted-foreground hover:text-foreground"
            >
              {t('すべて解除', 'Clear all')}
            </button>
          )}
        </div>
        <Popover>
          <PopoverTrigger
            render={<Button type="button" variant="outline" size="xs" className="w-full justify-between" />}
          >
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays className="size-3.5" aria-hidden="true" />
              {t('カレンダーから選択', 'Pick from calendar')}
            </span>
            {section.dates.length > 0 && (
              <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                section.field === 'customWorkdays' ? 'bg-emerald-500/15 text-emerald-700' : 'bg-primary/15 text-primary'
              }`}>
                {section.dates.length}
              </span>
            )}
          </PopoverTrigger>
          <PopoverContent align="start" side="bottom" className="w-64 p-2.5">
            <CustomDateCalendar
              value={value}
              field={section.field}
              onChange={dates => onChange(updateCustomDateOverride(value, section.field, dates))}
            />
          </PopoverContent>
        </Popover>
        {section.dates.length > 0 && (
          <div className="flex max-h-24 flex-wrap gap-1 overflow-y-auto pt-0.5">
            {section.dates.map(isoDate => (
              <span
                key={isoDate}
                className="inline-flex items-center gap-1 rounded border border-border bg-muted/50 px-1.5 py-0.5 text-[11px] tabular-nums"
              >
                {isoDate.replaceAll('-', '/')}
                <button
                  type="button"
                  aria-label={t(`${isoDate}を削除`, `Remove ${isoDate}`)}
                  onClick={() => onChange({ [section.field]: section.dates.filter(d => d !== isoDate) })}
                  className="rounded hover:bg-accent"
                >
                  <X className="size-3" aria-hidden="true" />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>
      ))}

      </div>
      {onReset && (
        <Button type="button" className={horizontal ? "justify-self-end sm:col-span-2" : undefined} variant="ghost" size="xs" onClick={onReset}>
          {resetLabel ?? t('標準に戻す', 'Reset')}
        </Button>
      )}
    </div>
  )
}
