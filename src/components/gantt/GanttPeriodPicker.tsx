'use client'

import { useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { useT } from '@/components/i18n/LocaleController'
import { addDays, format, parseISO } from '@/lib/utils/dateUtils'
import { addMonths, startOfMonth, startOfWeek } from 'date-fns'
import { useLocale } from '@/components/i18n/LocaleController'

export type GanttDateRange = { start: string; end: string }

export function GanttPeriodPicker({ range, disabled, onSelect }: {
  range?: GanttDateRange; disabled: boolean; onSelect: (range: GanttDateRange) => void
}) {
  const t = useT()
  const [open, setOpen] = useState(false)
  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger render={<Button variant="ghost" size="xs" disabled={disabled} aria-label={t('表示期間を選択', 'Choose visible date range')} title={t('任意の期間を表示', 'Show a custom date range')} />}><CalendarDays aria-hidden="true" className="size-3.5" /></DialogTrigger>
    <DialogContent className="max-h-[calc(var(--app-vh)*90)] overflow-y-auto sm:max-w-sm">
      <DialogTitle>{t('表示期間を選択', 'Choose visible date range')}</DialogTitle>
      <DialogDescription>{t('選択した期間をチャートの幅に合わせて表示します。タスクの日付は変更しません。', 'Fit the selected dates to the chart width. Task dates remain unchanged.')}</DialogDescription>
      {open && <DateRangeForm initial={range ?? { start: format(new Date(), 'yyyy-MM-dd'), end: format(addDays(new Date(), 30), 'yyyy-MM-dd') }}
        onCancel={() => setOpen(false)} onSelect={value => { onSelect(value); setOpen(false) }} />}
    </DialogContent>
  </Dialog>
}

function DateRangeForm({ initial, onCancel, onSelect }: { initial: GanttDateRange; onCancel: () => void; onSelect: (range: GanttDateRange) => void }) {
  const t = useT()
  const locale = useLocale()
  const [month, setMonth] = useState(() => startOfMonth(parseISO(initial.start)))
  const [selection, setSelection] = useState<GanttDateRange | null>(initial)
  const [choosingEnd, setChoosingEnd] = useState(false)
  const [hovered, setHovered] = useState<string | null>(null)
  const first = startOfWeek(month, { weekStartsOn: 0 })
  const dates = Array.from({ length: 42 }, (_, index) => addDays(first, index))
  const previewEnd = choosingEnd && selection ? hovered ?? selection.start : selection?.end
  const rangeStart = selection && previewEnd ? [selection.start, previewEnd].sort()[0] : null
  const rangeEnd = selection && previewEnd ? [selection.start, previewEnd].sort()[1] : null
  const weekdays = locale === 'ja' ? ['日', '月', '火', '水', '木', '金', '土'] : ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']
  const selectDate = (date: string) => {
    if (!choosingEnd || !selection) {
      setSelection({ start: date, end: date }); setChoosingEnd(true)
    } else {
      const [start, end] = [selection.start, date].sort()
      setSelection({ start, end }); setChoosingEnd(false)
    }
    setHovered(null)
  }
  return <div className="space-y-3">
    <div className="flex items-center justify-between">
      <Button variant="ghost" size="icon-sm" aria-label={t('前の月', 'Previous month')} disabled={month.getFullYear() <= 1 && month.getMonth() === 0} onClick={() => setMonth(addMonths(month, -1))}><ChevronLeft className="size-4" /></Button>
      <span className="text-sm font-semibold" aria-live="polite">{format(month, locale === 'ja' ? 'yyyy年M月' : 'MMMM yyyy')}</span>
      <Button variant="ghost" size="icon-sm" aria-label={t('次の月', 'Next month')} disabled={month.getFullYear() >= 9999 && month.getMonth() === 11} onClick={() => setMonth(addMonths(month, 1))}><ChevronRight className="size-4" /></Button>
    </div>
    <p className="text-xs text-muted-foreground" role="status">{choosingEnd ? t('終了日を選択してください。', 'Choose the end date.') : t('開始日、終了日の順に選択してください。', 'Choose the start date, then the end date.')}</p>
    <div role="group" aria-label={t('表示期間のカレンダー', 'Visible date range calendar')} className="grid grid-cols-7 gap-y-1" onMouseLeave={() => setHovered(null)}>
      {weekdays.map(day => <span key={day} className="py-1 text-center text-[11px] text-muted-foreground">{day}</span>)}
      {dates.map(date => {
        const value = format(date, 'yyyy-MM-dd')
        const endpoint = value === rangeStart || value === rangeEnd
        const within = rangeStart && rangeEnd && value >= rangeStart && value <= rangeEnd
        return <button key={value} type="button" disabled={date.getFullYear() < 1 || date.getFullYear() > 9999} aria-label={format(date, 'yyyy/MM/dd')}
          aria-pressed={!!within} onClick={() => selectDate(value)} onMouseEnter={() => { if (choosingEnd) setHovered(value) }}
          className={`flex h-9 items-center justify-center text-sm tabular-nums focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-30 ${endpoint ? 'rounded-md bg-primary font-semibold text-primary-foreground' : within ? 'bg-primary/10 text-foreground' : 'rounded-md hover:bg-muted'} ${date.getMonth() !== month.getMonth() && !endpoint ? 'text-muted-foreground' : ''}`}>
          {date.getDate()}
        </button>
      })}
    </div>
    <div className="rounded-md border bg-muted/30 px-3 py-2 text-sm tabular-nums" aria-live="polite">{selection ? `${selection.start} → ${choosingEnd ? t('終了日を選択', 'Choose end date') : selection.end}` : t('期間を選択', 'Choose dates')}</div>
    <DialogFooter><Button type="button" variant="outline" onClick={onCancel}>{t('キャンセル', 'Cancel')}</Button><Button disabled={!selection || choosingEnd} onClick={() => { if (selection) onSelect(selection) }}>{t('この期間を表示', 'Show this range')}</Button></DialogFooter>
  </div>
}
