'use client'

import { useEffect, useState } from 'react'
import { useT, useLocale } from '@/components/i18n/LocaleController'
import { ProjectDisplayControls } from './ProjectDisplayControls'
import { Button } from '@/components/ui/button'
import { buildTaskPanelWbs, hasTaskInput } from '@/lib/utils/taskRowWbs'
import { orderHierarchy } from '@/lib/utils/taskHierarchy'
import { aggregateTaskStatuses, TASK_STATUS_LABELS, TASK_STATUS_ORDER } from '@/lib/utils/taskStatus'
import { japanDate } from '@/lib/utils/progressReporting'
import { patchTasks } from '@/lib/taskMutationClient'
import { readReviewEntries, type ReviewEntry, type ReviewEntries } from '@/lib/utils/taskReviews'
import type { MemberWithProfile, Task, TaskReview, TaskStatus } from '@/types'

const control = 'rounded-md border border-border bg-background px-2 py-1.5 text-sm'
const field = 'w-full ' + control
const label = 'grid gap-1 text-xs font-medium'

export function TaskReviewView({ projectId, tasks, members, canEdit }: {
  projectId: string; tasks: Task[]; members: MemberWithProfile[]; canEdit: boolean
}) {
  const t = useT()
  const locale = useLocale()
  const [reviews, setReviews] = useState<TaskReview[]>([])
  const [reviewId, setReviewId] = useState('')
  const [date, setDate] = useState(japanDate)
  const [selectedId, setSelectedId] = useState('')
  const [draft, setDraft] = useState<ReviewEntry | null>(null)
  const [filter, setFilter] = useState('all')
  const [showSide, setShowSide] = useState(true)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const endpoint = '/api/projects/' + projectId + '/task-reviews'
  useEffect(() => {
    let cancelled = false
    fetch(endpoint).then(async response => {
      const result = await response.json()
      if (!response.ok) throw new Error(result.error)
      if (!cancelled) {
        setReviews(result.data)
        setReviewId(result.data[0]?.id ?? '')
      }
    }).catch(e => { if (!cancelled) setError(e.message) }).finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [endpoint])

  const review = reviews.find(r => r.id === reviewId)
  const entries = review ? readReviewEntries(review.entries) : {}
  const previous = reviews.find(r => review && r.review_date < review.review_date)
  const previousEntries = previous ? readReviewEntries(previous.entries) : {}
  const parents = new Set(tasks.map(task => task.parent_task_id))
  const ordered = orderHierarchy(aggregateTaskStatuses(tasks)).filter(task => (hasTaskInput(task) || parents.has(task.id)) && (!review?.closed || !!entries[task.id]))
  const wbs = buildTaskPanelWbs(tasks)
  const archived = review?.closed ? Object.entries(entries).filter(([id]) => !ordered.some(task => task.id === id)) : []
  const selected = ordered.find(task => task.id === selectedId)
  const archivedEntry = archived.find(([id]) => id === selectedId)?.[1]
  const old = selected ? previousEntries[selected.id] : undefined
  const editable = !!review && canEdit && !review.closed && !busy
  const isParent = !!selected && parents.has(selected.id)
  const nameOf = (id: string | null) => members.find(m => m.user_id === id)?.profiles?.display_name || members.find(m => m.user_id === id)?.profiles?.email || '—'

  function initialEntry(task: Task): ReviewEntry {
    const prev = previousEntries[task.id]
    const saved = entries[task.id]
    if (saved) return review?.closed ? saved : { ...saved, status: task.status, progress: task.progress }
    return {
      name: task.name, status: task.status, progress: task.progress, checked: false, memo: '',
      action: prev?.carry ? prev.action : '', assignees: prev?.carry ? prev.assignees : [],
      due: prev?.carry ? prev.due : '', carry: prev?.carry ?? false,
    }
  }

  function selectTask(task: Task) {
    if (hasUnsavedDraft && !window.confirm(t('未保存の入力を破棄しますか？', 'Discard unsaved changes?'))) return
    setSelectedId(task.id)
    setDraft({ ...initialEntry(task) })
    setMessage('')
  }
  function changeReview(id: string) {
    if (hasUnsavedDraft && !window.confirm(t('未保存の入力を破棄しますか？', 'Discard unsaved changes?'))) return
    setReviewId(id)
    setSelectedId('')
    setDraft(null)
    setMessage('')
    setError('')
  }

  async function send(method: string, body: object): Promise<TaskReview> {
    const response = await fetch(endpoint, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const result = await response.json()
    if (!response.ok) throw new Error(result.error)
    return result.data
  }

  async function createReview() {
    setBusy(true); setError('')
    try {
      const next = await send('POST', { date })
      setReviews(rows => [...rows, next].sort((a, b) => b.review_date.localeCompare(a.review_date)))
      changeReview(next.id)
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) }
    finally { setBusy(false) }
  }

  async function save(nextEntries: ReviewEntries, closed = false) {
    if (!review || !editable) return false
    setBusy(true); setError(''); setMessage('')
    try {
      const next = await send('PATCH', { id: review.id, version: review.version, entries: nextEntries, closed })
      setReviews(rows => rows.map(row => row.id === next.id ? next : row))
      setMessage(closed ? t('会議を確定しました', 'Review finalized') : t('保存しました', 'Saved'))
      return true
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      return false
    } finally { setBusy(false) }
  }

  async function saveDraft() {
    if (!selected || !draft || !editable) return
    const entry = { ...draft, name: selected.name, checked: true, ...(isParent ? { status: selected.status, progress: selected.progress } : {}) }
    if (!Number.isInteger(entry.progress) || entry.progress < 0 || entry.progress > 100) return
    if (!await save({ ...entries, [selected.id]: entry })) return
    setDraft(entry)
    if (!isParent) {
      const changes: Partial<Task> & Pick<Task, 'id'> = { id: selected.id }
      if (entry.status !== selected.status) changes.status = entry.status
      if (entry.progress !== selected.progress) changes.progress = entry.progress
      if (changes.status !== undefined || changes.progress !== undefined) {
        try {
          const responses = await patchTasks([changes])
          if (responses.some(response => !response.ok)) throw new Error(t('タスク更新に失敗しました', 'Task update failed'))
        } catch (e) { setError(e instanceof Error ? e.message : String(e)) }
      }
    }
  }

  const hasUnsavedDraft = !!(editable && selected && draft && JSON.stringify(draft) !== JSON.stringify(initialEntry(selected)))
  const visible = ordered.filter(task => (showSide || !task.is_side_task) &&
    (filter === 'all' || filter === 'pending' && !entries[task.id]?.checked || filter === 'carry' && (entries[task.id]?.carry ?? previousEntries[task.id]?.carry)))
  const total = ordered.length + archived.length
  const checked = ordered.filter(task => entries[task.id]?.checked).length + archived.filter(([, entry]) => entry.checked).length
  return <div className="flex h-full min-h-0 flex-col overflow-auto bg-background text-foreground">
    <div className="flex flex-wrap items-center gap-3 border-b border-border px-3 py-2">
      <ProjectDisplayControls />
      <h3 className="font-semibold">{t('タスクレビュー', 'Task Review')}</h3>
      <span className="text-xs text-muted-foreground">{review?.closed ? t('確定済み', 'Finalized') : review ? t('記録中', 'In progress') : ''}</span>
      <div className="ml-auto flex flex-wrap items-center gap-2">
        <select aria-label={t('会議履歴', 'Review history')} className={control + ' w-auto'} value={reviewId} onChange={e => changeReview(e.target.value)} disabled={busy}>
          <option value="">{t('会議を選択', 'Select review')}</option>
          {reviews.map(r => <option key={r.id} value={r.id}>{r.review_date} {r.closed ? '✓' : ''}</option>)}
        </select>
        {canEdit && <><input type="date" aria-label={t('新規会議日', 'New review date')} className={control + ' w-auto'} value={date} onChange={e => setDate(e.target.value)} />
          <Button size="sm" variant="outline" disabled={busy || loading || !date || hasUnsavedDraft} onClick={createReview}>{t('新規会議', 'New review')}</Button>
          <Button size="sm" disabled={!editable || hasUnsavedDraft} onClick={() => save({ ...entries, ...Object.fromEntries(ordered.map(task => [task.id, { ...initialEntry(task), name: task.name }])) }, true)}>{t('会議を確定', 'Finalize review')}</Button></>}
      </div>
    </div>
    {error && <div role="alert" className="border-b border-border px-4 py-2 text-sm text-red-600">{error}</div>}
    {loading ? <p className="p-4 text-sm">{t('読み込み中…', 'Loading…')}</p> : !review ? <p className="p-4 text-sm text-muted-foreground">{t('会議を選択するか、新規会議を作成してください。', 'Select or create a review.')}</p> :
      <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[1.15fr_1fr]">
        <section className="flex min-h-0 min-w-0 flex-col border-r border-border">
          <div className="flex flex-wrap items-center gap-2 border-b border-border p-2">
            {[['all', t('全件', 'All')], ['pending', t('未確認', 'Unchecked')], ['carry', t('持ち越し', 'Carry over')]].map(([value, title]) =>
              <Button key={value} size="sm" variant={filter === value ? 'default' : 'outline'} onClick={() => setFilter(value)}>{title}</Button>)}
            <label className="ml-auto flex items-center gap-1 text-xs"><input type="checkbox" checked={showSide} onChange={e => setShowSide(e.target.checked)} />{t('サイドタスク', 'Side tasks')}</label>
          </div>
          <div className="min-h-0 flex-1 overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-muted text-muted-foreground"><tr><th className="w-14 whitespace-nowrap p-2">{t('確認', 'Reviewed')}</th><th className="p-2">{t('タスク / 進捗', 'Task / Progress')}</th><th className="w-24 p-2">{t('担当', 'Assignee')}</th><th className="w-28 p-2">{t('期限', 'Due')}</th></tr></thead>
              <tbody>{visible.map(task => {
                const entry = entries[task.id]
                return <tr key={task.id} className={'border-b border-border ' + (selectedId === task.id ? 'bg-indigo-50 dark:bg-indigo-950' : 'hover:bg-muted/50')}>
                  <td className="p-2"><input type="checkbox" aria-label={task.name + t(' 確認済み', ' Reviewed')} disabled={!editable || hasUnsavedDraft} checked={!!entry?.checked} onChange={e => { const next = { ...initialEntry(task), checked: e.target.checked }; void save({ ...entries, [task.id]: next }).then(ok => { if (ok && selectedId === task.id) setDraft(next) }) }} /></td>
                  <td className="p-2"><button type="button" className="block w-full text-left" onClick={() => selectTask(task)} style={{ paddingLeft: Math.min(task.depth, 6) * 10 }}>
                    <span className={task.is_side_task ? 'italic text-muted-foreground' : 'font-medium'}>{wbs.get(task.id)} {task.name || '—'}</span>
                    <span className="block text-muted-foreground">{TASK_STATUS_LABELS[(review.closed && entry ? entry.status : task.status)][locale]} · {parents.has(task.id) ? '—' : (review.closed && entry ? entry.progress : task.progress) + '%'} {(entry?.carry ?? previousEntries[task.id]?.carry) && '↪'}</span>
                  </button></td><td className="p-2">{nameOf(task.assignee_id)}</td><td className="whitespace-nowrap p-2">{task.end_date ?? '—'}</td>
                </tr>
              })}{archived.filter(([, entry]) => filter === 'all' || filter === 'pending' && !entry.checked || filter === 'carry' && entry.carry).map(([id, entry]) =>
                <tr key={id} className="border-b border-border">
                  <td className="p-2"><input type="checkbox" checked={entry.checked} disabled aria-label={entry.name} /></td>
                  <td className="p-2"><button type="button" className="text-left" onClick={() => { setSelectedId(id); setDraft(null) }}>{entry.name} <span className="text-muted-foreground">{t('削除済み', 'Archived')}</span></button></td>
                  <td className="p-2">—</td><td className="p-2">—</td>
                </tr>
              )}</tbody>
            </table>
          </div>
          <div className="border-t border-border bg-muted/30 p-2 text-xs">{checked} / {total} {t('件確認済み', 'reviewed')}</div>
        </section>
        <section className="min-h-0 overflow-auto p-4">
          {selected && draft ? <div className="space-y-3">
            <div className="text-xs text-muted-foreground">{wbs.get(selected.id)} {selected.is_side_task ? t('サイドタスク', 'Side task') : t('タスク', 'Task')}</div>
            <h3 className="text-lg font-semibold">{review.closed ? draft.name : selected.name}</h3>
            <div className="grid grid-cols-2 gap-3">
              <label className={label}>{t('ステータス', 'Status')}<select className={field} disabled={!editable || isParent} value={draft.status} onChange={e => setDraft({ ...draft, status: e.target.value as TaskStatus })}>{TASK_STATUS_ORDER.map(status => <option key={status} value={status}>{TASK_STATUS_LABELS[status][locale]}</option>)}</select></label>
              <label className={label}>{t('進捗率 (%)', 'Progress (%)')}<input type="number" min={0} max={100} className={field} disabled={!editable || isParent} value={isParent ? '' : draft.progress} onChange={e => setDraft({ ...draft, progress: Number(e.target.value) })} /></label>
            </div>
            {old && <div className="rounded-md bg-muted p-3 text-sm"><strong>{t('前回からの確認事項', 'Previous review')}</strong><p className="whitespace-pre-wrap">{old.action || old.memo || '—'}</p></div>}
            <label className={label}>{t('今回の議論・決定事項', 'Discussion and decisions')}<textarea className={field} rows={4} disabled={!editable} value={draft.memo} onChange={e => setDraft({ ...draft, memo: e.target.value })} /></label>
            <label className={label}>{t('次回までの対応', 'Next actions')}<textarea className={field} rows={3} disabled={!editable} value={draft.action} onChange={e => setDraft({ ...draft, action: e.target.value })} /></label>
            <fieldset className="rounded-md border border-border p-2" disabled={!editable}><legend className="px-1 text-xs font-medium">{t('対応担当（複数選択可）', 'Action assignees (multiple)')}</legend>
              <div className="flex flex-wrap gap-2">{members.map(member => <label key={member.user_id} className="flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs"><input type="checkbox" checked={draft.assignees.includes(member.user_id)} onChange={e => setDraft({ ...draft, assignees: e.target.checked ? [...draft.assignees, member.user_id] : draft.assignees.filter(id => id !== member.user_id) })} />{nameOf(member.user_id)}</label>)}</div>
            </fieldset>
            <label className={label}>{t('対応期限', 'Action deadline')}<input className={field} type="date" value={draft.due} disabled={!editable} onChange={e => setDraft({ ...draft, due: e.target.value })} /></label>
            <div className="flex flex-wrap items-center gap-3"><Button disabled={!editable} onClick={saveDraft}>{t('保存して確認済み', 'Save and mark reviewed')}</Button><label className="flex items-center gap-1 text-xs"><input type="checkbox" disabled={!editable} checked={draft.carry} onChange={e => setDraft({ ...draft, carry: e.target.checked })} />{t('次回に持ち越す', 'Carry over')}</label><span role="status" className="text-xs text-muted-foreground">{hasUnsavedDraft ? t('未保存の入力があります', 'Unsaved changes') : message}</span></div>
            <div className="space-y-3 border-t border-border pt-3"><h4 className="font-semibold">{t('会議履歴', 'Review history')}</h4>
              {reviews.filter(r => r.id !== review.id && r.review_date < review.review_date).map(r => {
                const entry = readReviewEntries(r.entries)[selected.id]
                return entry && <div key={r.id} className="border-l-2 border-border pl-3 text-sm"><p className="text-xs text-muted-foreground">{r.review_date}</p><p className="whitespace-pre-wrap">{entry.memo}</p><p className="whitespace-pre-wrap">{entry.action}</p><p className="text-xs text-muted-foreground">{entry.assignees.map(nameOf).join('、')} {entry.due}</p></div>
              })}
            </div>
          </div> : archivedEntry ? <div className="space-y-3">
            <h3 className="text-lg font-semibold">{archivedEntry.name}</h3>
            <p className="text-sm text-muted-foreground">{TASK_STATUS_LABELS[archivedEntry.status][locale]} · {archivedEntry.progress}%</p>
            <div><h4 className="text-xs font-semibold">{t('今回の議論・決定事項', 'Discussion and decisions')}</h4><p className="whitespace-pre-wrap text-sm">{archivedEntry.memo || '—'}</p></div>
            <div><h4 className="text-xs font-semibold">{t('次回までの対応', 'Next actions')}</h4><p className="whitespace-pre-wrap text-sm">{archivedEntry.action || '—'}</p></div>
            <p className="text-sm">{t('対応担当', 'Assignees')} {archivedEntry.assignees.map(nameOf).join('、')} · {archivedEntry.due}</p>
          </div> : <p className="text-sm text-muted-foreground">{t('タスクを選択してください。', 'Select a task.')}</p>}
        </section>
      </div>}
  </div>
}
