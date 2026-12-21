import { NextResponse } from 'next/server'
import { appAccess } from '@/lib/app-members/access'
import { sameOrigin } from '@/lib/vendor/server'
import { readReviewEntries, validReviewDate } from '@/lib/utils/taskReviews'
import type { Json } from '@/types'

type Context = { params: Promise<{ id: string }> }
const fail = (error: string, status: number) => NextResponse.json({ error }, { status })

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
  const { data, error } = await db.from('task_reviews').select('*').eq('project_id', id).order('review_date', { ascending: false })
  if (error) return fail('タスクレビューを取得できません。DB移行をご確認ください。', 503)
  return NextResponse.json({ data }, { headers: { 'Cache-Control': 'no-store' } })
}

export async function POST(request: Request, context: Context) {
  if (!sameOrigin(request)) return fail('Forbidden', 403)
  const { db, id, failure } = await access(context, true)
  if (failure) return failure
  const body = await request.json().catch(() => null)
  if (!validReviewDate(body?.date)) return fail('会議日が不正です。', 400)
  const { data, error } = await db.from('task_reviews').insert({ project_id: id, review_date: body.date }).select().single()
  if (error) return fail(error.code === '23505' ? '同じ日付のレビューが存在します。' : 'レビュー作成に失敗しました。', error.code === '23505' ? 409 : 500)
  return NextResponse.json({ data })
}

export async function PATCH(request: Request, context: Context) {
  if (!sameOrigin(request)) return fail('Forbidden', 403)
  const { db, id, failure } = await access(context, true)
  if (failure) return failure
  const body = await request.json().catch(() => null)
  if (!body || typeof body.id !== 'string' || !Number.isInteger(body.version) || typeof body.closed !== 'boolean') return fail('入力が不正です。', 400)
  let entries
  try { entries = readReviewEntries(body.entries as Json) } catch { return fail('記録の形式が不正です。', 400) }
  const { data, error } = await db.from('task_reviews').update({ entries, closed: body.closed, version: body.version + 1 })
    .eq('project_id', id).eq('id', body.id).eq('version', body.version).eq('closed', false).select().maybeSingle()
  if (error) return fail('保存に失敗しました。', 500)
  if (!data) return fail('他のユーザーが更新しました。再読込してください。', 409)
  return NextResponse.json({ data })
}
