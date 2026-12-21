'use client'

import { useEffect, useRef, useState } from 'react'
import { useT, useLocale } from '@/components/i18n/LocaleController'
import { Button } from '@/components/ui/button'
import { ProjectDisplayControls } from './ProjectDisplayControls'
import { TaskVisibilityMenu } from './TaskVisibilityMenu'
import { useProjectStore } from '@/store/projectStore'
import { useTaskStore } from '@/store/taskStore'
import { useUiStore } from '@/store/uiStore'
import { useBarAppearanceStore } from '@/store/barAppearanceStore'
import { DEFAULT_CALENDAR_STYLE } from '@/lib/utils/calendarStyle'
import { aggregateTaskDates } from '@/lib/utils/taskDates'
import { computeCalendarDuration, computeWorkingDuration, resolvedDurationMode } from '@/lib/utils/taskDuration'
import { DurationModeConfirmDialog, type PendingDurationModeConfirm } from '@/components/gantt/DurationModeConfirmDialog'
import { filterAssignedTasks, retainTaskAncestors } from '@/lib/utils/taskVisibility'
import { UndoRedoButtons } from '@/components/shared/UndoRedoButtons'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from '@/components/ui/dialog'
import { buildTaskPanelWbs, hasTaskInput } from '@/lib/utils/taskRowWbs'
import { orderHierarchy } from '@/lib/utils/taskHierarchy'
import { aggregateTaskStatuses, planTaskStatus, TASK_STATUS_LABELS, TASK_STATUS_ORDER } from '@/lib/utils/taskStatus'
import { japanDate } from '@/lib/utils/progressReporting'
import { patchTasks, taskEditSession } from '@/lib/taskMutationClient'
import { phaseProgressValue, planPhaseProgress } from '@/lib/utils/phaseProgress'
import { initialReviewEntry, previousReviewEntries, readReviewEntries, validReviewDate, type ReviewEntry, type ReviewEntries } from '@/lib/utils/taskReviews'
import type { MemberWithProfile, Task, TaskReview, TaskStatus } from '@/types'
import type { VendorReviewComment } from '@/lib/vendor/types'
import { formatLocalizedDateTime } from '@/lib/i18n/locale'

const control = 'rounded-md border border-border bg-background px-2 py-1.5 text-sm'
const field = 'w-full ' + control
const label = 'grid gap-1 text-xs font-medium'

async function sendReview(endpoint: string, method: string, body: object): Promise<{ data: TaskReview; nextDraft?: TaskReview }> {
  const response = await fetch(endpoint, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const result = await response.json()
  if (!response.ok) throw new Error(result.error)
  return result
}

function ProgressInput({ value, disabled, name, hint, onCommit }: {
  value: number | null; disabled: boolean; name: string; hint?: string; onCommit: (progress: number) => void
}) {
  const [text, setText] = useState(value === null ? '' : String(value))
  return <input type="number" min={0} max={100} step={1} aria-label={name} title={hint} placeholder="—"
    className={field} disabled={disabled || value === null} value={text}
    onChange={e => setText(e.target.value)}
    onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }}
    onBlur={() => {
      const next = Number(text)
      if (!text.trim() || !Number.isInteger(next) || next < 0 || next > 100) {
        setText(value === null ? '' : String(value))
        return
      }
      if (next !== value) onCommit(next)
    }} />
}

function EndDateInput({ task, disabled, name, hint, onCommit }: {
  task: Task; disabled: boolean; name: string; hint?: string; onCommit: (value: string | null) => void
}) {
  const [value, setValue] = useState(task.end_date ?? '')
  return <input type="date" aria-label={name} title={hint} min={task.start_date ?? undefined}
    className={field + ' min-w-32'} disabled={disabled} value={value}
    onChange={e => setValue(e.target.value)}
    onKeyDown={e => {
      if (e.key === 'Enter') e.currentTarget.blur()
      if (e.key === 'Escape') setValue(task.end_date ?? '')
    }}
    onBlur={e => {
      if (value === (task.end_date ?? '')) return
      setValue(task.end_date ?? '')
      if (!e.currentTarget.validity.badInput) onCommit(value || null)
    }} />
}

