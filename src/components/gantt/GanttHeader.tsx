'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { differenceInCalendarDays, parseISO } from 'date-fns'
import { TimelineContextMenu } from './TimelineContextMenu'
import { createTimelineAxis, type TimelineAxis, type FoldedDateRange } from '@/lib/utils/timelineAxis'
import { timelineBoundaryLines, timelineColumns } from '@/lib/utils/timelineColumns'
import { barLabelLayout } from '@/lib/utils/barAppearance'
import { DEFAULT_CALENDAR_STYLE, dayShadeKind, shadeColorForKind, type CalendarStyleSettings } from '@/lib/utils/calendarStyle'
import { japaneseHolidayName } from '@/lib/utils/japaneseHolidays'
import { elapsedTimelineColumns, isElapsedTimeActive, type ElapsedTimeSettings } from '@/lib/utils/elapsedTime'
import { useLocale, useT } from '@/components/i18n/LocaleController'
import type { Locale } from '@/lib/i18n/locale'

type Column = ReturnType<typeof timelineColumns>[number]
const describe = (range: FoldedDateRange, locale: Locale) => locale === 'en'
  ? `${range.start.replaceAll('-', '/')} – ${range.end.replaceAll('-', '/')}`
  : `${range.start.replaceAll('-', '/')}〜${range.end.replaceAll('-', '/')}`
function extend(a: FoldedDateRange, b: FoldedDateRange): FoldedDateRange {
  return { start: a.start < b.start ? a.start : b.start, end: a.end > b.end ? a.end : b.end }
}

