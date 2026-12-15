import { NextRequest, NextResponse } from 'next/server'
import { Resend } from 'resend'
import { appAccess } from '@/lib/app-members/access'
import { hashSecret, secret, sameOrigin } from '@/lib/vendor/server'
import { normalizeInviteEmail } from '@/lib/utils/memberInvite'
import type { Json } from '@/types/database'

export async function GET() {
  const { db, failure } = await appAccess(true)
  if (failure) return failure
  const { data, error } = await db.rpc('manage_app_members', { p_action: 'list' })
  return error ? NextResponse.json({ error: error.message }, { status: 400 }) : NextResponse.json({ data }, { headers: { 'Cache-Control': 'no-store' } })
}
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const { db, failure } = await appAccess(true)
  if (failure) return failure
  try {
    const body = await req.json() as { action: string; email?: string; role?: string; status?: string; user_id?: string; id?: string; project_id?: string }
    if (!['invite', 'revoke', 'update', 'transfer', 'delete'].includes(body.action)) throw new Error('操作が不正です。')
    if (body.action === 'invite' && (!normalizeInviteEmail(body.email) || !['admin', 'member'].includes(body.role || ''))) throw new Error('メールアドレスとロールを確認してください。')
    if (body.action === 'delete' && typeof body.user_id !== 'string') throw new Error('削除対象を指定してください。')
    const token = secret()
    const payload: Json = body.action === 'invite' ? { email: body.email, role: body.role, token_hash: hashSecret(token) }
      : { id: body.id, user_id: body.user_id, role: body.role, status: body.status, project_id: body.project_id }
    const { data, error } = await db.rpc('manage_app_members', { p_action: body.action, p_data: payload })
    if (error) return NextResponse.json({ error: error.message }, { status: error.code === '42501' ? 403 : 400 })
    if (body.action !== 'invite') return NextResponse.json({ data })
    const url = `${process.env.APP_URL || req.nextUrl.origin}/join/${token}`
    let mailed = false
    const from = process.env.APP_MAIL_FROM || process.env.VENDOR_MAIL_FROM
    if (process.env.RESEND_API_KEY && from && body.email) {
      try {
        const sent = await new Resend(process.env.RESEND_API_KEY).emails.send({ from, to: body.email,
          subject: 'GanttV2 アプリへのご招待', text: `アプリに招待されました。招待先のメールアドレスで登録・ログインして参加してください。\n${url}\n\n有効期限は7日間です。プロジェクトへの参加は別途設定します。` })
        mailed = !sent.error
      } catch { mailed = false }
    }
    return NextResponse.json({ data, url, notice: mailed ? '招待メールを送信しました。' : 'メールは未送信です。招待リンクをコピーして案内してください。' }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : '入力内容を確認してください。' }, { status: 400 }) }
}
