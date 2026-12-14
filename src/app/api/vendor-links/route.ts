import { appAccess } from '@/lib/app-members/access'
import { NextRequest, NextResponse } from 'next/server'
import { Resend } from 'resend'
import { createClient } from '@/lib/supabase/server'
import { guestFailure, hashSecret, secret, sameOrigin } from '@/lib/vendor/server'
import { cleanupUnusedVendorCompany } from '@/lib/vendor/companyCleanupServer'

export async function GET(req: NextRequest) {
  const { failure: appFailure } = await appAccess()
  if (appFailure) return appFailure
  const db = await createClient()
  const { data: { user } } = await db.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { data, error } = await db.rpc('manage_vendor_links', { p_project: req.nextUrl.searchParams.get('projectId') ?? '', p_action: req.nextUrl.searchParams.get('view') === 'history' ? 'history' : 'list' })
  return error ? guestFailure(error) : NextResponse.json({ data }, { headers: { 'Cache-Control': 'no-store' } })
}
export async function POST(req: NextRequest) {
  const { failure: appFailure } = await appAccess()
  if (appFailure) return appFailure
  if (!sameOrigin(req)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const db = await createClient()
  const { data: { user } } = await db.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const body = await req.json()
    if (!['issue', 'revoke', 'restore'].includes(body.action)) return NextResponse.json({ error: '操作が不正です。' }, { status: 400 })
    const token = secret()
    let previousCompanyId: string | null = null
    if (body.action === 'revoke' || body.action === 'issue') {
      const existing = await db.rpc('manage_vendor_links', { p_project: body.project_id, p_action: 'list' })
      if (!existing.error && Array.isArray(existing.data)) {
        const rows = existing.data as { id?: unknown; contact_id?: unknown; company_id?: unknown }[]
        const match = body.action === 'revoke'
          ? rows.find(row => row.id === body.id)
          : rows.find(row => row.contact_id === body.contact_id)
        if (typeof match?.company_id === 'string') previousCompanyId = match.company_id
      }
    }
    const { data, error } = await db.rpc('manage_vendor_links', { p_project: body.project_id, p_action: body.action,
      p_data: body.action === 'issue' ? { contact_id: body.contact_id, company_id: body.company_id, expires_at: body.expires_at, token_hash: hashSecret(token) } : { id: body.id } })
    if (error) return guestFailure(error)
    const deletedCompanyId =
      previousCompanyId && (body.action === 'revoke' || previousCompanyId !== body.company_id)
        ? await cleanupUnusedVendorCompany(db, body.project_id, previousCompanyId)
        : null
    if (body.action !== 'issue') return NextResponse.json({ data: {}, deletedCompanyId })
    const link = data as { email: string; name: string }
    const base = process.env.APP_URL || req.nextUrl.origin
    const url = `${base}/vendor/${token}`
    let mailed = false
    if (body.send_email && process.env.RESEND_API_KEY && process.env.VENDOR_MAIL_FROM) {
      try {
        const sent = await new Resend(process.env.RESEND_API_KEY).emails.send({ from: process.env.VENDOR_MAIL_FROM, to: link.email,
          subject: '工程表へのご招待', text: `${link.name} 様\n\n工程表を共有しました。以下のリンクから、このメールアドレスを入力してご利用ください。\n${url}\n\n利用終了: ${body.expires_at}\nリンクを転送すると、転送先の方も利用できる場合があります。` })
        mailed = !sent.error
      } catch { mailed = false }
    }
    return NextResponse.json({ url, mailed, deletedCompanyId, notice: body.send_email && !mailed ? 'リンクを発行しましたがメールは未送信です。URLをコピーして共有してください。' : 'リンクを発行しました。' }, { headers: { 'Cache-Control': 'no-store' } })
  } catch { return NextResponse.json({ error: '入力内容を確認してください。' }, { status: 400 }) }
}