export function GanttHeader({ axis, columns, foldedRanges, elapsedTime, calendarStyle = DEFAULT_CALENDAR_STYLE, zoomLevel = 'day', disabled, onFold, onRestore, onRestoreAll }: {
  axis: TimelineAxis
  columns: Column[]
  foldedRanges: FoldedDateRange[]
  elapsedTime?: ElapsedTimeSettings
  calendarStyle?: CalendarStyleSettings
  zoomLevel?: 'day' | 'week' | 'month'
  disabled: boolean
  onFold: (range: FoldedDateRange) => void
  onRestore: (range: FoldedDateRange) => void
  onRestoreAll: () => void
}) {
  const locale = useLocale()
  const t = useT()
  const headerRef = useRef<HTMLDivElement>(null)
  const [abbreviateMonths, setAbbreviateMonths] = useState(false)
  useEffect(() => {
    const labels = Array.from(headerRef.current?.querySelectorAll<HTMLElement>('[data-month-label]') ?? [])
    const complete = labels.filter(label => label.dataset.monthComplete === 'true')
    // A clipped month at the timeline edge must not force every full month to abbreviate.
    const candidates = complete.length ? complete : labels
    const observer = new ResizeObserver(() => {
      setAbbreviateMonths(candidates.some(label => {
        const fullText = label.querySelector<HTMLElement>('[data-month-full]')
        return fullText !== null && fullText.getBoundingClientRect().width > label.getBoundingClientRect().width
      }))
    })
    for (const label of candidates) {
      observer.observe(label)
      const fullText = label.querySelector('[data-month-full]')
      if (fullText) observer.observe(fullText)
    }
    return () => observer.disconnect()
  }, [columns, axis])
  const [selection, setSelection] = useState<FoldedDateRange | null>(null)
  const anchor = useRef<FoldedDateRange | null>(null)
  const dragging = useRef(false)
  const [menu, setMenu] = useState<{ x: number; y: number; range: FoldedDateRange; folded: boolean } | null>(null)
  const closeMenu = useCallback(() => setMenu(null), [])
  useEffect(() => {
    const finish = () => { dragging.current = false }
    window.addEventListener('pointerup', finish)
    window.addEventListener('blur', finish)
    return () => { window.removeEventListener('pointerup', finish); window.removeEventListener('blur', finish) }
  }, [])
  const select = (column: Column, shift: boolean) => {
    if (disabled) return
    const range = { start: column.start, end: column.end }
    if (!shift || !anchor.current) anchor.current = range
    setSelection(extend(anchor.current, range))
  }
  const openMenu = (event: React.MouseEvent<HTMLButtonElement>, range: FoldedDateRange, folded: boolean) => {
    if (disabled) return
    event.preventDefault(); event.stopPropagation(); dragging.current = false
    const target = !folded && selection && selection.start <= range.start && selection.end >= range.end ? selection : range
    if (!folded) { setSelection(target); if (target === range) anchor.current = range }
    const rect = event.currentTarget.getBoundingClientRect()
    setMenu({ x: event.clientX || rect.left, y: event.clientY || rect.bottom, range: target, folded })
  }
  const showElapsed = isElapsedTimeActive(elapsedTime)
  const elapsedColumns = useMemo(() => showElapsed ? elapsedTimelineColumns(axis, elapsedTime, locale) : [], [axis, elapsedTime, showElapsed, locale])
  const boundaryLines = useMemo(
    () => timelineBoundaryLines(axis, zoomLevel, calendarStyle.emphasizeBoundaries, calendarStyle.weekStartsOn),
    [axis, zoomLevel, calendarStyle.emphasizeBoundaries, calendarStyle.weekStartsOn],
  )
  return <div ref={headerRef} className={`relative border-b border-slate-200 bg-slate-50 ${showElapsed ? 'h-20' : 'h-14'}`} style={{ width: axis.width }} aria-label={t('日付ヘッダー', 'Date header')}
    onKeyDown={event => { if (event.key === 'Escape') { setSelection(null); anchor.current = null } }}>
    {columns.map((column, index) => {
      const selected = !!selection && selection.start <= column.start && selection.end >= column.end
      const label = barLabelLayout(column.width, 'center', 0, column.x, { left: column.x, right: column.x + column.width, gaps: axis.gaps })
      const groupStart = index === 0 || column.sublabel !== columns[index - 1].sublabel
      const groupWidth = groupStart ? (columns.slice(index + 1).find(next => next.sublabel !== column.sublabel)?.x ?? axis.width) - column.x : 0
      const isDay = zoomLevel === 'day'
      const shade = isDay ? dayShadeKind(column.start, column.weekday, calendarStyle) : null
      const holidayName = isDay && calendarStyle.shadeHolidays ? japaneseHolidayName(column.start, locale) : null
      const columnDesc = isDay
        ? `${column.start.replaceAll('-', '/')}${calendarStyle.showWeekdays ? ` (${column.weekdayLabel})` : ''}${holidayName ? (locale === 'en' ? ` - ${holidayName}` : `（${holidayName}）`) : ''}`
        : describe(column, locale)
      const dayToneClass = selected
        ? 'bg-indigo-100 text-indigo-700'
        : column.highlight
          ? 'bg-blue-50 workspace-brand'
          : shade === 'sun'
            ? 'workspace-sun-ink hover:bg-accent'
            : shade === 'sat'
              ? 'workspace-sat-ink hover:bg-accent'
              : shade === 'weekday'
                ? 'text-slate-600 hover:bg-accent'
                : 'text-slate-500 hover:bg-accent'
      const headerShadeStyle = !selected && !column.highlight && shade
        ? { backgroundColor: `color-mix(in srgb, ${shadeColorForKind(shade, calendarStyle)} 28%, transparent)` }
        : undefined
      return <div key={column.key} className={`absolute top-0 ${showElapsed ? 'bottom-6' : 'bottom-0'}`} style={{ left: column.x, width: column.width }}>
        {groupStart && <span className="pointer-events-none absolute left-1 top-0.5 block truncate text-xs text-slate-400" style={{ width: Math.max(0, groupWidth - 4) }}>{column.sublabel}</span>}
        <button type="button" data-date-column aria-label={t(`${columnDesc}を選択`, `Select ${columnDesc}`)} aria-pressed={selected}
          title={columnDesc} disabled={disabled}
          style={headerShadeStyle}
          className={`absolute inset-x-0 bottom-0 top-6 flex items-center justify-center overflow-hidden border-r border-slate-200 text-xs font-medium focus-visible:outline-2 focus-visible:outline-indigo-500 ${dayToneClass}`}
          onPointerDown={event => { if (event.button !== 0) return; event.preventDefault(); select(column, event.shiftKey); dragging.current = true }}
          onPointerEnter={() => { if (dragging.current && anchor.current) setSelection(extend(anchor.current, column)) }}
          onClick={event => { if (event.detail === 0) select(column, event.shiftKey) }}
          onContextMenu={event => openMenu(event, column, false)}
          onKeyDown={event => {
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
            event.preventDefault()
            const next = columns[index + (event.key === 'ArrowRight' ? 1 : -1)]
            if (!next) return
            headerRef.current?.querySelectorAll<HTMLButtonElement>('[data-date-column]')[index + (event.key === 'ArrowRight' ? 1 : -1)]?.focus()
            if (event.shiftKey) { if (!anchor.current) anchor.current = column; setSelection(extend(anchor.current, next)) }
          }}>{isDay && calendarStyle.showWeekdays ? (
            <span className="pointer-events-none flex flex-col items-center justify-center leading-tight">
              <span data-date-label className="text-[11px] font-medium">{column.label}</span>
              <span className="text-[9px] opacity-85">{column.weekdayLabel}</span>
            </span>
          ) : (
            <span className="pointer-events-none absolute truncate" style={{ left: label.left, width: label.width }}
              data-month-label={/^\d+月$/.test(column.label) ? '' : undefined}
              data-month-complete={axis.offset(column.start) >= 0 && axis.offset(column.end) < axis.days}>
              {/^\d+月$/.test(column.label) ? <>
                <span data-month-full aria-hidden="true" className="invisible absolute left-0 top-0 w-max whitespace-nowrap">{column.label}</span>
                <span>{abbreviateMonths ? column.label.replace(/月$/, '') : column.label}</span>
              </> : column.label}
            </span>
          )}</button>
      </div>
    })}
    {boundaryLines.map(line => (
      <div
        key={`hdr-${line.key}`}
        aria-hidden="true"
        className={`pointer-events-none absolute top-0 ${showElapsed ? 'bottom-6' : 'bottom-0'} z-10 border-l ${
          line.level === 'week' ? 'workspace-grid-week' : 'workspace-grid-major'
        }`}
        style={{ left: line.x, borderLeftWidth: line.level === 'year' ? 2 : line.level === 'month' ? 1.5 : 1 }}
      />
    ))}
    {showElapsed && <div aria-label={t('経過日数ヘッダー', 'Elapsed time header')} className="absolute inset-x-0 bottom-0 h-6 border-t border-slate-200 bg-slate-50">
      {elapsedColumns.map(column => {
        const label = barLabelLayout(column.width, column.align, 0, column.x, { left: column.x, right: column.x + column.width, gaps: axis.gaps })
        return <div key={column.key} data-elapsed-column title={column.title}
          className={`absolute inset-y-0 flex items-center overflow-hidden border-r border-slate-200 text-[11px] tabular-nums ${column.isOrigin ? 'bg-indigo-50 font-semibold text-indigo-700' : 'text-slate-500'}`}
          style={{ left: column.x, width: column.width }}>
          {column.label && <span className={`pointer-events-none absolute truncate ${column.align === 'left' ? 'pl-1 text-left' : 'text-center'}`}
            style={{ left: label.left, width: label.width }}>{column.label}</span>}
        </div>
      })}
    </div>}
    {axis.folds.map(fold => {
      const days = differenceInCalendarDays(parseISO(fold.range.end), parseISO(fold.range.start)) + 1
      const includesToday = axis.isHidden(new Date()) && axis.offset(new Date()) >= fold.start && axis.offset(new Date()) < fold.end
      const foldDesc = describe(fold.range, locale)
      return <button type="button" key={fold.range.start} aria-label={t(`折りたたみ期間 ${foldDesc}`, `Collapsed range ${foldDesc}`)} disabled={disabled}
        title={t(
          `${foldDesc}（${days}日間）${includesToday ? '・今日を含む' : ''}— 右クリックで再表示`,
          `${foldDesc} (${days} ${days === 1 ? 'day' : 'days'}${includesToday ? ', includes today' : ''}) — Right-click to restore`,
        )}
        className="absolute inset-y-0 z-30 overflow-hidden border-x border-slate-300 bg-muted text-[10px] font-bold text-muted-foreground hover:bg-accent focus-visible:outline-2 focus-visible:outline-indigo-500"
        style={{ left: fold.x, width: fold.width }}
        onClick={event => openMenu(event, fold.range, true)} onContextMenu={event => openMenu(event, fold.range, true)}>{'//'}</button>
    })}
    {menu && <TimelineContextMenu x={menu.x} y={menu.y} caption={describe(menu.range, locale)} onClose={closeMenu} actions={[
      ...(menu.folded ? [{ label: t('この期間を再表示', 'Restore this range'), onClick: () => onRestore(menu.range), disabled }]
        : [{ label: t('期間を折りたたむ', 'Collapse range'), onClick: () => { onFold(menu.range); setSelection(null); anchor.current = null }, disabled }]),
      ...(foldedRanges.length ? [{ label: t('すべて再表示', 'Restore all'), onClick: onRestoreAll, disabled }] : []),
    ]} />}
  </div>
}


export function StaticGanttHeader({ timelineStart, totalDays, dayWidth, zoomLevel }: {
  timelineStart: Date; totalDays: number; dayWidth: number; zoomLevel: 'day' | 'week' | 'month'
}) {
  const locale = useLocale()
  const axis = useMemo(() => createTimelineAxis(timelineStart, totalDays, dayWidth, []), [timelineStart, totalDays, dayWidth])
  const columns = useMemo(() => timelineColumns(axis, zoomLevel, locale), [axis, zoomLevel, locale])
  return <GanttHeader axis={axis} columns={columns} foldedRanges={[]} zoomLevel={zoomLevel} disabled onFold={() => {}} onRestore={() => {}} onRestoreAll={() => {}} />
}