export function TaskReviewView({ projectId, tasks, members, canEdit }: {
  projectId: string; tasks: Task[]; members: MemberWithProfile[]; canEdit: boolean
}) {
  const t = useT()
  const locale = useLocale()
  const [reviews, setReviews] = useState<TaskReview[]>([])
  const [vendorComments, setVendorComments] = useState<VendorReviewComment[]>([])
  const [reviewId, setReviewId] = useState('')
  const [meetingDialog, setMeetingDialog] = useState<'finalize' | 'rename' | null>(null)
  const [finalizeDate, setFinalizeDate] = useState(japanDate)
  const [meetingName, setMeetingName] = useState('')
  const [selectedId, setSelectedId] = useState('')
  const selectedRowRef = useRef<HTMLTableRowElement>(null)
  const [draft, setDraft] = useState<ReviewEntry | null>(null)
  const [editingFinalized, setEditingFinalized] = useState(false)
  const [pendingDurationConfirm, setPendingDurationConfirm] = useState<PendingDurationModeConfirm | null>(null)
  const calendarStyle = useBarAppearanceStore(state => state.preferences[projectId]?.calendarStyle) ?? DEFAULT_CALENDAR_STYLE
  const loadBarAppearance = useBarAppearanceStore(state => state.load)
  useEffect(() => { void loadBarAppearance(projectId) }, [projectId, loadBarAppearance])
  const [hideCompleted, setHideCompleted] = useState(true)
  const [hideReviewed, setHideReviewed] = useState(false)
  const [onlyAssigned, setOnlyAssigned] = useState(false)
  const currentUserId = useProjectStore(state => state.currentUserId)
  const role = useProjectStore(state => state.currentUserRole)
  const [showSide, setShowSide] = useState(true)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [reload, setReload] = useState(0)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const endpoint = '/api/projects/' + projectId + '/task-reviews'
  useEffect(() => {
    selectedRowRef.current?.scrollIntoView({ block: 'nearest' })
  }, [selectedId, reviewId, loading])
  useEffect(() => {
    let cancelled = false
    async function loadReviews() {
      try {
        const response = await fetch(endpoint)
        const result = await response.json()
        if (!response.ok) throw new Error(result.error)
        if (cancelled) return
        let rows: TaskReview[] = result.data
        let current = rows.find(row => !row.closed)
        if (canEdit && !current) {
          const prepared = (await sendReview(endpoint, 'POST', { action: 'ensure_draft' })).data
          current = prepared
          rows = [...rows.filter(row => row.id !== prepared.id), prepared].sort((a, b) => b.review_date.localeCompare(a.review_date))
        }
        if (cancelled) return
        const target = useUiStore.getState().taskReviewTarget
        const taskId = target?.projectId === projectId ? target.taskId : null
        const targetTask = taskId ? aggregateTaskStatuses(aggregateTaskDates(useTaskStore.getState().tasks))
          .find(task => task.id === taskId && task.project_id === projectId) : undefined
        current ??= targetTask
          ? rows.find(row => row.closed && !!readReviewEntries(row.entries)[targetTask.id])
          : rows[0]
        setReviews(rows)
        setVendorComments(result.vendorComments ?? [])
        setReviewId(current?.id ?? '')
        setHideCompleted(!current?.closed && targetTask?.status !== 'completed')
        if (targetTask) {
          const saved = current && readReviewEntries(current.entries)[targetTask.id]
          const previous = current ? previousReviewEntries(rows, current.review_date)[targetTask.id] : undefined
          setSelectedId(targetTask.id)
          setDraft(saved ? { ...saved } : initialReviewEntry(targetTask, previous))
          setShowSide(true)
          setOnlyAssigned(false)
        }
        if (taskId) useUiStore.setState({ taskReviewTarget: null })
        setHideReviewed(false)
        setError('')
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e))
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void loadReviews()
    const refreshComments = () => {
      void fetch(endpoint, { cache: 'no-store' }).then(async response => {
        if (!response.ok) return
        const result = await response.json()
        if (!cancelled) setVendorComments(result.vendorComments ?? [])
      }).catch(() => {})
    }
    window.addEventListener('focus', refreshComments)
    const timer = window.setInterval(refreshComments, 30000)
    return () => { cancelled = true; window.removeEventListener('focus', refreshComments); window.clearInterval(timer) }
  }, [endpoint, canEdit, reload, projectId])

  const currentDraft = reviews.find(r => !r.closed)
  const review = reviews.find(r => r.id === reviewId)
  const entries = review ? readReviewEntries(review.entries) : {}
  const previousEntries = review ? previousReviewEntries(reviews, review.review_date) : {}
  const parents = new Set(tasks.map(task => task.parent_task_id))
  const ordered = orderHierarchy(aggregateTaskStatuses(aggregateTaskDates(tasks))).filter(task => (hasTaskInput(task) || parents.has(task.id)) && (!review?.closed || !!entries[task.id]))
  const wbs = buildTaskPanelWbs(tasks)
  const archived = review?.closed ? Object.entries(entries).filter(([id]) => !ordered.some(task => task.id === id)) : []
  const selected = ordered.find(task => task.id === selectedId)
  const archivedEntry = archived.find(([id]) => id === selectedId)?.[1]
  const old = previousEntries[selectedId]
  const editable = !!review && canEdit && (!review.closed || editingFinalized) && !busy
  const canEditTask = canEdit && !!review && !review.closed && !busy
  const nameOf = (id: string | null) => members.find(m => m.user_id === id)?.profiles?.display_name || members.find(m => m.user_id === id)?.profiles?.email || '—'

  function initialEntry(task: Task): ReviewEntry {
    const saved = entries[task.id]
    if (saved) return review?.closed ? saved : { ...saved, name: task.name, status: task.status, progress: task.progress, carry: task.status !== 'completed' }
    return initialReviewEntry(task, previousEntries[task.id])
  }

  function taskProgress(task: Task) {
    if (review?.closed) return entries[task.id]?.progress ?? null
    return parents.has(task.id) ? phaseProgressValue(tasks, task.id) : task.progress
  }

  async function editTask(task: Task, updates: Pick<Partial<Task>, 'status' | 'progress' | 'end_date' | 'duration_mode'>) {
    if (!canEditTask) return
    setError('')
    try {
      const patches = parents.has(task.id) && updates.progress !== undefined
        ? planPhaseProgress(tasks, task.id, updates.progress)
        : updates.status !== undefined ? planTaskStatus(tasks, task.id, updates.status) : [{ id: task.id, ...updates }]
      if (!patches.length) return
      const responses = await patchTasks(patches)
      if (responses.some(response => !response.ok)) throw new Error(t('タスク更新に失敗しました', 'Task update failed'))
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) }
  }

  function editEndDate(task: Task, nextEnd: string | null) {
    if (!canEditTask || parents.has(task.id) || nextEnd === task.end_date) return
    setError('')
    if (nextEnd && (!validReviewDate(nextEnd) || (task.start_date && nextEnd < task.start_date))) {
      setError(t('終了日は開始日以降の日付を指定してください。', 'The end date must be on or after the start date.'))
      return
    }
    if (nextEnd && task.start_date && resolvedDurationMode(task) === 'working') {
      setPendingDurationConfirm({
        taskName: task.name,
        originalWorkingDays: Math.max(1, computeWorkingDuration(task.start_date, task.end_date, calendarStyle) ?? 1),
        nextStart: task.start_date,
        nextEnd,
        nextCalendarDays: computeCalendarDuration(task.start_date, nextEnd) ?? 1,
        nextWorkingDays: Math.max(1, computeWorkingDuration(task.start_date, nextEnd, calendarStyle) ?? 1),
        onChooseCalendar: () => {
          setPendingDurationConfirm(null)
          void editTask(task, { end_date: nextEnd, duration_mode: 'calendar' })
        },
        onChooseWorkingNew: () => {
          setPendingDurationConfirm(null)
          void editTask(task, { end_date: nextEnd, duration_mode: 'working' })
        },
        onCancel: () => setPendingDurationConfirm(null),
      })
      return
    }
    void editTask(task, { end_date: nextEnd })
  }

  async function correctEntry(taskId: string, changes: Partial<ReviewEntry>) {
    const entry = entries[taskId]
    if (!review?.closed || !editable || !entry || hasUnsavedDraft) return
    const next = { ...entry, ...changes, carry: (changes.status ?? entry.status) !== 'completed' }
    if (await save({ ...entries, [taskId]: next }) && selectedId === taskId) setDraft(next)
  }

  function statusField(task: Task) {
    const status = review?.closed ? entries[task.id]?.status ?? task.status : task.status
    return <select aria-label={task.name + ' ' + t('ステータス', 'Status')} className={field}
      title={!review?.closed && parents.has(task.id) ? t('配下の集計対象タスクのステータスを一括変更します。', 'Update the child tasks used to calculate this status.') : undefined}
      disabled={review?.closed ? !editable || hasUnsavedDraft : !canEditTask} value={status}
      onChange={e => {
        const status = e.target.value as TaskStatus
        if (review?.closed) { void correctEntry(task.id, { status }); return }
        if (parents.has(task.id) && !window.confirm(t('配下の集計対象タスクのステータスを一括変更しますか？', 'Update the statuses of the child tasks used in this rollup?'))) return
        void editTask(task, { status })
      }}>
      {TASK_STATUS_ORDER.map(value => <option key={value} value={value}>{TASK_STATUS_LABELS[value][locale]}</option>)}
    </select>
  }

  function progressField(task: Task) {
    const value = taskProgress(task)
    return <ProgressInput key={task.id + ':' + value} value={value} disabled={review?.closed ? !editable || hasUnsavedDraft : !canEditTask}
      name={task.name + ' ' + t('進捗率 (%)', 'Progress (%)')}
      hint={parents.has(task.id) && !review?.closed ? (value === null
        ? t('配下の通常タスクに有効な開始日・終了日が必要です。', 'Valid dates are required for regular subtasks.')
        : t('配下の通常タスクへ期間に応じて上から順に進捗を配分します。', 'Distribute progress to regular subtasks in order, weighted by duration.')) : undefined}
      onCommit={progress => review?.closed ? void correctEntry(task.id, { progress }) : void editTask(task, { progress })} />
  }

  function selectTask(task: Task) {
    if (hasUnsavedDraft && !window.confirm(t('未保存の入力を破棄しますか？', 'Discard unsaved changes?'))) return
    setSelectedId(task.id)
    setDraft({ ...initialEntry(task) })
    setMessage('')
  }
  function selectArchived(id: string, entry: ReviewEntry) {
    if (hasUnsavedDraft && !window.confirm(t('未保存の入力を破棄しますか？', 'Discard unsaved changes?'))) return
    setSelectedId(id)
    setDraft({ ...entry })
    setMessage('')
  }

  function toggleFinalizedEditing() {
    if (editingFinalized && hasUnsavedDraft) {
      if (!window.confirm(t('未保存の入力を破棄しますか？', 'Discard unsaved changes?'))) return
      setDraft(entries[selectedId] ?? null)
    }
    setEditingFinalized(!editingFinalized)
    setMessage('')
  }

  function changeReview(id: string) {
    if (hasUnsavedDraft && !window.confirm(t('未保存の入力を破棄しますか？', 'Discard unsaved changes?'))) return
    const nextReview = reviews.find(row => row.id === id)
    if (!nextReview) return
    const nextEntry = nextReview.closed ? readReviewEntries(nextReview.entries)[selectedId] : undefined
    setReviewId(id)
    setMeetingDialog(null)
    setHideCompleted(!nextReview.closed)
    setHideReviewed(false)
    setEditingFinalized(false)
    setSelectedId(nextEntry ? selectedId : '')
    setDraft(nextEntry ? { ...nextEntry } : null)
    setMessage('')
    setError('')
  }

  async function save(nextEntries: ReviewEntries, closed = review?.closed ?? false, meetingDate?: string, name?: string) {
    if (!review || !editable) return false
    const finalize = closed && !review.closed
    if (finalize && !validReviewDate(meetingDate)) { setError(t('会議日を確認してください。', 'Check the meeting date.')); return false }
    if (finalize) {
      const taskSave = taskEditSession(projectId)?.snapshot()
      if (taskSave?.pending || taskSave?.error) {
        setError(t('タスクの変更を保存してから会議を確定してください。', 'Save task changes before finalizing the review.'))
        return false
      }
    }
    setBusy(true); setError(''); setMessage('')
    try {
      const { data: next, nextDraft } = await sendReview(endpoint, 'PATCH', {
        id: review.id, version: review.version, entries: nextEntries, closed,
        ...(finalize ? { date: meetingDate, finalizeAndPrepare: true } : {}),
        ...(name === undefined ? {} : { name: name.trim() }),
      })
      setReviews(rows => {
        const updated = rows.map(row => row.id === next.id ? next : row)
        if (nextDraft) return [...updated.filter(row => row.id !== nextDraft.id), nextDraft].sort((a, b) => b.review_date.localeCompare(a.review_date))
        return updated.sort((a, b) => b.review_date.localeCompare(a.review_date))
      })
      if (nextDraft) {
        setReviewId(nextDraft.id)
        setSelectedId('')
        setDraft(null)
        setHideCompleted(true)
        setHideReviewed(false)
        setEditingFinalized(false)
      }
      if (finalize || name !== undefined) setMeetingDialog(null)
      setMessage(finalize ? t('会議を確定し、次回の下書きを作成しました。', 'Review finalized and next draft prepared.') : t('保存しました', 'Saved'))
      return true
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      return false
    } finally { setBusy(false) }
  }

  async function saveDraft() {
    if (!draft || !editable) return
    const entry = review?.closed ? draft : selected
      ? { ...draft, name: selected.name, status: selected.status, progress: taskProgress(selected) ?? selected.progress }
      : null
    if (!entry) return
    const next = { ...entry, carry: entry.status !== 'completed' }
    if (await save({ ...entries, [selectedId]: next })) setDraft(next)
  }

  const hasUnsavedDraft = !!(editable && draft && (review?.closed
    ? JSON.stringify(draft) !== JSON.stringify(entries[selectedId])
    : selected && JSON.stringify({ ...draft, name: selected.name, status: selected.status, progress: selected.progress, carry: selected.status !== 'completed' }) !== JSON.stringify(initialEntry(selected))))
  const agenda = ordered.filter(task => review?.closed || task.status !== 'completed' || !!entries[task.id])
  const assignedIds = onlyAssigned ? new Set([
    ...filterAssignedTasks(tasks, true, role, currentUserId, null).map(task => task.id),
    ...retainTaskAncestors(ordered, task => !!currentUserId && initialEntry(task).assignees.includes(currentUserId)).map(task => task.id),
  ]) : null
  const matchesReviewFilters = (status: TaskStatus, reviewed: boolean) =>
    (!hideCompleted || status !== 'completed') && (!hideReviewed || !reviewed)
  const visible = ordered.filter(task => {
    const status = review?.closed ? entries[task.id]?.status ?? task.status : task.status
    return (showSide || !task.is_side_task) && (!assignedIds || assignedIds.has(task.id)) &&
      matchesReviewFilters(status, !!entries[task.id]?.checked)
  })
  const visibleArchived = archived.filter(([, entry]) =>
    matchesReviewFilters(entry.status, entry.checked) &&
    (!onlyAssigned || !!currentUserId && entry.assignees.includes(currentUserId)))
  const total = agenda.length + archived.length
  const checked = agenda.filter(task => entries[task.id]?.checked).length + archived.filter(([, entry]) => entry.checked).length
  return <div className="flex h-full min-h-0 flex-col overflow-auto bg-background text-foreground">
    <div className="workspace-toolbar flex shrink-0 flex-wrap items-center gap-2 border-b px-3 py-1.5">
      <div className="flex shrink-0 items-center gap-2">
        <UndoRedoButtons canUndo={false} canRedo={false} onUndo={() => {}} onRedo={() => {}} />
        <ProjectDisplayControls />
        <TaskVisibilityMenu hideCompleted={hideCompleted} showSideTasks={showSide} onlyAssigned={onlyAssigned}
          onHideCompleted={setHideCompleted} onShowSideTasks={setShowSide} onOnlyAssigned={setOnlyAssigned}
          hideReviewed={hideReviewed} onHideReviewed={setHideReviewed} />
      </div>
      {review?.closed && <h3 className="font-semibold">{[review.name, review.review_date].filter(Boolean).join(' · ')}</h3>}
      <div className="ml-auto flex flex-wrap items-center gap-2">
        {review?.closed && currentDraft && <Button size="sm" variant="outline" disabled={busy} onClick={() => changeReview(currentDraft.id)}>{t('下書きに戻る', 'Return to draft')}</Button>}
        {canEdit && <>
          {review?.closed && editingFinalized && <Button size="sm" variant="outline" disabled={busy || hasUnsavedDraft} onClick={() => { setError(''); setMeetingName(review.name ?? ''); setMeetingDialog('rename') }}>{t('会議名を変更', 'Rename meeting')}</Button>}
          {review?.closed
            ? <Button size="sm" disabled={busy} onClick={toggleFinalizedEditing}>{editingFinalized ? t('編集を終了', 'Finish editing') : t('記録を編集', 'Edit record')}</Button>
            : <Button size="sm" disabled={!editable || hasUnsavedDraft || !!pendingDurationConfirm} onClick={() => { setError(''); setFinalizeDate(japanDate()); setMeetingName(review?.name ?? ''); setMeetingDialog('finalize') }}>{t('会議を確定', 'Finalize review')}</Button>}</>}
      </div>
    </div>
    <DurationModeConfirmDialog pending={pendingDurationConfirm} />
    <Dialog open={meetingDialog !== null} onOpenChange={open => { if (!open && !busy) { setMeetingDialog(null); setError('') } }}>
      <DialogContent showCloseButton={!busy}>
        <DialogTitle>{meetingDialog === 'rename' ? t('会議名を変更', 'Rename meeting') : t('会議を確定', 'Finalize review')}</DialogTitle>
        <DialogDescription>{meetingDialog === 'rename' ? t('会議の名称を変更できます。', 'Change the meeting name.') : t('会議名と会議日を確認してください。確定後は次回の下書きが自動作成されます。', 'Confirm the meeting name and date. The next draft will be created automatically.')}</DialogDescription>
        <label className={label}>{t('会議名（任意）', 'Meeting name (optional)')}
          <input type="text" maxLength={200} className={field} value={meetingName} disabled={busy} onChange={e => { setMeetingName(e.target.value); setError('') }} />
        </label>
        {meetingDialog === 'finalize' && <label className={label}>{t('会議日', 'Meeting date')}
          <input type="date" className={field} value={finalizeDate} disabled={busy} onChange={e => { setFinalizeDate(e.target.value); setError('') }} />
        </label>}
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={() => { setMeetingDialog(null); setError('') }}>{t('キャンセル', 'Cancel')}</Button>
          <Button disabled={!editable || hasUnsavedDraft || (meetingDialog === 'finalize' && !validReviewDate(finalizeDate))} onClick={() => {
            if (meetingDialog === 'rename') {
              void save(entries, true, undefined, meetingName)
            } else if (meetingDialog === 'finalize') {
              void save({ ...entries, ...Object.fromEntries(agenda.map(task => [task.id, { ...initialEntry(task), name: task.name, progress: taskProgress(task) ?? task.progress }])) }, true, finalizeDate, meetingName)
            }
          }}>{meetingDialog === 'rename' ? t('保存', 'Save') : t('確定する', 'Finalize')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    {error && meetingDialog === null && <div role="alert" className="flex items-center gap-2 border-b border-border px-4 py-2 text-sm text-red-600">{error}
      {!review && canEdit && !loading && <Button size="sm" variant="outline" onClick={() => { setLoading(true); setReload(value => value + 1) }}>{t('再取得', 'Reload')}</Button>}
    </div>}
    {message && !draft && <div role="status" className="border-b border-border px-4 py-2 text-sm text-muted-foreground">{message}</div>}
    {loading ? <p className="p-4 text-sm">{t('読み込み中…', 'Loading…')}</p> :
      <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[1.15fr_1fr]">
        <section className="flex min-h-0 min-w-0 flex-col border-r border-border">
          <div className="min-h-0 flex-1 overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-muted text-muted-foreground"><tr><th className="w-14 whitespace-nowrap p-2">{t('確認', 'Reviewed')}</th><th className="p-2">{t('タスク', 'Task')}</th><th className="w-28 p-2">{t('ステータス', 'Status')}</th><th className="w-24 p-2">{t('進捗率 (%)', 'Progress (%)')}</th><th className="w-24 p-2">{t('担当', 'Assignee')}</th><th className="w-36 p-2">{t('終了日', 'End date')}</th></tr></thead>
              <tbody>{visible.map(task => {
                const entry = entries[task.id]
                return <tr key={task.id} ref={selectedId === task.id ? selectedRowRef : undefined} className={'border-b border-border ' + (selectedId === task.id ? 'bg-indigo-50 dark:bg-indigo-950' : 'hover:bg-muted/50')}>
                  <td className="p-2"><input type="checkbox" aria-label={task.name + t(' 確認済み', ' Reviewed')} disabled={!editable || hasUnsavedDraft} checked={!!entry?.checked} onChange={e => { const next = { ...initialEntry(task), checked: e.target.checked, progress: taskProgress(task) ?? task.progress }; void save({ ...entries, [task.id]: next }).then(ok => { if (ok && selectedId === task.id) setDraft(next) }) }} /></td>
                  <td className="p-2"><button type="button" className="block w-full text-left" onClick={() => selectTask(task)} style={{ paddingLeft: Math.min(task.depth, 6) * 10 }}>
                    <span className={task.is_side_task ? 'italic text-muted-foreground' : 'font-medium'}>{wbs.get(task.id)} {task.name || '—'}</span>
                  </button></td><td className="p-2">{statusField(task)}</td><td className="p-2">{progressField(task)}</td><td className="p-2">{nameOf(task.assignee_id)}</td><td className="whitespace-nowrap p-2"><EndDateInput key={task.id + ':' + task.end_date} task={task}
                    name={task.name + ' ' + t('終了日', 'End date')} disabled={!canEditTask || parents.has(task.id)}
                    hint={parents.has(task.id) ? t('配下のタスクの終了日を集計します。', 'Calculated from child task end dates.') : review?.closed ? t('現在のタスクの終了日', 'Current task end date') : undefined}
                    onCommit={value => editEndDate(task, value)} /></td>
                </tr>
              })}{visibleArchived.map(([id, entry]) =>
                <tr key={id} className="border-b border-border">
                  <td className="p-2"><input type="checkbox" checked={entry.checked} disabled={!editable || hasUnsavedDraft} aria-label={entry.name} onChange={e => void correctEntry(id, { checked: e.target.checked })} /></td>
                  <td className="p-2"><button type="button" className="text-left" onClick={() => selectArchived(id, entry)}>{entry.name} <span className="text-muted-foreground">{t('削除済み', 'Archived')}</span></button></td>
                  <td className="p-2">{TASK_STATUS_LABELS[entry.status][locale]}</td><td className="p-2">{entry.progress}%</td><td className="p-2">—</td><td className="p-2">—</td>
                </tr>
              )}</tbody>
            </table>
          </div>
          <div className="border-t border-border bg-muted/30 p-2 text-xs">{checked} / {total} {t('件確認済み', 'reviewed')}</div>
        </section>
        <section className="min-h-0 overflow-auto p-4">
          {(selected || archivedEntry) && draft ? <div className="space-y-3">
            <div className="text-xs text-muted-foreground">{selected ? <>{wbs.get(selected.id)} {selected.is_side_task ? t('サイドタスク', 'Side task') : t('タスク', 'Task')}</> : t('削除済みタスク', 'Archived task')}</div>
            <h3 className="text-lg font-semibold">{review?.closed ? draft.name : selected?.name}</h3>
            {!review && <p className="text-xs text-muted-foreground">{t('下書きの読み込み後に会議メモを記録できます。', 'Meeting notes can be recorded once the draft is loaded.')}</p>}
            {review?.closed && editingFinalized && <p className="text-xs text-muted-foreground">{t('会議時点の記録を修正します。現在のタスクの進捗・ステータスとは独立した記録です。', 'Edit the meeting record independently of current task status and progress.')}</p>}
            <div className="grid grid-cols-2 gap-3">
              <label className={label}>{t('ステータス', 'Status')}{review?.closed
                ? <select className={field} disabled={!editable} value={draft.status} onChange={e => setDraft({ ...draft, status: e.target.value as TaskStatus })}>{TASK_STATUS_ORDER.map(value => <option key={value} value={value}>{TASK_STATUS_LABELS[value][locale]}</option>)}</select>
                : selected && statusField(selected)}</label>
              <label className={label}>{t('進捗率 (%)', 'Progress (%)')}{review?.closed
                ? <ProgressInput key={selectedId + ':' + draft.progress} value={draft.progress} disabled={!editable} name={t('会議時点の進捗率 (%)', 'Progress at review (%)')} onCommit={progress => setDraft({ ...draft, progress })} />
                : selected && progressField(selected)}</label>
            </div>
            {old && <div className="rounded-md bg-muted p-3 text-sm"><strong>{t('前回からの確認事項', 'Previous review')}</strong><p className="whitespace-pre-wrap">{[old.memo, old.action].filter(Boolean).join('\n') || '—'}</p></div>}
            <label className={label}>{t('今回の議論・決定事項', 'Discussion and decisions')}<textarea className={field} rows={4} disabled={!editable} value={draft.memo} onChange={e => setDraft({ ...draft, memo: e.target.value })} /></label>
            {draft.action && <p className="whitespace-pre-wrap text-sm text-muted-foreground">{draft.action}</p>}
            <fieldset className="rounded-md border border-border p-2" disabled={!editable}><legend className="px-1 text-xs font-medium">{t('対応担当（複数選択可）', 'Action assignees (multiple)')}</legend>
              <div className="flex flex-wrap gap-2">{members.map(member => <label key={member.user_id} className="flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs"><input type="checkbox" checked={draft.assignees.includes(member.user_id)} onChange={e => setDraft({ ...draft, assignees: e.target.checked ? [...draft.assignees, member.user_id] : draft.assignees.filter(id => id !== member.user_id) })} />{nameOf(member.user_id)}</label>)}</div>
            </fieldset>
            <div className="flex flex-wrap items-center gap-3"><Button disabled={!editable} onClick={saveDraft}>{review?.closed ? t('修正を保存', 'Save corrections') : t('下書き保存', 'Save draft')}</Button><span role="status" className="text-xs text-muted-foreground">{hasUnsavedDraft ? t('未保存の入力があります', 'Unsaved changes') : message}</span></div>
            <div className="space-y-2 border-t border-border pt-3"><h4 className="font-semibold">{t('ベンダーからの進捗報告', 'Vendor progress reports')}</h4>
              {vendorComments.filter(comment => comment.task_id === selectedId && (!comment.review_id || comment.review_id === review?.id)).map(comment =>
                <div key={comment.id} className="rounded border border-border p-3 text-sm">
                  <p className="text-xs text-muted-foreground">{comment.company_name} · {comment.author_name} · {formatLocalizedDateTime(comment.updated_at, locale)}</p>
                  <p className="whitespace-pre-wrap break-words">{comment.comment}</p>
                </div>)}
            </div>
          </div> : <p className="text-sm text-muted-foreground">{t('タスクを選択してください。', 'Select a task.')}</p>}
          <div className="mt-4 space-y-3 border-t border-border pt-3">
            <h4 className="font-semibold">{t('会議履歴', 'Review history')}</h4>
            {!reviews.some(row => row.closed && row.id !== reviewId) && <p className="text-sm text-muted-foreground">{t('過去の会議記録はありません。', 'No past reviews.')}</p>}
            {reviews.filter(row => row.closed && row.id !== reviewId).map(row => {
              const entry = selectedId ? readReviewEntries(row.entries)[selectedId] : undefined
              const comments = vendorComments.filter(comment => comment.task_id === selectedId && comment.review_id === row.id)
              return <div key={row.id} className="border-l-2 border-border pl-3 text-sm">
                <button type="button" disabled={busy} className="rounded text-sm font-medium text-indigo-600 hover:underline focus-visible:outline-2 dark:text-indigo-300" onClick={() => changeReview(row.id)}>{[row.name, row.review_date].filter(Boolean).join(' · ')} <span className="text-xs">{t('記録を開く', 'Open record')}</span></button>
                {entry && <><p className="whitespace-pre-wrap">{entry.memo}</p><p className="whitespace-pre-wrap">{entry.action}</p><p className="text-xs text-muted-foreground">{entry.assignees.map(nameOf).join('、')}</p></>}
                {comments.map(comment => <div key={comment.id} className="mt-2"><p className="text-xs text-muted-foreground">{comment.company_name} · {comment.author_name} · {formatLocalizedDateTime(comment.updated_at, locale)}</p><p className="whitespace-pre-wrap break-words">{comment.comment}</p></div>)}
              </div>
            })}
          </div>
        </section>
      </div>}
  </div>
}
