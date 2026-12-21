'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { useT, useLocale } from '@/components/i18n/LocaleController'
import { statusLabel } from '@/lib/i18n/messages'
import { formatLocalizedDateTime } from '@/lib/i18n/locale'
import type { GuestData, GuestTask, VendorReviewComment } from '@/lib/vendor/types'

export function VendorGuestReview({ data, busy, act, onDirty }: {
  data: GuestData
  busy: boolean
  act: (action: string, payload?: unknown) => Promise<boolean>
  onDirty: (dirty: boolean) => void
}) {
  const t = useT()
  const locale = useLocale()
  const tasks = data.tasks.filter(task => task.scope_id !== null)
  const [taskId, setTaskId] = useState(tasks[0]?.id ?? '')
  const [reviewId, setReviewId] = useState(data.reviews[0]?.id ?? '')
  const selected = tasks.find(task => task.id === taskId)
  const review = data.reviews.find(item => item.id === reviewId)
  const record = selected && review?.entries[selected.id]
  const [comment, setComment] = useState('')
  const [commentId, setCommentId] = useState<string | null>(null)
  const [report, setReport] = useState<{ task: GuestTask; status: string; progress: number } | null>(null)
  const disabled = busy || !!data.draft_error
  const isDirty = !!comment.trim() || commentId !== null || !!report
  const comments = data.comments.filter(item => item.task_id === taskId && item.review_id === (reviewId || null))

  function reset() {
    setComment(''); setCommentId(null); setReport(null); onDirty(false)
  }
  function editComment(item: VendorReviewComment) {
    setComment(item.comment); setCommentId(item.id); onDirty(true)
  }
  async function saveComment() {
    if (!selected || !comment.trim()) return
    if (await act('review_comment', { ...(commentId ? { id: commentId } : {}), task_id: selected.id, review_id: reviewId || null, comment })) reset()
  }
  async function saveReport() {
    if (!report) return
    if (await act('update', { id: report.task.id, version: report.task.version, status: report.status, ...(data.tasks.some(task => task.parent_task_id === report.task.id) ? {} : { progress: report.progress }) })) reset()
  }

  return <section className="grid min-h-0 gap-4 rounded-lg border p-4 md:grid-cols-[minmax(220px,1fr)_minmax(0,1.5fr)]">
    <div className="space-y-3">
      <h2 className="font-semibold">{t('担当タスク', 'Assigned tasks')}</h2>
      <label className="block text-sm">{t('会議', 'Review')}
        <select className="mt-1 w-full rounded border bg-background p-2" value={reviewId} disabled={busy || isDirty} onChange={e => setReviewId(e.target.value)}>
          <option value="">{t('進捗報告（会議未指定）', 'Progress report (no meeting)')}</option>
          {data.reviews.map(item => <option key={item.id} value={item.id}>{item.closed ? [item.name, item.review_date].filter(Boolean).join(' · ') + ' ✓' : t('下書き', 'Draft')}</option>)}
        </select>
      </label>
      <div className="max-h-[60vh] overflow-auto divide-y rounded border">
        {tasks.map(task => <button key={task.id} type="button" disabled={busy || isDirty}
          onClick={() => setTaskId(task.id)}
          className={'block w-full p-3 text-left text-sm hover:bg-muted ' + (taskId === task.id ? 'bg-muted font-medium' : '')}>
          <span>{task.wbs} {task.name}</span>
          <span className="block text-xs text-muted-foreground">{statusLabel(task.status, locale)} · {task.progress}%</span>
        </button>)}
        {!tasks.length && <p className="p-3 text-sm text-muted-foreground">{t('担当タスクはありません。', 'No assigned tasks.')}</p>}
      </div>
    </div>
    {selected ? <div className="space-y-4">
      <h3 className="text-lg font-semibold">{selected.name}</h3>
      <div className="rounded border p-3 text-sm">
        <div className="flex flex-wrap items-center gap-3">
          <span>{t('現在の進捗', 'Current progress')}: {statusLabel(selected.status, locale)} · {selected.progress}%</span>
          {selected.editable && <Button size="sm" variant="outline" disabled={disabled || isDirty} onClick={() => { setReport({ task: selected, status: selected.status, progress: selected.progress }); onDirty(true) }}>{t('進捗報告を編集', 'Edit progress report')}</Button>}
        </div>
        {report && <div className="mt-3 space-y-2">
          <label className="block">{t('ステータス', 'Status')}<select className="ml-2 rounded border bg-background p-1" value={report.status} onChange={e => setReport({ ...report, status: e.target.value })} disabled={disabled}>
            {['not_started', 'in_progress', 'completed', 'blocked'].map(status => <option key={status} value={status}>{statusLabel(status, locale)}</option>)}
          </select></label>
          {!data.tasks.some(task => task.parent_task_id === report.task.id) && <label className="block">{t('進捗率 (%)', 'Progress (%)')}<input type="number" min={0} max={100} step={1} value={report.progress} onChange={e => setReport({ ...report, progress: Number(e.target.value) })} className="ml-2 w-20 rounded border bg-background p-1" disabled={disabled} /></label>}
          <div className="flex gap-2"><Button size="sm" disabled={disabled || !Number.isInteger(report.progress) || report.progress < 0 || report.progress > 100} onClick={saveReport}>{t('下書き保存', 'Save draft')}</Button><Button size="sm" variant="outline" onClick={reset} disabled={busy}>{t('取消', 'Cancel')}</Button></div>
        </div>}
      </div>
      {record && <div className="rounded bg-muted p-3 text-sm"><h4 className="font-semibold">{t('会議記録', 'Review notes')}</h4><p className="whitespace-pre-wrap">{[record.memo, record.action].filter(Boolean).join('\n') || '—'}</p></div>}
      <div className="space-y-2">
        <h4 className="font-semibold">{t('ベンダーコメント', 'Vendor comments')}</h4>
        {comments.map(item => <div key={item.id} className="rounded border p-3 text-sm">
          <div className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground"><span>{item.company_name} · {item.author_name} · {formatLocalizedDateTime(item.updated_at, locale)}{data.draft_comment_ids.includes(item.id) && ' · ' + t('下書き', 'Draft')}</span>
            {item.own && <Button size="sm" variant="ghost" disabled={disabled || isDirty} onClick={() => editComment(item)}>{t('修正', 'Edit')}</Button>}</div>
          <p className="whitespace-pre-wrap break-words">{item.comment}</p>
        </div>)}
        <label className="block text-sm">{commentId ? t('コメントを修正', 'Edit comment') : t('コメントを追加', 'Add comment')}
          <textarea className="mt-1 w-full rounded border bg-background p-2" rows={4} maxLength={10000} value={comment}
            disabled={disabled || !!report} onChange={e => { setComment(e.target.value); onDirty(!!e.target.value.trim() || !!commentId) }} />
        </label>
        <div className="flex gap-2"><Button size="sm" disabled={disabled || !comment.trim() || !!report} onClick={saveComment}>{t('コメントを下書き保存', 'Save comment draft')}</Button>
          {(comment || commentId) && <Button size="sm" variant="outline" disabled={busy} onClick={reset}>{t('取消', 'Cancel')}</Button>}</div>
      </div>
    </div> : <p className="text-sm text-muted-foreground">{t('タスクを選択してください。', 'Select a task.')}</p>}
  </section>
}
