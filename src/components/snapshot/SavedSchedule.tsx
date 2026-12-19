'use client'

import { aggregateTaskDates } from '@/lib/utils/taskDates'
import { OverviewCanvas } from '@/components/gantt/OverviewCanvas'
import { readOverviews, resolveOverview } from '@/lib/utils/overviewTimeline'
import { createTimelineAxis } from '@/lib/utils/timelineAxis'
import { formatDelayDays } from '@/lib/utils/delayDays'
import { useMemo, useState } from 'react'
import Link from 'next/link'
import { LockKeyhole, Minus, Plus } from 'lucide-react'
import { addDays, differenceInDays, isValid, parseISO } from 'date-fns'
import { StaticGanttHeader as GanttHeader } from '@/components/gantt/GanttHeader'
import { useLocale, useT } from '@/components/i18n/LocaleController'
import { Button } from '@/components/ui/button'
import { formatLocalizedDateTime } from '@/lib/i18n/locale'
import { statusLabel } from '@/lib/i18n/messages'
import { DEFAULT_BAR_COLORS } from '@/lib/utils/barAppearance'
import { orderHierarchy } from '@/lib/utils/taskHierarchy'
import { formatDateTime } from '@/lib/utils/dateUtils'
import type { Snapshot } from '@/types'

// Uses saved JSON only: no live task store, edit handlers, or write API.
export function SavedSchedule({ snapshot }: { snapshot: Snapshot }) {
  const locale = useLocale()
  const t = useT()
  const [dayWidth, setDayWidth] = useState(14)
  const rows = useMemo(() => orderHierarchy(snapshot.task_snapshots.map(task => ({
    ...task, id: task.task_id, parent_task_id: task.parent_task_id ?? null,
  }))), [snapshot.task_snapshots])
  const overview = readOverviews(snapshot.timelines)[0]
  const timelineName = overview?.name || t('タイムライン', 'Timeline')
  const items = resolveOverview(overview?.items ?? [], aggregateTaskDates(rows.map(row => ({ ...row, name: row.task_name }))))
  const dates = [...rows.flatMap(task => [task.start_date, task.end_date]), ...items.flatMap(item => [item.start, item.end])].filter((value): value is string => !!value)
    .map(value => parseISO(value)).filter(isValid)
  const start = addDays(dates.length ? new Date(Math.min(...dates.map(date => date.getTime()))) : parseISO(snapshot.created_at), -7)
  const end = addDays(dates.length ? new Date(Math.max(...dates.map(date => date.getTime()))) : parseISO(snapshot.created_at), 14)
  const totalDays = differenceInDays(end, start) + 1
  const width = totalDays * dayWidth
  const timeGrid = { backgroundImage: 'linear-gradient(to right, #e2e8f0 1px, transparent 1px)', backgroundSize: `${dayWidth * 7}px 100%` }
  return <div className="flex h-full flex-col">
    <header className="shrink-0 border-b border-amber-200 bg-amber-50 px-6 py-4 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-amber-800">{t('過去の工程表', 'Saved Schedule')}</p>
          <h1 className="text-lg font-semibold">{snapshot.name}</h1>
          <p className="text-xs text-slate-600">{t('保存日時：', 'Saved at: ')}{locale === 'en' ? formatLocalizedDateTime(snapshot.created_at, 'en') : formatDateTime(snapshot.created_at)}</p>
        </div>
        <span className="inline-flex items-center gap-2 rounded-full border border-amber-300 bg-white px-3 py-1 text-sm text-amber-900"><LockKeyhole size={16} />{t('編集ロック中（閲覧専用）', 'Locked (Read-only)')}</span>
      </div>
      {snapshot.description && <p className="text-sm text-slate-600">{snapshot.description}</p>}
      <div className="flex flex-wrap items-center gap-4 text-sm">
        <Link className="text-indigo-700 hover:underline" href={`/projects/${snapshot.project_id}/snapshots`}>{t('保存一覧へ戻る', 'Back to Report History')}</Link>
        <Link className="text-indigo-700 hover:underline" href={`/projects/${snapshot.project_id}`}>{t('現在の工程表を開く', 'Open Current Schedule')}</Link>
      </div>
    </header>
    <div className="flex shrink-0 items-center justify-between border-b px-6 py-2">
      <span className="text-xs text-slate-500">{locale === 'en' ? `${rows.length} task${rows.length === 1 ? '' : 's'}` : `${rows.length}タスク`}</span>
      <div className="flex items-center gap-2">
        <Button size="sm" variant="outline" aria-label={t('縮小', 'Zoom out')} disabled={dayWidth <= 2} onClick={() => setDayWidth(value => Math.max(2, value / 2))}><Minus size={14} /></Button>
        <Button size="sm" variant="outline" aria-label={t('拡大', 'Zoom in')} disabled={dayWidth >= 56} onClick={() => setDayWidth(value => Math.min(56, value * 2))}><Plus size={14} /></Button>
      </div>
    </div>
    {rows.length === 0 && items.length === 0 ? <p className="p-8 text-slate-500">{t('この工程表にはタスクがありません。', 'There are no tasks in this schedule.')}</p> : <div className="flex-1 overflow-auto">
      <div style={{ width: 670 + width }}>
        <div className="sticky top-0 z-30 flex bg-slate-50">
          <div className="sticky left-0 z-40 flex shrink-0 items-center border-b bg-slate-50 text-xs font-semibold" style={{ width: 670, height: 56 }}>
            {[
              ['name', t('タスク名', 'Task Name'), 260],
              ['start', t('開始日', 'Start Date'), 100],
              ['end', t('終了日', 'End Date'), 100],
              ['delay_days', t('遅延日数', 'Delay days'), 70],
              ['progress', t('進捗率', 'Progress'), 60],
              ['status', t('状態', 'Status'), 80],
            ].map(([key, name, colWidth]) => <div key={String(key)} className="shrink-0 px-2" style={{ width: Number(colWidth) }}>{name}</div>)}
          </div>
          <GanttHeader timelineStart={start} totalDays={totalDays} dayWidth={dayWidth} zoomLevel={dayWidth >= 28 ? 'day' : dayWidth >= 7 ? 'week' : 'month'} />
        </div>
        {items.length > 0 && <div className="flex border-b">
          <div className="sticky left-0 z-20 flex w-[670px] shrink-0 items-center border-r bg-slate-50 px-2">
            <span className="truncate text-base font-semibold tracking-wide" title={timelineName}>{timelineName}</span>
          </div>
          <div className="relative flex-1 overflow-hidden" style={timeGrid}><OverviewCanvas axis={createTimelineAxis(start, totalDays, dayWidth, [])} items={items}/></div>
        </div>}
        {rows.map(task => {
          const validDates = task.start_date && task.end_date && isValid(parseISO(task.start_date)) && isValid(parseISO(task.end_date)) && task.end_date >= task.start_date
          const x = validDates ? differenceInDays(parseISO(task.start_date!), start) * dayWidth : 0
          const barWidth = validDates ? (differenceInDays(parseISO(task.end_date!), parseISO(task.start_date!)) + 1) * dayWidth : 0
          return <div key={task.id} className="flex border-b border-slate-100 text-xs" style={{ height: 40 }}>
            <div className="sticky left-0 z-20 flex shrink-0 items-center bg-white" style={{ width: 670 }}>
              <div className="shrink-0 truncate pr-2" title={task.task_name} style={{ width: 260, paddingLeft: 8 + task.depth * 16 }}>{task.task_name}</div>
              <div className="w-[100px] shrink-0 px-2">{task.start_date ?? '—'}</div>
              <div className="w-[100px] shrink-0 px-2">{task.end_date ?? '—'}</div>
              <div className="w-[70px] shrink-0 px-2">{formatDelayDays(task.delay_days)}</div>
              <div className="w-[60px] shrink-0 px-2">{task.progress}%</div>
              <div className="w-[80px] shrink-0 px-2">{statusLabel(task.status, locale)}</div>
            </div>
            <div className="relative" style={{ width, ...timeGrid }}>
              {validDates && <div title={locale === 'en' ? `${task.task_name}: ${task.start_date} → ${task.end_date}` : `${task.task_name}：${task.start_date} → ${task.end_date}`} className="absolute top-2 h-6 overflow-hidden rounded text-white px-1 leading-6" style={{ left: x, width: barWidth, backgroundColor: DEFAULT_BAR_COLORS.task }}>{task.task_name}</div>}
            </div>
          </div>
        })}
      </div>
    </div>}
  </div>
}
