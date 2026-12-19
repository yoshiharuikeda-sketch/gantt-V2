'use client'

import { buildTaskPanelWbs } from '@/lib/utils/taskRowWbs'
import type { TaskWithDetails } from '@/types'
import { useMemo, useState } from 'react'
import type { PopupAnchor } from '@/lib/utils/popupPlacement'
import { BAR_PATTERNS, timelineBarSurface } from '@/lib/utils/barAppearance'
import { BarColorPalette } from './BarColorPalette'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { useT } from '@/components/i18n/LocaleController'
import { isPeriodShape, linkedShape, type OverviewItem, type Source } from '@/lib/utils/overviewTimeline'

export function newOverviewItem(date: string, task?: Source): OverviewItem {
  return {
    id: crypto.randomUUID(),
    label: '',
    memo: '',
    size: 12,
    shape: task ? (task.start_date === task.end_date ? 'diamond' : 'bar') : 'event',
    color: task ? '#2563eb' : '#b45309',
    ...(task ? { taskId: task.id } : { start: date, end: date }),
  }
}

export function OverviewEditor({
  item,
  onChange: preview,
  anchorRect,
  tasks,
  existing,
  onSave,
  onClose,
}: {
  item: OverviewItem
  onChange: (item: OverviewItem) => void
  anchorRect?: PopupAnchor
  tasks: TaskWithDetails[]
  existing: boolean
  onSave: (item: OverviewItem | null) => void
  onClose: () => void
}) {
  const t = useT()
  const numbers = useMemo(() => buildTaskPanelWbs(tasks), [tasks])
  const task = tasks.find((v) => v.id === item.taskId)
  const field = 'mt-1 block h-8 w-full min-w-0 rounded-md border bg-background px-2 text-xs'
  const [target, setTarget] = useState<'bar' | 'label'>('bar')
  const formats = [
    ['diamond', t('マイルストーン', 'Milestone')],
    ['event', t('イベント', 'Event')],
    ['bar', t('バー', 'Bar')],
    ['line', t('縦線', 'Line')],
  ] as const
  const availableFormats = formats.filter(([key]) => linkedShape(key, task) === key)
  const patterns = [
    [undefined, t('ベタ塗り', 'Solid')],
    ['light', t(BAR_PATTERNS.light, 'Light fill')],
    ['vertical', t('縦ストライプ', 'Vertical stripes')],
    ['striped', t(BAR_PATTERNS.striped, 'Hatched')],
  ] as const
  const shape = linkedShape(item.shape, task)
  const period = isPeriodShape(shape)
  const textOnly = shape === 'text'
  const editingText = textOnly || target === 'label'
  const labelColor = item.labelColor ?? item.color
  const activeColor = editingText ? labelColor : item.color
  const barTitle = period ? t('バーの色', 'Bar color') : t('マーカーの色', 'Marker color')
  const textTitle = t('文字色', 'Text color')
  function changeColor(color: string) {
    onChange(editingText ? { ...item, labelColor: color } : { ...item, color, labelColor })
  }
  const [pending, setPending] = useState(false)
  function save(next: OverviewItem) {
    const source = tasks.find((v) => v.id === next.taskId)
    const format = linkedShape(next.shape, source)
    const range = isPeriodShape(format)
    if (
      next.taskId
        ? !source?.start_date || !source.end_date
        : !next.label.trim() || !next.start || (range && (!next.end || next.end < next.start))
    )
      return false
    onSave({
      ...next,
      shape: format,
      label: next.label.trim(),
      end: next.taskId ? undefined : range ? next.end : next.start,
    })
    return true
  }
  function onChange(next: OverviewItem, defer = false) {
    preview(next)
    setPending(defer || !save(next))
  }
  function finish() {
    if (pending) save(item)
    onClose()
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) finish()
      }}
    >
      <DialogContent
        draggable
        anchorRect={anchorRect}
        overlayClassName="bg-transparent supports-backdrop-filter:backdrop-blur-none"
        className="flex max-h-[calc(calc(var(--app-vh)*100)-2rem)] w-[304px] flex-col gap-2 overflow-hidden"
      >
        <DialogTitle className="shrink-0 pr-6">
          {existing ? t('タイムライン表示設定', 'Timeline appearance') : t('イベントを追加', 'Add event')}
        </DialogTitle>
        <DialogDescription className="sr-only">
          {t('項目の表示と日付を設定します。', 'Set item appearance and dates.')}
        </DialogDescription>
        <form
          className="flex min-h-0 flex-col gap-2 text-xs"
          onSubmit={(e) => {
            e.preventDefault()
            if (!pending || save(item)) onClose()
          }}
        >
          <div className="min-h-0 space-y-3 overflow-y-auto overflow-x-hidden px-0.5 py-1 [&>label]:block">
            <section className="space-y-2 border-b pb-3">
              <div className="flex gap-1.5">
                {!textOnly && (
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    className="flex-1 aria-pressed:border-primary aria-pressed:bg-accent aria-pressed:ring-1 aria-pressed:ring-primary"
                    aria-pressed={!editingText}
                    onClick={() => setTarget('bar')}
                  >
                    <span className="size-3 rounded-sm border" style={{ backgroundColor: item.color }} />
                    {barTitle}
                  </Button>
                )}
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  className="flex-1 aria-pressed:border-primary aria-pressed:bg-accent aria-pressed:ring-1 aria-pressed:ring-primary"
                  aria-pressed={editingText}
                  onClick={() => setTarget('label')}
                >
                  <span className="size-3 rounded-sm border" style={{ backgroundColor: labelColor }} />
                  {textTitle}
                </Button>
              </div>
              <BarColorPalette
                label={
                  editingText ? t('文字色パレット', 'Text color palette') : t('バーの色パレット', 'Bar color palette')
                }
                color={activeColor}
                onChange={changeColor}
              />
              <div className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-1.5 font-mono">
                  <input
                    type="color"
                    aria-label={editingText ? textTitle : barTitle}
                    className="h-6 w-7 cursor-pointer"
                    value={activeColor}
                    onChange={(e) => changeColor(e.target.value)}
                  />
                  {activeColor.toUpperCase()}
                </label>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => changeColor(item.taskId ? '#2563eb' : '#b45309')}
                >
                  {t('標準色', 'Default')}
                </Button>
              </div>
            </section>
            <label>
              {t('連動元', 'Source')}
              <select
                className={field}
                value={item.taskId ?? ''}
                onChange={(e) => {
                  const source = tasks.find((v) => v.id === e.target.value)
                  const date = item.start ?? task?.start_date ?? new Date().toISOString().slice(0, 10)
                  onChange({
                    ...item,
                    shape: source ? (source.start_date === source.end_date ? 'diamond' : 'bar') : 'event',
                    label: '',
                    taskId: source?.id,
                    start: source ? undefined : date,
                    end: source ? undefined : date,
                  })
                }}
              >
                <option value="">{t('独立イベント', 'Independent event')}</option>
                {item.taskId && !task && <option value={item.taskId}>{t('参照先なし', 'Unavailable')}</option>}
                {tasks.map((v) => {
                  const number = numbers.get(v.id)
                  const indent = '　'.repeat(Math.max(0, v.depth))
                  return (
                    <option key={v.id} value={v.id} disabled={!v.start_date || !v.end_date}>
                      {`${indent}${number ? number + '　' : ''}${v.name || t('名称未設定', 'Untitled')}　${v.start_date ?? ''}`}
                    </option>
                  )
                })}
              </select>
            </label>
            <label>
              {t('表示名', 'Label')}
              <input
                className={field}
                maxLength={100}
                value={item.label}
                placeholder={task?.name}
                onChange={(e) => onChange({ ...item, label: e.target.value }, true)}
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(availableFormats.length > 1 || shape !== 'bar') && (
                <label>
                  {t('形式', 'Shape')}
                  <select
                    className={field}
                    value={shape}
                    onChange={(e) => {
                      const selected = availableFormats.find(([key]) => key === e.target.value)
                      if (selected) onChange({ ...item, shape: selected[0] })
                    }}
                  >
                    {(shape === 'bracket' || shape === 'band' || shape === 'text') && (
                      <option hidden value={shape}>
                        {t('既存の形式', 'Existing format')}
                      </option>
                    )}
                    {availableFormats.map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                {t('文字サイズ', 'Font size')}
                <select
                  className={field}
                  value={item.size}
                  onChange={(e) => onChange({ ...item, size: Number(e.target.value) })}
                >
                  {Array.from({ length: 11 }, (_, i) => (
                    <option key={i}>{i + 10}</option>
                  ))}
                </select>
              </label>
            </div>
            {shape === 'bar' && (
              <fieldset className="min-w-0 space-y-1.5">
                <legend>{t('バーの模様', 'Bar pattern')}</legend>
                <div className="grid grid-cols-2 gap-1.5">
                  {patterns.map(([pattern, label]) => (
                    <button
                      key={pattern ?? 'solid'}
                      type="button"
                      aria-pressed={item.barPattern === pattern}
                      className="flex h-8 items-center justify-center gap-2 rounded-md border px-1 hover:bg-muted aria-pressed:border-primary aria-pressed:bg-accent aria-pressed:ring-1 aria-pressed:ring-primary"
                      onClick={() => onChange({ ...item, barPattern: pattern })}
                    >
                      <span aria-hidden="true" className="w-10" style={timelineBarSurface(item.color, pattern)} />
                      {label}
                    </button>
                  ))}
                </div>
              </fieldset>
            )}
            {item.taskId ? (
              <p>
                {task?.start_date} ～ {task?.end_date}
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-2">
                <label>
                  {t('日付', 'Date')}
                  <input
                    type="date"
                    className={field}
                    value={item.start ?? ''}
                    onChange={(e) =>
                      onChange({
                        ...item,
                        start: e.target.value,
                        end: !item.end || item.end < e.target.value ? e.target.value : item.end,
                      })
                    }
                  />
                </label>
                {period && (
                  <label>
                    {t('終了日', 'End date')}
                    <input
                      type="date"
                      className={field}
                      min={item.start}
                      value={item.end ?? ''}
                      onChange={(e) => onChange({ ...item, end: e.target.value })}
                    />
                  </label>
                )}
              </div>
            )}
            <label>
              {t('メモ', 'Notes')}
              <textarea
                className={field + ' h-14 py-1'}
                maxLength={500}
                value={item.memo}
                onChange={(e) => onChange({ ...item, memo: e.target.value }, true)}
              />
            </label>
          </div>
          {(existing || item.placement) && (
            <div className="flex shrink-0 flex-wrap items-center gap-1 border-t pt-2">
              {existing && (
                <Button type="button" size="xs" variant="outline" onClick={() => onSave(null)}>
                  {t('表示から削除', 'Remove')}
                </Button>
              )}
              {item.placement && (
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => onChange({ ...item, placement: undefined })}
                >
                  {t('自動配置に戻す', 'Auto place')}
                </Button>
              )}
            </div>
          )}
        </form>
      </DialogContent>
    </Dialog>
  )
}
