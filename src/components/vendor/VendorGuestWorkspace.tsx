'use client'

import { TaskVisibilityMenu } from '@/components/project/TaskVisibilityMenu'
import { filterCompletedTasks, retainTaskAncestors } from '@/lib/utils/taskVisibility'
import { filterSideTasks } from '@/lib/utils/sideTasks'
import { ProgressReviewValue } from '@/components/task/ProgressReviewValue'
import { normalizeProgressReport } from '@/lib/utils/progressReporting'
import { VendorGuestReview } from './VendorGuestReview'
import { VendorUpdateBanner } from './VendorUpdateBanner'
import { RequestInProgressIcon } from './VendorRequestIcon'
import { ReadOnlyTaskLock } from './VendorTaskLock'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { LocaleSelector, useLocale, useT } from '@/components/i18n/LocaleController'
import { formatLocalizedDateTime } from '@/lib/i18n/locale'
import { latestCompletedUpdate } from '@/lib/utils/vendorUpdateRequest'
import { formatDelayDays, parseDelayDays } from '@/lib/utils/delayDays'
import { statusLabel } from '@/lib/i18n/messages'
import type { GuestData, GuestTask } from '@/lib/vendor/types'

function descendants(tasks: GuestTask[], id: string): GuestTask[] {
  const ids = new Set([id])
  let changed = true
  while (changed) {
    changed = false
    for (const task of tasks) if (task.parent_task_id && ids.has(task.parent_task_id) && !ids.has(task.id)) { ids.add(task.id); changed = true }
  }
  return tasks.filter(task => ids.has(task.id))
}
function ordered(tasks: GuestTask[]): (GuestTask & { depth: number })[] {
  const known = new Set(tasks.map(task => task.id))
  const output: (GuestTask & { depth: number })[] = [], visited = new Set<string>()
  function walk(parent: string | null, depth: number) {
    for (const task of tasks.filter(task => (task.parent_task_id && known.has(task.parent_task_id) ? task.parent_task_id : null) === parent)) {
      if (visited.has(task.id)) continue
      visited.add(task.id); output.push({ ...task, depth }); walk(task.id, depth + 1)
    }
  }
  walk(null, 0)
  return output
}
export function VendorGuestWorkspace({ token }: { token: string }) {
  const locale = useLocale()
  const t = useT()
  const [hideCompleted, setHideCompleted] = useState(false)
  const [showSideTasks, setShowSideTasks] = useState(false)
  const [onlyAssigned, setOnlyAssigned] = useState(false)
  const [data, setData] = useState<GuestData | null>(null)
  const [view, setView] = useState<'gantt' | 'sheet' | 'review'>('gantt')
  const [reviewDirty, setReviewDirty] = useState(false)
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [reportSource, setReportSource] = useState<'progress' | 'delay_days' | null>(null)
  const [editing, setEditing] = useState<GuestTask | null>(null)
  const [creating, setCreating] = useState<string | null>(null)
  const [newName, setNewName] = useState('')
  const [moving, setMoving] = useState<GuestTask | null>(null)
  const [parentId, setParentId] = useState('')
  const inputInProgress = useRef(false)
  useEffect(() => { inputInProgress.current = !!editing || !!creating || !!moving || reviewDirty || busy }, [editing, creating, moving, reviewDirty, busy])
  const load = useCallback(async () => {
    const res = await fetch('/api/guest', { cache: 'no-store', headers: { 'x-vendor-link': token } })
    const json = await res.json()
    if (!res.ok) { if (res.status === 401 || res.status === 403) setData(null); throw new Error(json.error) }
    setData(json.data)
  }, [token])
  useEffect(() => {
    const initial = window.setTimeout(() => { void load().catch(() => {}) }, 0)
    const refresh = () => { if (!inputInProgress.current) void load().catch(err => setError(err.message)) }
    const timer = window.setInterval(refresh, 30000)
    window.addEventListener('focus', refresh)
    return () => { window.clearTimeout(initial); window.clearInterval(timer); window.removeEventListener('focus', refresh) }
  }, [load])
  async function act(action: string, payload?: unknown) {
    if (busy || (['complete', 'confirm', 'discard'].includes(action) && (editing || creating || moving || reviewDirty))) return false
    if (['complete', 'confirm'].includes(action) && !data?.requests.some(request => request.status === 'pending')) return false
    if (action === 'complete' && data?.draft_count) return false
    if (data?.draft_error && !['discard', 'open'].includes(action)) return false
    setBusy(true); setError(''); setNotice('')
    try {
      const res = await fetch('/api/guest', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-vendor-link': token }, body: JSON.stringify(action === 'open' ? { action, token, email } : { action, data: payload, version: data?.draft_version ?? 0 }) })
      const json = await res.json()
      if (!res.ok) { if (res.status === 403 || res.status === 409) await load(); throw new Error(json.error) }
      await load(); setNotice(action === 'complete' ? t('更新完了を通知しました。引き続き下書きを作成できます。', 'Completion notified. You can continue creating drafts.')
        : action === 'confirm' ? t('変更を確定しました。', 'Changes confirmed.')
        : action === 'discard' ? t('下書きを破棄しました。', 'Drafts discarded.')
        : action === 'open' ? '' : t('下書きを保存しました。', 'Draft saved.'))
      return true
    } catch (err) { setError(err instanceof Error ? err.message : t('処理できませんでした。', 'Request failed.')); return false }
    finally { setBusy(false) }
  }
  const opLabels: Record<string, string> = locale === 'en'
    ? { create: 'Created', update: 'Updated', move: 'Moved', delete: 'Deleted', restore: 'Restored' }
    : { create: '追加', update: '編集', move: '階層変更', delete: '削除', restore: '復元' }
  const alerts = <>{error && <p role="alert" className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}{notice && <p role="status" className="text-sm text-green-700">{notice}</p>}</>
  if (!data) return <main className="mx-auto my-16 w-full max-w-md space-y-5 p-6"><div className="flex items-center justify-between gap-3"><h1 className="text-xl font-semibold">{t('共有工程表', 'Shared Schedule')}</h1><LocaleSelector compact /></div><p className="text-sm text-muted-foreground">{t('招待先のメールアドレスを入力してください。アカウント登録は不要です。', 'Enter the invited email address. No account registration is required.')}</p>{alerts}<form className="space-y-4" onSubmit={e => { e.preventDefault(); void act('open') }}><label className="block text-sm">{t('メールアドレス', 'Email')}<Input required type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></label><Button type="submit" disabled={busy}>{t('工程表を開く', 'Open Schedule')}</Button></form></main>
  const requestOpen = data.requests.some(request => request.status === 'pending')
  const unfinishedInput = !!editing || !!creating || !!moving || reviewDirty
  const previousUpdate = latestCompletedUpdate(data.requests)
  const scopedTasks = onlyAssigned ? retainTaskAncestors(data.tasks, task => task.scope_id !== null) : data.tasks
  const tasks = ordered(filterSideTasks(filterCompletedTasks(scopedTasks, hideCompleted), showSideTasks))
  const dates = data.tasks.flatMap(t => [t.start_date, t.end_date]).filter((v): v is string => !!v).sort()
  const start = dates[0], finish = dates[dates.length - 1]
  const range = start && finish ? Math.max(1, Date.parse(finish) - Date.parse(start) + 86400000) : 1
  return <main className="mx-auto max-w-[1600px] space-y-5 p-4 sm:p-6">
    <header className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-xl font-semibold">{data.project.name}</h1><p className="mt-1 text-sm text-muted-foreground">{data.name} {t('／', '/')} {data.email}</p></div><div className="flex items-center gap-2"><TaskVisibilityMenu hideCompleted={hideCompleted} showSideTasks={showSideTasks} onlyAssigned={onlyAssigned} onHideCompleted={setHideCompleted} onShowSideTasks={setShowSideTasks} onOnlyAssigned={setOnlyAssigned} /><LocaleSelector compact /><Button variant="outline" disabled={busy || unfinishedInput} onClick={() => { void load().then(() => setError('')).catch(err => setError(err.message)) }}>{t('再取得', 'Refresh')}</Button><Button variant="ghost" disabled={busy || unfinishedInput} onClick={async () => { const res = await fetch('/api/guest', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-vendor-link': token }, body: JSON.stringify({ action: 'logout' }) }); if (res.ok) { setData(null); setEditing(null); setMoving(null); setCreating(null) } }}>{t('利用を終了', 'Sign Out')}</Button></div></header>
    <div className="sticky top-0 z-20"><VendorUpdateBanner requests={data.requests.filter(request => request.status === 'pending')}
      disabled={busy} unsaved={unfinishedInput || data.draft_count > 0}
      notice={notice === t('更新完了を通知しました。引き続き下書きを作成できます。', 'Completion notified. You can continue creating drafts.') ? notice : ''}
      error={error} onComplete={id => { void act('complete', { id }) }} /></div>
    {alerts}
    <div className="flex flex-wrap items-center gap-3 rounded border bg-muted/40 px-4 py-3 text-sm">
      <strong>{t('下書き', 'Drafts')} {data.draft_count} {t('件', 'changes')}</strong>
      <span className="text-muted-foreground">{requestOpen ? t('受付中：下書きを確定できます。', 'Open request: drafts can be confirmed.') : t('受付期間外：下書きを保存できます。', 'Outside request: drafts can be saved.')}</span>
      <Button size="sm" disabled={busy || unfinishedInput || !requestOpen || !data.draft_count || !!data.draft_error} onClick={() => { if (window.confirm(t('下書きの変更を確定しますか？', 'Confirm all draft changes?'))) void act('confirm') }}>{t('変更を確定', 'Confirm changes')}</Button>
      <Button size="sm" variant="outline" disabled={busy || unfinishedInput || !data.draft_count} onClick={() => { if (window.confirm(t('下書きを破棄しますか？', 'Discard all drafts?'))) void act('discard') }}>{t('下書きを破棄', 'Discard drafts')}</Button>
      {data.draft_error && <p role="alert" className="w-full text-red-700">{data.draft_error}</p>}
    </div>
    <div className="flex flex-wrap gap-2" role="group" aria-label={t('表示ビュー', 'View')}>
      {(['gantt', 'sheet', 'review'] as const).map(mode => <Button key={mode} size="sm" variant={view === mode ? 'default' : 'outline'} disabled={busy || unfinishedInput} aria-pressed={view === mode} onClick={() => setView(mode)}>{mode === 'gantt' ? t('ガント', 'Gantt') : mode === 'sheet' ? t('シート', 'Sheet') : t('タスクレビュー', 'Task Review')}</Button>)}
    </div>
    <p className="text-sm text-muted-foreground">{t('前の更新', 'Previous update')}：{previousUpdate ? <time dateTime={previousUpdate}>{new Date(previousUpdate).toLocaleDateString(locale === 'en' ? 'en-US' : 'ja-JP', { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit' })}</time> : '—'}</p>
    <p className="text-sm text-muted-foreground">{t('担当工程の配下はいつでも下書き編集できます。受付中に変更を確定してください。担当工程自体と追加閲覧の工程は変更できません。', 'Draft changes to assigned subtasks at any time. Confirm them during an open request. Assigned parents and view-only tasks are protected.')}</p>
    {view === 'review' ? <VendorGuestReview data={data} busy={busy} act={act} onDirty={setReviewDirty} /> : <>
    <div className="overflow-auto rounded-lg border"><table className="w-full min-w-[1100px] text-left text-sm"><thead className="bg-muted"><tr><th className="p-3">{t('工程・タスク', 'Task')}</th><th className="p-3">{t('開始', 'Start')}</th><th className="p-3">{t('終了', 'End')}</th><th className="p-3">{t('進捗率', 'Progress')}</th><th className="p-3">{t('遅延日数', 'Delay days')}</th>{view === 'gantt' && <th className="min-w-52 p-3">{start ? t(`${start} 〜 ${finish}`, `${start} – ${finish}`) : t('期間', 'Timeline')}</th>}<th className="p-3">{t('操作', 'Actions')}</th></tr></thead><tbody>
      {tasks.map(task => {
        const hasChildren = data.tasks.some(t => t.parent_task_id === task.id)
        const left = task.start_date && start ? (Date.parse(task.start_date) - Date.parse(start)) / range * 100 : 0
        const width = task.start_date && task.end_date ? Math.max(0.5, (Date.parse(task.end_date) - Date.parse(task.start_date) + 86400000) / range * 100) : 0
        const siblings = tasks.filter(row => row.parent_task_id === task.parent_task_id)
        const previous = siblings[siblings.findIndex(row => row.id === task.id) - 1]
        const parent = tasks.find(row => row.id === task.parent_task_id)
        const upper = tasks.find(row => row.id === parent?.parent_task_id)
        const canIndent = task.editable && previous?.can_create && previous.scope_id === task.scope_id
        const canOutdent = task.editable && upper?.can_create && upper.scope_id === task.scope_id
        return <tr key={task.id} className="border-t"><td className="p-3" style={{ paddingLeft: 12 + task.depth * 20 }}><span className="mr-2 text-xs text-muted-foreground">{task.wbs}</span>{task.name}<RequestInProgressIcon requests={task.scope_id && (task.can_create || task.editable) ? data.requests.filter(request => request.status === 'pending') : []} />{!task.editable && <ReadOnlyTaskLock reason={task.can_create ? 'assigned' : 'view-only'} />}</td><td className="whitespace-nowrap p-3">{task.start_date || '—'}</td><td className="whitespace-nowrap p-3">{task.end_date || '—'}</td><td className="p-3">{hasChildren ? '—' : <ProgressReviewValue task={task} days={data.project.progress_review_days === undefined ? 7 : data.project.progress_review_days}>{task.progress}%</ProgressReviewValue>}</td><td className="p-3">{hasChildren ? '—' : <ProgressReviewValue task={task} days={data.project.progress_review_days === undefined ? 7 : data.project.progress_review_days}>{formatDelayDays(task.delay_days)}</ProgressReviewValue>}</td>{view === 'gantt' && <td className="px-3"><div className="relative h-5 rounded bg-muted">{width > 0 && <div className="absolute h-5 rounded bg-indigo-500" style={{ left: `${left}%`, width: `${width}%` }} />}</div></td>}<td className="whitespace-nowrap p-2">
          {task.can_create && <Button variant="ghost" size="sm" disabled={busy || !!data.draft_error} onClick={() => { setCreating(task.id); setNewName(''); setEditing(null); setMoving(null) }}>{t('子を追加', 'Add Child')}</Button>}
          {task.editable && <><Button variant="ghost" size="sm" disabled={busy || !!data.draft_error || !canOutdent} onClick={() => { void act('move', { id: task.id, version: task.version, parent_task_id: upper?.id }) }}>{t('階層を上げる', 'Outdent')}</Button><Button variant="ghost" size="sm" disabled={busy || !!data.draft_error || !canIndent} onClick={() => { void act('move', { id: task.id, version: task.version, parent_task_id: previous?.id }) }}>{t('階層を下げる', 'Indent')}</Button><Button variant="ghost" size="sm" disabled={busy || !!data.draft_error} onClick={() => { setReportSource(null); setEditing({ ...task }); setCreating(null); setMoving(null) }}>{t('編集', 'Edit')}</Button><Button variant="ghost" size="sm" disabled={busy || !!data.draft_error} onClick={() => { setMoving(task); setParentId(task.parent_task_id || ''); setEditing(null); setCreating(null) }}>{t('階層変更', 'Move')}</Button><Button variant="ghost" size="sm" disabled={busy || !!data.draft_error} onClick={() => {
            const subtree = descendants(data.tasks, task.id)
            const childCount = subtree.length - 1
            if (window.confirm(t(`「${task.name}」と配下の${childCount}件を削除しますか？`, `Delete "${task.name}" and ${childCount} ${childCount === 1 ? 'subtask' : 'subtasks'}?`))) void act('delete', { id: task.id, version: task.version, subtree_versions: Object.fromEntries(subtree.map(t => [t.id, t.version])) })
          }}>{t('削除', 'Delete')}</Button></>}
        </td></tr>
      })}
      {!tasks.length && <tr><td colSpan={view === 'gantt' ? 7 : 6} className="p-6 text-center">{t('閲覧できるタスクはありません。社内担当者に担当範囲の設定を依頼してください。', 'No viewable tasks. Please ask your project contact to configure your assigned scope.')}</td></tr>}
    </tbody></table></div>
    {creating && <form className="flex flex-wrap items-end gap-3 rounded border p-4" onSubmit={async e => { e.preventDefault(); if (await act('create', { parent_task_id: creating, name: newName })) setCreating(null) }}><label className="text-sm">{t(`「${data.tasks.find(t => t.id === creating)?.name}」の子タスク`, `Subtask of "${data.tasks.find(t => t.id === creating)?.name}"`)}<Input required maxLength={200} value={newName} onChange={e => setNewName(e.target.value)} /></label><Button type="submit" disabled={busy || !!data.draft_error}>{t('下書き追加', 'Add draft')}</Button><Button type="button" variant="ghost" onClick={() => setCreating(null)}>{t('取消', 'Cancel')}</Button></form>}
    {editing && <form className="space-y-3 rounded border p-4" onSubmit={async e => {
      e.preventDefault()
      if (await act('update', { id: editing.id, version: editing.version, name: editing.name, description: editing.description, start_date: editing.start_date, end_date: editing.end_date, ...(reportSource ? normalizeProgressReport(editing, reportSource === 'progress' ? { progress: editing.progress } : { delay_days: editing.delay_days ?? null }) : {}), status: editing.status })) setEditing(null)
    }}>
      <h2 className="font-medium">{t('タスクの編集', 'Edit Task')}</h2><div className="grid gap-3 sm:grid-cols-3"><label className="text-sm">{t('名前', 'Name')}<Input required maxLength={200} value={editing.name} onChange={e => setEditing({ ...editing, name: e.target.value })} /></label>{(['start_date', 'end_date'] as const).map(field => <label className="text-sm" key={field}>{field === 'start_date' ? t('開始日', 'Start Date') : t('終了日', 'End Date')}<Input type="date" disabled={data.tasks.some(t => t.parent_task_id === editing.id)} value={editing[field] || ''} onChange={e => setEditing({ ...editing, [field]: e.target.value || null })} /></label>)}<label className="text-sm">{t('遅延日数（＋遅延／−前倒し）', 'Delay days (+ late / − early)')}<Input type="number" step={1} disabled={data.tasks.some(t => t.parent_task_id === editing.id)} value={editing.delay_days ?? ''} onChange={e => { const days = parseDelayDays(e.target.value); if (days !== undefined) { setReportSource('delay_days'); setEditing({ ...editing, ...normalizeProgressReport(editing, { delay_days: days }) }) } }} /></label><label className="text-sm">{t('進捗率（0〜100）', 'Progress (0–100)')}<Input type="number" min={0} max={100} step={1} disabled={data.tasks.some(task => task.parent_task_id === editing.id)} value={editing.progress} onChange={event => { const progress = Math.max(0, Math.min(100, Number(event.target.value))); setReportSource('progress'); setEditing({ ...editing, ...normalizeProgressReport(editing, { progress }) }) }} /></label><label className="text-sm">{t('状態', 'Status')}<select className="block w-full rounded border p-2" value={editing.status} onChange={e => setEditing({ ...editing, status: e.target.value })}><option value="not_started">{statusLabel('not_started', locale)}</option><option value="in_progress">{statusLabel('in_progress', locale)}</option><option value="completed">{statusLabel('completed', locale)}</option><option value="blocked">{statusLabel('blocked', locale)}</option></select></label></div><label className="block text-sm">{t('説明', 'Description')}<textarea className="mt-1 block w-full rounded border p-2" maxLength={10000} value={editing.description || ''} onChange={e => setEditing({ ...editing, description: e.target.value })} /></label><Button type="submit" disabled={busy || !!data.draft_error}>{t('下書き保存', 'Save draft')}</Button><Button type="button" variant="ghost" onClick={() => setEditing(null)}>{t('取消', 'Cancel')}</Button>
    </form>}
    {moving && <form className="flex flex-wrap items-end gap-3 rounded border p-4" onSubmit={async e => { e.preventDefault(); if (await act('move', { id: moving.id, version: moving.version, parent_task_id: parentId })) setMoving(null) }}><label className="text-sm">{t(`「${moving.name}」の移動先`, `Move "${moving.name}" under`)}<select className="mt-1 block rounded border p-2" value={parentId} onChange={e => setParentId(e.target.value)}>{tasks.filter(t => t.can_create && t.scope_id === moving.scope_id && !descendants(data.tasks, moving.id).some(child => child.id === t.id)).map(t => <option key={t.id} value={t.id}>{t.wbs} {t.name}</option>)}</select></label><Button type="submit" disabled={busy || !parentId || !!data.draft_error}>{t('移動を下書き保存', 'Save move draft')}</Button><Button type="button" variant="ghost" onClick={() => setMoving(null)}>{t('取消', 'Cancel')}</Button></form>}
    </>}
    <section className="space-y-3"><h2 className="font-semibold">{t('更新のお願い', 'Update Requests')}</h2>{!data.requests.length && <p className="text-sm text-muted-foreground">{t('現在受付中の依頼はありません。下書きを作成できます。', 'No open update request. You can create drafts.')}</p>}{data.requests.map(request => <div key={request.id} className="space-y-2 rounded border p-3"><p className="font-medium">{request.name} <span className="text-sm font-normal">{request.status === 'pending' ? t('未完了', 'Pending') : request.status === 'completed' ? t('完了', 'Completed') : t('取消', 'Cancelled')} {request.due_date && t(`／期限 ${request.due_date}`, `/ Due ${request.due_date}`)}</span></p><p className="whitespace-pre-wrap text-sm">{request.message}</p>{request.status === 'pending' && <Button size="sm" disabled={busy || unfinishedInput || data.draft_count > 0} onClick={() => { if (window.confirm(t('更新完了を通知します。', 'Notify completion.'))) void act('complete', { id: request.id }) }}>{t('更新完了を報告', 'Report Completion')}</Button>}</div>)}</section>
    <details className="rounded border p-4"><summary className="cursor-pointer font-medium">{t('このリンクからの編集履歴', 'Edit History for This Link')}</summary><div className="mt-3 space-y-2">{data.history.map(item => <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 border-t py-2 text-sm"><span>{formatLocalizedDateTime(item.created_at, locale)} {t('／', '/')} {item.email} {t('／', '/')} {opLabels[item.operation] || item.operation} {t('／', '/')} {item.task_name}</span>{item.can_restore && <Button variant="outline" size="sm" disabled={busy || !!data.draft_error} onClick={() => { void act('restore', { id: item.id }) }}>{t('削除したタスクを復元', 'Restore Deleted Task')}</Button>}</div>)}</div></details>
  </main>
}
