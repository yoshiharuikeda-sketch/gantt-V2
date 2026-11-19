'use client'

import { useMemo, useState } from 'react'
import { addDays, differenceInCalendarDays, format, isValid, parseISO } from 'date-fns'
import { LockKeyhole } from 'lucide-react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { StaticGanttHeader as GanttHeader } from '@/components/gantt/GanttHeader'
import { CreateSnapshotDialog } from './CreateSnapshotDialog'
import { compareReportTasks, type ReportTask } from '@/lib/utils/reportComparison'
import type { Snapshot, Task } from '@/types'

const statuses: Record<string, string> = { not_started: '未着手', in_progress: '進行中', completed: '完了', blocked: '保留' }
const toReport = (snapshot: Snapshot): ReportTask[] => snapshot.task_snapshots.map(task => ({
  ...task, id: task.task_id, name: task.task_name, parent_task_id: task.parent_task_id ?? null,
}))
const dateText = (value: string | null) => value ? value.replaceAll('-', '/') : '未設定'

export function ReportView({ projectId, tasks, snapshots, initialBaselineId }: {
  projectId: string; tasks: Task[]; snapshots: Snapshot[]; initialBaselineId?: string
}) {
  const saved = useMemo(() => snapshots.filter(snapshot => snapshot.project_id === projectId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at)), [snapshots, projectId])
  const [fromId, setFromId] = useState(initialBaselineId ?? 'previous')
  const [toId, setToId] = useState('current')
  const [changesOnly, setChangesOnly] = useState(false)
  const [dayWidth, setDayWidth] = useState(7)
  const target = saved.find(item => item.id === toId)
  const candidates = target ? saved.filter(item => item.created_at < target.created_at) : saved
  const baseline = fromId === 'previous' ? candidates[0] : fromId === 'first' ? candidates.at(-1) : saved.find(item => item.id === fromId)
  const before = useMemo(() => baseline ? toReport(baseline) : [], [baseline])
  const after = useMemo(() => target ? toReport(target) : tasks.filter(task => task.project_id === projectId), [target, tasks, projectId])
  const comparison = useMemo(() => compareReportTasks(before, after), [before, after])
  const invalidOrder = !!baseline && !!target && baseline.created_at >= target.created_at
  const valid = !!baseline && !invalidOrder && (toId === 'current' || !!target)
  const shown = changesOnly ? comparison.rows.filter(row => row.changed) : comparison.rows
  const dates = [...before, ...after].flatMap(task => [task.start_date, task.end_date])
    .filter((value): value is string => !!value).map(value => parseISO(value)).filter(isValid)
  const start = addDays(dates.length ? new Date(Math.min(...dates.map(date => date.getTime()))) : new Date(), -7)
  const end = addDays(dates.length ? new Date(Math.max(...dates.map(date => date.getTime()))) : new Date(), 7)
  const days = differenceInCalendarDays(end, start) + 1
  const timelineWidth = days * dayWidth
  const optionTitle = (item: Snapshot) => `${item.name}（${format(parseISO(item.created_at), 'yyyy/MM/dd HH:mm')}）`

  function scheduleBar(task: ReportTask | null, outline: boolean) {
    if (!task?.start_date || !task.end_date) return null
    const a = parseISO(task.start_date), b = parseISO(task.end_date)
    if (!isValid(a) || !isValid(b) || b < a) return null
    const milestone = task.start_date === task.end_date
    return <div title={`${outline ? '比較元' : '比較先'}：${task.name} ${task.start_date} → ${task.end_date}`}
      className={`absolute rounded-sm ${outline ? 'border border-slate-400 bg-slate-100' : 'bg-indigo-400'}`}
      style={{ left: differenceInCalendarDays(a, start) * dayWidth, width: Math.max(dayWidth, (differenceInCalendarDays(b, a) + 1) * dayWidth), top: outline ? 10 : 30, height: 12 }}>
      {!outline && <div className="h-full rounded-sm bg-indigo-700" style={{ width: `${Math.min(100, Math.max(0, task.progress))}%` }} />}
      {milestone && <span className="absolute -top-1 text-amber-600">◆</span>}
    </div>
  }

  return <section className="flex h-full flex-col bg-slate-50/50" aria-label="進捗報告">
    <div className="shrink-0 border-b bg-white px-4 py-3 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="inline-flex items-center gap-1.5 text-xs text-slate-500"><LockKeyhole size={14} />報告モード・閲覧専用</span>
        <div className="flex items-center gap-3"><Link className="text-xs text-indigo-700" href={`/projects/${projectId}/snapshots`}>報告履歴</Link><CreateSnapshotDialog projectId={projectId} onCreated={() => {}} /></div>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label>比較元 <select className="ml-1 max-w-80 rounded-md border p-2" aria-label="比較元" value={fromId} onChange={e => setFromId(e.target.value)}>
          <option value="previous">前回の報告</option><option value="first">最初の保存時点</option>
          {saved.map(item => <option key={item.id} value={item.id}>{optionTitle(item)}</option>)}
        </select></label><span aria-hidden="true">→</span>
        <label>比較先 <select className="ml-1 max-w-80 rounded-md border p-2" aria-label="比較先" value={toId} onChange={e => setToId(e.target.value)}>
          <option value="current">現在の工程表</option>{saved.map(item => <option key={item.id} value={item.id}>{optionTitle(item)}</option>)}
        </select></label>
      </div>
      {valid && <p className="text-xs text-slate-500">{optionTitle(baseline!)} → {target ? optionTitle(target) : '現在（最新の更新内容）'}</p>}
    </div>
    {!valid ? <div className="p-8 text-sm text-slate-600" role="status">{invalidOrder ? '比較元には、比較先より前に保存した報告を選択してください。' : saved.length ? '比較できる過去の報告がありません。比較する時点を選び直してください。' : 'まだ報告が保存されていません。「報告時点を保存」で最初の記録を作成してください。'}</div> : <>
      <div className="shrink-0 px-4 py-3 space-y-3">
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          {[['進捗が増えたタスク', comparison.summary.progressed], ['新たに完了', comparison.summary.completed], ['終了予定が後ろへ移動', comparison.summary.delayed], ['追加 / 削除', `${comparison.summary.added} / ${comparison.summary.removed}`]].map(([name, value]) => <div key={name} className="rounded-lg border bg-white px-3 py-2"><p className="text-xs text-slate-500">{name}</p><p className="mt-1 text-xl font-semibold tabular-nums">{value}<span className="ml-1 text-xs font-normal text-slate-400">件</span></p></div>)}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <label className="flex items-center gap-2"><input type="checkbox" checked={changesOnly} onChange={e => setChangesOnly(e.target.checked)} />変化のあったタスクだけ</label>
          <span>進捗・完了・日程の件数は両時点で子を持たないタスクが対象</span>
          <div className="flex items-center gap-2"><span>上：比較元　下：比較先（濃色＝進捗）</span><Button size="xs" variant="outline" disabled={dayWidth <= 2} onClick={() => setDayWidth(value => Math.max(2, value / 2))} aria-label="報告チャートを縮小">−</Button><Button size="xs" variant="outline" disabled={dayWidth >= 28} onClick={() => setDayWidth(value => Math.min(28, value * 2))} aria-label="報告チャートを拡大">＋</Button></div>
        </div>
      </div>
      {comparison.rows.length > 0 && !comparison.rows.some(row => row.before && row.after) && <p className="shrink-0 px-4 pb-3 text-xs text-amber-800">両時点に共通するタスクがありません。進捗の増減は算出せず、追加・削除として表示しています。</p>}
      <div className="min-h-0 flex-1 overflow-auto border-t bg-white">
        <table className="border-collapse text-xs" style={{ width: 800 + timelineWidth }}>
          <thead className="sticky top-0 z-20 bg-slate-50"><tr>
            <th className="sticky left-0 z-30 bg-slate-50 px-3 text-left" style={{ minWidth: 240 }}>タスク</th>
            <th style={{ minWidth: 65 }}>比較元</th><th style={{ minWidth: 65 }}>比較先</th><th style={{ minWidth: 80 }}>増減</th>
            <th style={{ minWidth: 140 }}>変更内容</th><th style={{ minWidth: 210 }}>終了予定日</th>
            <th className="p-0 font-normal"><GanttHeader timelineStart={start} totalDays={days} dayWidth={dayWidth} zoomLevel={dayWidth >= 28 ? 'day' : dayWidth >= 7 ? 'week' : 'month'} /></th>
          </tr></thead>
          <tbody>{shown.map(row => <tr key={row.task.id} className="border-t border-slate-100" style={{ height: 56 }}>
            <td className="sticky left-0 z-10 bg-white pr-2" style={{ paddingLeft: 12 + row.task.depth * 14 }}><span className={!row.after ? 'text-slate-400 line-through' : ''}>{row.task.name}</span></td>
            <td className="text-center tabular-nums text-slate-500">{row.before ? `${row.before.progress}%` : '—'}</td><td className="text-center tabular-nums">{row.after ? `${row.after.progress}%` : '—'}</td>
            <td className={`text-center tabular-nums font-semibold ${row.delta !== null && row.delta > 0 ? 'text-emerald-700' : row.delta !== null && row.delta < 0 ? 'text-amber-700' : 'text-slate-400'}`}>{row.delta === null ? '—' : `${row.delta > 0 ? '+' : ''}${row.delta}pt`}</td>
            <td className="px-2 text-slate-600">{!row.before ? '追加' : !row.after ? '削除' : <>{row.newlyCompleted && <span className="text-emerald-700">完了 </span>}{row.scheduleChanged && '日程変更 '}{row.before.name !== row.after.name && '名称変更 '}{row.before.parent_task_id !== row.after.parent_task_id && '階層変更 '}{row.before.status !== row.after.status && `${statuses[row.before.status] ?? row.before.status} → ${statuses[row.after.status] ?? row.after.status}`}</>}</td>
            <td className="px-2 text-slate-500">{dateText(row.before?.end_date ?? null)} → {dateText(row.after?.end_date ?? null)}{row.endShift !== null && row.endShift !== 0 && <span className={`block ${row.endShift > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>{Math.abs(row.endShift)}日{row.endShift > 0 ? '後ろへ' : '前倒し'}</span>}</td>
            <td className="p-0"><div className="relative h-14" style={{ width: timelineWidth, backgroundImage: 'linear-gradient(to right, #f1f5f9 1px, transparent 1px)', backgroundSize: `${dayWidth * 7}px 100%` }}>{scheduleBar(row.before, true)}{scheduleBar(row.after, false)}</div></td>
          </tr>)}</tbody>
        </table>
        {shown.length === 0 && <p className="p-8 text-center text-sm text-slate-500">{changesOnly ? 'この期間に変更されたタスクはありません。' : 'タスクがありません。'}</p>}
      </div>
    </>}
  </section>
}
