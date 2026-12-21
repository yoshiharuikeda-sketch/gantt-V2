import { NextResponse } from 'next/server'
import { appAccess } from '@/lib/app-members/access'
import { sameOrigin } from '@/lib/vendor/server'
import { initialReviewEntry, nextReviewDraftDate, previousReviewEntries, readReviewEntries, validReviewDate } from '@/lib/utils/taskReviews'
import { getTasks } from '@/lib/repositories/taskRepository'
import { aggregateTaskStatuses } from '@/lib/utils/taskStatus'
import { hasTaskInput } from '@/lib/utils/taskRowWbs'
import { phaseProgressValue } from '@/lib/utils/phaseProgress'
import { japanDate } from '@/lib/utils/progressReporting'
import type { Json, Task, TaskReview } from '@/types'

type Context = { params: Promise<{ id: string }> }
const fail = (error: string, status: number) => NextResponse.json({ error }, { status })

function draftEntries(tasks: Task[], reviews: Pick<TaskReview, 'review_date' | 'entries'>[], date: string) {
  const previous = previousReviewEntries(reviews, date)
  const parents = new Set(tasks.map(task => task.parent_task_id))
  return Object.fromEntries(aggregateTaskStatuses(tasks)
    .filter(task => task.status !== 'completed' && (hasTaskInput(task) || parents.has(task.id)))
    .map(task => {
      const progress = parents.has(task.id) ? phaseProgressValue(tasks, task.id) ?? task.progress : task.progress
      return [task.id, initialReviewEntry({ ...task, progress }, previous[task.id])]
    }))
}

function reviewFailure(code?: string) {
  if (code === '23505') return fail('同じ日付のレビューが存在します。会議日を確認してください。', 409)
  if (code === '40001') return fail('他のユーザーが更新しました。再読込してください。', 409)
  if (code === '42501') return fail('編集権限がありません。', 403)
  return fail('保存に失敗しました。', 500)
}

async function access(context: Context, write: boolean) {
  const result = await appAccess()
  const { id } = await context.params
  if (result.failure || !result.user) return { ...result, id }
  const roles = write ? ['owner', 'editor'] : ['owner', 'editor', 'viewer']
  const { data, error } = await result.db.rpc('is_project_member', { p_project_id: id, p_user_id: result.user.id, p_roles: roles })
  return { ...result, id, failure: error || !data ? fail('アクセス権限がありません。', 403) : null }
}

export async function GET(_request: Request, context: Context) {
  const { db, id, failure } = await access(context, false)
  if (failure) return failure
  const [reviews, comments] = await Promise.all([
    db.from('task_reviews').select('*').eq('project_id', id).order('review_date', { ascending: false }),
    db.from('vendor_review_comments').select('id,review_id,task_id,author_name,company_name,comment,created_at,updated_at').eq('project_id', id).order('created_at', { ascending: false }),
  ])
  if (reviews.error || (comments.error && !['42P01', 'PGRST205'].includes(comments.error.code))) return fail('フォローアップを取得できません。DB移行をご確認ください。', 503)
  return NextResponse.json({ data: reviews.data, vendorComments: comments.data ?? [] }, { headers: { 'Cache-Control': 'no-store' } })
}

export async function POST(request: Request, context: Context) {
  if (!sameOrigin(request)) return fail('Forbidden', 403)
  const { db, id, failure } = await access(context, true)
  if (failure) return failure
  const body = await request.json().catch(() => null)
  const ensure = body?.action === 'ensure_draft'
  if (!ensure && !validReviewDate(body?.date)) return fail('会議日が不正です。', 400)
  try {
    const [tasks, history] = await Promise.all([
      getTasks(db, id),
      db.from('task_reviews').select('id,review_date,entries').eq('project_id', id).order('review_date', { ascending: false }),
    ])
    if (history.error) throw new Error(history.error.message)
    const date = ensure ? nextReviewDraftDate(history.data, japanDate()) : body.date
    const entries = draftEntries(tasks, history.data, date)
    if (ensure) {
      const { data, error } = await db.rpc('ensure_task_review_draft', { p_project_id: id, p_entries: entries })
      if (error) return reviewFailure(error.code)
      return NextResponse.json({ data })
    }
    const { data, error } = await db.from('task_reviews').insert({ project_id: id, review_date: body.date, entries }).select().single()
    if (error) return reviewFailure(error.code)
    return NextResponse.json({ data })
  } catch {
    return fail('前回の会議記録を引き継げませんでした。', 500)
  }
}

export async function PATCH(request: Request, context: Context) {
  if (!sameOrigin(request)) return fail('Forbidden', 403)
  const { db, id, failure } = await access(context, true)
  if (failure) return failure
  const body = await request.json().catch(() => null)
  if (!body || typeof body.id !== 'string' || !Number.isInteger(body.version) || typeof body.closed !== 'boolean') return fail('入力が不正です。', 400)
  let entries
  try { entries = readReviewEntries(body.entries as Json) } catch { return fail('記録の形式が不正です。', 400) }
  if (body.name !== undefined && (typeof body.name !== 'string' || body.name.length > 200)) return fail('会議名は200文字以内で入力してください。', 400)
  if (body.date !== undefined && !validReviewDate(body.date)) return fail('会議日が不正です。', 400)
  if (body.finalizeAndPrepare === true) {
    if (!body.closed || !validReviewDate(body.date)) return fail('会議日が不正です。', 400)
    try {
      const [tasks, history] = await Promise.all([
        getTasks(db, id),
        db.from('task_reviews').select('id,review_date,entries').eq('project_id', id).order('review_date', { ascending: false }),
      ])
      if (history.error) throw new Error(history.error.message)
      const prospective = [...history.data.filter(row => row.id !== body.id), { review_date: body.date, entries }]
      const nextEntries = draftEntries(tasks, prospective, nextReviewDraftDate(prospective, japanDate()))
      const { data, error } = await db.rpc('finalize_task_review_and_prepare', {
        p_project_id: id, p_review_id: body.id, p_version: body.version, p_review_date: body.date,
        p_entries: entries, p_next_entries: nextEntries,
        ...(body.name !== undefined ? { p_name: body.name.trim() } : {}),
      })
      if (error) return reviewFailure(error.code)
      return NextResponse.json(data)
    } catch {
      return fail('次回会議の下書きを作成できませんでした。', 500)
    }
  }
  const update = db.from('task_reviews').update({ entries, closed: body.closed, version: body.version + 1,
    ...(body.name !== undefined ? { name: body.name.trim() } : {}),
    ...(!body.closed && body.date !== undefined ? { review_date: body.date } : {}) })
    .eq('project_id', id).eq('id', body.id).eq('version', body.version)
  const { data, error } = await (body.closed ? update : update.eq('closed', false)).select().maybeSingle()
  if (error) return reviewFailure(error.code)
  if (!data) return fail('他のユーザーが更新しました。再読込してください。', 409)
  return NextResponse.json({ data })
}
