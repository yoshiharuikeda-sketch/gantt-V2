'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { LockKeyhole, Minus, Plus } from 'lucide-react'
import { addDays, differenceInDays, isValid, parseISO } from 'date-fns'
import { StaticGanttHeader as GanttHeader } from '@/components/gantt/GanttHeader'
import { Button } from '@/components/ui/button'
import { orderHierarchy } from '@/lib/utils/taskHierarchy'
import { formatDateTime } from '@/lib/utils/dateUtils'
import type { Snapshot } from '@/types'

const colors: Record<string, string> = { not_started: '#94a3b8', in_progress: '#6366f1', completed: '#22c55e', blocked: '#ef4444' }
const statuses: Record<string, string> = { not_started: '未着手', in_progress: '進行中', completed: '完了', blocked: '保留' }

// Uses saved JSON only: no live task store, edit handlers, or write API.
export function SavedSchedule({ snapshot }: { snapshot: Snapshot }) {
  const [dayWidth, setDayWidth] = useState(14)
  const rows = useMemo(() => orderHierarchy(snapshot.task_snapshots.map(task => ({
    ...task, id: task.task_id, parent_task_id: task.parent_task_id ?? null,
  }))), [snapshot.task_snapshots])
  const dates = rows.flatMap(task => [task.start_date, task.end_date]).filter((value): value is string => !!value)
    .map(value => parseISO(value)).filter(isValid)
  const start = addDays(dates.length ? new Date(Math.min(...dates.map(date => date.getTime()))) : parseISO(snapshot.created_at), -7)
  const end = addDays(dates.length ? new Date(Math.max(...dates.map(date => date.getTime()))) : parseISO(snapshot.created_at), 14)
  const totalDays = differenceInDays(end, start) + 1
  const width = totalDays * dayWidth
  return <div className="flex h-full flex-col">
    <header className="shrink-0 border-b border-amber-200 bg-amber-50 px-6 py-4 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-amber-800">過去の工程表</p>
          <h1 className="text-lg font-semibold">{snapshot.name}</h1>
          <p className="text-xs text-slate-600">保存日時：{formatDateTime(snapshot.created_at)}</p>
        </div>
        <span className="inline-flex items-center gap-2 rounded-full border border-amber-300 bg-white px-3 py-1 text-sm text-amber-900"><LockKeyhole size={16} />編集ロック中（閲覧専用）</span>
      </div>
      {snapshot.description && <p className="text-sm text-slate-600">{snapshot.description}</p>}
      <div className="flex flex-wrap items-center gap-4 text-sm">
        <Link className="text-indigo-700 hover:underline" href={`/projects/${snapshot.project_id}/snapshots`}>保存一覧へ戻る</Link>
        <Link className="text-indigo-700 hover:underline" href={`/projects/${snapshot.project_id}`}>現在の工程表を開く</Link>
      </div>
    </header>
    <div className="flex shrink-0 items-center justify-between border-b px-6 py-2">
      <span className="text-xs text-slate-500">{rows.length}タスク</span>
      <div className="flex items-center gap-2">
        <Button size="sm" variant="outline" aria-label="縮小" disabled={dayWidth <= 2} onClick={() => setDayWidth(value => Math.max(2, value / 2))}><Minus size={14} /></Button>
        <Button size="sm" variant="outline" aria-label="拡大" disabled={dayWidth >= 56} onClick={() => setDayWidth(value => Math.min(56, value * 2))}><Plus size={14} /></Button>
      </div>
    </div>
    {rows.length === 0 ? <p className="p-8 text-slate-500">この工程表にはタスクがありません。</p> : <div className="flex-1 overflow-auto">
      <div style={{ width: 600 + width }}>
        <div className="sticky top-0 z-30 flex bg-slate-50">
          <div className="sticky left-0 z-40 flex shrink-0 items-center border-b bg-slate-50 text-xs font-semibold" style={{ width: 600, height: 56 }}>
            {['タスク名', '開始日', '終了日', '進捗率', '状態'].map((name, index) => <div key={name} className="shrink-0 px-2" style={{ width: [260, 100, 100, 60, 80][index] }}>{name}</div>)}
          </div>
          <GanttHeader timelineStart={start} totalDays={totalDays} dayWidth={dayWidth} zoomLevel={dayWidth >= 28 ? 'day' : dayWidth >= 7 ? 'week' : 'month'} />
        </div>
        {rows.map(task => {
          const validDates = task.start_date && task.end_date && isValid(parseISO(task.start_date)) && isValid(parseISO(task.end_date)) && task.end_date >= task.start_date
          const x = validDates ? differenceInDays(parseISO(task.start_date!), start) * dayWidth : 0
          const barWidth = validDates ? (differenceInDays(parseISO(task.end_date!), parseISO(task.start_date!)) + 1) * dayWidth : 0
          return <div key={task.id} className="flex border-b border-slate-100 text-xs" style={{ height: 40 }}>
            <div className="sticky left-0 z-20 flex shrink-0 items-center bg-white" style={{ width: 600 }}>
              <div className="shrink-0 truncate pr-2" title={task.task_name} style={{ width: 260, paddingLeft: 8 + task.depth * 16 }}>{task.task_name}</div>
              <div className="w-[100px] shrink-0 px-2">{task.start_date ?? '—'}</div>
              <div className="w-[100px] shrink-0 px-2">{task.end_date ?? '—'}</div>
              <div className="w-[60px] shrink-0 px-2">{task.progress}%</div>
              <div className="w-[80px] shrink-0 px-2">{statuses[task.status] ?? task.status}</div>
            </div>
            <div className="relative" style={{ width, backgroundImage: 'linear-gradient(to right, #e2e8f0 1px, transparent 1px)', backgroundSize: `${dayWidth * 7}px 100%` }}>
              {validDates && <div title={`${task.task_name}：${task.start_date} → ${task.end_date}`} className="absolute top-2 h-6 overflow-hidden rounded text-white px-1 leading-6" style={{ left: x, width: barWidth, backgroundColor: colors[task.status] ?? '#94a3b8' }}>{task.task_name}</div>}
            </div>
          </div>
        })}
      </div>
    </div>}
  </div>
}
