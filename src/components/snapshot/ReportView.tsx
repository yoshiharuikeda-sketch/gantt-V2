'use client'

import { useMemo, useState } from 'react'
import { addDays, differenceInCalendarDays, format, isValid, parseISO } from 'date-fns'
import { LockKeyhole } from 'lucide-react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { StaticGanttHeader as GanttHeader } from '@/components/gantt/GanttHeader'
import { useLocale, useT } from '@/components/i18n/LocaleController'
import { formatLocalizedDateTime } from '@/lib/i18n/locale'
import { statusLabel } from '@/lib/i18n/messages'
import { CreateSnapshotDialog } from './CreateSnapshotDialog'
import { compareReportTasks, type ReportTask } from '@/lib/utils/reportComparison'
import type { Snapshot, Task } from '@/types'

const toReport = (snapshot: Snapshot): ReportTask[] => snapshot.task_snapshots.map(task => ({
  ...task, id: task.task_id, name: task.task_name, parent_task_id: task.parent_task_id ?? null,
}))

export function ReportView({ projectId, tasks, snapshots, initialBaselineId }: {
  projectId: string; tasks: Task[]; snapshots: Snapshot[]; initialBaselineId?: string
}) {
  const locale = useLocale()
  const t = useT()
  const dateText = (value: string | null) => value ? value.replaceAll('-', '/') : t('未設定', 'Not set')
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
  const optionTitle = (item: Snapshot) => locale === 'en'
    ? `${item.name} (${formatLocalizedDateTime(item.created_at, 'en')})`
    : `${item.name}（${format(parseISO(item.created_at), 'yyyy/MM/dd HH:mm')}）`

  function scheduleBar(task: ReportTask | null, outline: boolean) {
    if (!task?.start_date || !task.end_date) return null
    const a = parseISO(task.start_date), b = parseISO(task.end_date)
    if (!isValid(a) || !isValid(b) || b < a) return null
    const milestone = task.start_date === task.end_date
    return <div title={locale === 'en' ? `${outline ? 'Baseline' : 'Compare To'}: ${task.name} ${task.start_date} → ${task.end_date}` : `${outline ? '比較元' : '比較先'}：${task.name} ${task.start_date} → ${task.end_date}`}
      className={`absolute rounded-sm ${outline ? 'border border-slate-400 bg-slate-100' : 'bg-indigo-400'}`}
      style={{ left: differenceInCalendarDays(a, start) * dayWidth, width: Math.max(dayWidth, (differenceInCalendarDays(b, a) + 1) * dayWidth), top: outline ? 10 : 30, height: 12 }}>
      {!outline && <div className="h-full rounded-sm bg-indigo-700" style={{ width: `${Math.min(100, Math.max(0, task.progress))}%` }} />}
      {milestone && <span className="absolute -top-1 text-amber-600">◆</span>}
    </div>
  }

  return <section className="flex h-full flex-col bg-slate-50/50" aria-label={t('進捗報告', 'Progress report')}>
    <div className="shrink-0 border-b bg-white px-4 py-3 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="inline-flex items-center gap-1.5 text-xs text-slate-500"><LockKeyhole size={14} />{t('報告モード・閲覧専用', 'Report Mode · Read-only')}</span>
        <div className="flex items-center gap-3"><Link className="text-xs text-indigo-700" href={`/projects/${projectId}/snapshots`}>{t('履歴', 'History')}</Link><CreateSnapshotDialog projectId={projectId} onCreated={() => {}} /></div>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label>{t('比較元', 'Baseline')} <select className="ml-1 max-w-80 rounded-md border p-2" aria-label={t('比較元', 'Baseline')} value={fromId} onChange={e => setFromId(e.target.value)}>
          <option value="previous">{t('前回の報告', 'Previous Report')}</option><option value="first">{t('最初の保存時点', 'First Saved Snapshot')}</option>
          {saved.map(item => <option key={item.id} value={item.id}>{optionTitle(item)}</option>)}
        </select></label><span aria-hidden="true">→</span>
        <label>{t('比較先', 'Compare To')} <select className="ml-1 max-w-80 rounded-md border p-2" aria-label={t('比較先', 'Compare to')} value={toId} onChange={e => setToId(e.target.value)}>
          <option value="current">{t('現在の工程表', 'Current Schedule')}</option>{saved.map(item => <option key={item.id} value={item.id}>{optionTitle(item)}</option>)}
        </select></label>
      </div>
      {valid && <p className="text-xs text-slate-500">{optionTitle(baseline!)} → {target ? optionTitle(target) : t('現在（最新の更新内容）', 'Current (Latest updates)')}</p>}
    </div>
    {!valid ? <div className="p-8 text-sm text-slate-600" role="status">{invalidOrder
      ? t('比較元には、比較先より前に保存した報告を選択してください。', 'Select a baseline saved earlier than the comparison target.')
      : saved.length
        ? t('比較できる過去の報告がありません。比較する時点を選び直してください。', 'No earlier report is available for comparison. Please select another point in time.')
        : t('まだ版が保存されていません。「版を保存」で最初の記録を作成してください。', 'No versions have been saved yet. Click "Save Version" to create your first record.')}</div> : <>
      <div className="shrink-0 px-4 py-3 space-y-3">
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          {[
            ['progressed', t('進捗が増えたタスク', 'Progressed Tasks'), comparison.summary.progressed],
            ['completed', t('新たに完了', 'Newly Completed'), comparison.summary.completed],
            ['delayed', t('終了予定が後ろへ移動', 'Delayed End Date'), comparison.summary.delayed],
            ['addedRemoved', t('追加 / 削除', 'Added / Removed'), `${comparison.summary.added} / ${comparison.summary.removed}`],
          ].map(([key, name, value]) => <div key={String(key)} className="rounded-lg border bg-white px-3 py-2"><p className="text-xs text-slate-500">{name}</p><p className="mt-1 text-xl font-semibold tabular-nums">{value}{locale === 'ja' && <span className="ml-1 text-xs font-normal text-slate-400">件</span>}</p></div>)}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <label className="flex items-center gap-2"><input type="checkbox" checked={changesOnly} onChange={e => setChangesOnly(e.target.checked)} />{t('変化のあったタスクだけ', 'Changed tasks only')}</label>
          <span>{t('進捗・完了・日程の件数は両時点で子を持たないタスクが対象', 'Progress, completion, and delay counts apply to leaf tasks present at both points')}</span>
          <div className="flex items-center gap-2"><span>{t('上：比較元　下：比較先（濃色＝進捗）', 'Top: Baseline  Bottom: Compare To (darker = progress)')}</span><Button size="xs" variant="outline" disabled={dayWidth <= 2} onClick={() => setDayWidth(value => Math.max(2, value / 2))} aria-label={t('報告チャートを縮小', 'Zoom out report chart')}>−</Button><Button size="xs" variant="outline" disabled={dayWidth >= 28} onClick={() => setDayWidth(value => Math.min(28, value * 2))} aria-label={t('報告チャートを拡大', 'Zoom in report chart')}>＋</Button></div>
        </div>
      </div>
      {comparison.rows.length > 0 && !comparison.rows.some(row => row.before && row.after) && <p className="shrink-0 px-4 pb-3 text-xs text-amber-800">{t('両時点に共通するタスクがありません。進捗の増減は算出せず、追加・削除として表示しています。', 'No tasks are shared between both points. Progress deltas are not calculated and items are shown as added or removed.')}</p>}
      <div className="min-h-0 flex-1 overflow-auto border-t bg-white">
        <table className="border-collapse text-xs" style={{ width: 800 + timelineWidth }}>
          <thead className="sticky top-0 z-20 bg-slate-50"><tr>
            <th className="sticky left-0 z-30 bg-slate-50 px-3 text-left" style={{ minWidth: 240 }}>{t('タスク', 'Task')}</th>
            <th style={{ minWidth: 65 }}>{t('比較元', 'Baseline')}</th><th style={{ minWidth: 65 }}>{t('比較先', 'Target')}</th><th style={{ minWidth: 80 }}>{t('増減', 'Delta')}</th>
            <th style={{ minWidth: 140 }}>{t('変更内容', 'Changes')}</th><th style={{ minWidth: 210 }}>{t('終了予定日', 'Planned End')}</th>
            <th className="p-0 font-normal"><GanttHeader timelineStart={start} totalDays={days} dayWidth={dayWidth} zoomLevel={dayWidth >= 28 ? 'day' : dayWidth >= 7 ? 'week' : 'month'} /></th>
          </tr></thead>
          <tbody>{shown.map(row => <tr key={row.task.id} className="border-t border-slate-100" style={{ height: 56 }}>
            <td className="sticky left-0 z-10 bg-white pr-2" style={{ paddingLeft: 12 + row.task.depth * 14 }}><span className={!row.after ? 'text-slate-400 line-through' : ''}>{row.task.name}</span></td>
            <td className="text-center tabular-nums text-slate-500">{row.before ? `${row.before.progress}%` : '—'}</td><td className="text-center tabular-nums">{row.after ? `${row.after.progress}%` : '—'}</td>
            <td className={`text-center tabular-nums font-semibold ${row.delta !== null && row.delta > 0 ? 'text-emerald-700' : row.delta !== null && row.delta < 0 ? 'text-amber-700' : 'text-slate-400'}`}>{row.delta === null ? '—' : `${row.delta > 0 ? '+' : ''}${row.delta}pt`}</td>
            <td className="px-2 text-slate-600">{!row.before ? t('追加', 'Added') : !row.after ? t('削除', 'Removed') : <>{row.newlyCompleted && <span className="text-emerald-700">{t('完了 ', 'Completed ')}</span>}{row.scheduleChanged && t('日程変更 ', 'Schedule changed ')}{row.before.name !== row.after.name && t('名称変更 ', 'Renamed ')}{row.before.parent_task_id !== row.after.parent_task_id && t('階層変更 ', 'Moved ')}{row.before.status !== row.after.status && `${statusLabel(row.before.status, locale)} → ${statusLabel(row.after.status, locale)}`}</>}</td>
            <td className="px-2 text-slate-500">{dateText(row.before?.end_date ?? null)} → {dateText(row.after?.end_date ?? null)}{row.endShift !== null && row.endShift !== 0 && <span className={`block ${row.endShift > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>{locale === 'en' ? `${Math.abs(row.endShift)}d ${row.endShift > 0 ? 'later' : 'earlier'}` : `${Math.abs(row.endShift)}日${row.endShift > 0 ? '後ろへ' : '前倒し'}`}</span>}</td>
            <td className="p-0"><div className="relative h-14" style={{ width: timelineWidth, backgroundImage: 'linear-gradient(to right, #f1f5f9 1px, transparent 1px)', backgroundSize: `${dayWidth * 7}px 100%` }}>{scheduleBar(row.before, true)}{scheduleBar(row.after, false)}</div></td>
          </tr>)}</tbody>
        </table>
        {shown.length === 0 && <p className="p-8 text-center text-sm text-slate-500">{changesOnly ? t('この期間に変更されたタスクはありません。', 'No tasks changed during this period.') : t('タスクがありません。', 'No tasks.')}</p>}
      </div>
    </>}
  </section>
}
