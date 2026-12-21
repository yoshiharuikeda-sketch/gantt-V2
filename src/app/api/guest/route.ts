import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { guestCookie, guestFailure, hashSecret, sameOrigin, secret } from '@/lib/vendor/server'
import { normalizeProgressReport } from '@/lib/utils/progressReporting'
import type { GuestData } from '@/lib/vendor/types'
import type { Json } from '@/types/database'

export async function GET(req: NextRequest) {
  const session = req.cookies.get(guestCookie)?.value
  if (!session) return NextResponse.json({ error: 'リンクからメールアドレスを入力してください。' }, { status: 401 })
  const { data, error } = await createAdminClient().rpc('vendor_guest_draft_action', { p_session_hash: hashSecret(session), p_action: 'read', p_data: { link_hash: hashSecret(req.headers.get('x-vendor-link') ?? '') } })
  if (error) return guestFailure(error)
  const guest = data as unknown as GuestData
  // Only enrich recipient IDs already authorized by the guest RPC.
  if (guest.requests.length) {
    const result = await createAdminClient().from('vendor_update_recipients').select('id,responded_at').in('id', guest.requests.map(request => request.id))
    if (result.error) return guestFailure(result.error)
    const dates = new Map(result.data.map(recipient => [recipient.id, recipient.responded_at]))
    guest.requests = guest.requests.map(request => ({ ...request, responded_at: dates.get(request.id) ?? null }))
  }
  return NextResponse.json({ data: guest }, { headers: { 'Cache-Control': 'no-store' } })
}
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  try {
    const body = await req.json()
    if (body.action === 'open') {
      if (typeof body.token !== 'string' || !/^[a-f0-9]{64}$/.test(body.token) || typeof body.email !== 'string' || body.email.length > 254) return NextResponse.json({ error: 'リンクとメールアドレスを確認してください。' }, { status: 400 })
      const session = secret()
      const { data, error } = await createAdminClient().rpc('open_vendor_guest', { p_link_hash: hashSecret(body.token), p_email: body.email, p_session_hash: hashSecret(session) })
      if (error) return guestFailure(error)
      const expiry = data as { expires_at: string }
      const response = NextResponse.json({ data: {} }, { headers: { 'Cache-Control': 'no-store' } })
      response.cookies.set(guestCookie, session, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', path: '/api/guest', expires: new Date(expiry.expires_at) })
      return response
    }
    if (body.action === 'logout') {
      const session = req.cookies.get(guestCookie)?.value
      if (session) await createAdminClient().rpc('vendor_guest_action', { p_session_hash: hashSecret(session), p_action: 'logout', p_data: { link_hash: hashSecret(req.headers.get('x-vendor-link') ?? '') } })
      const response = NextResponse.json({ data: {} })
      response.cookies.set(guestCookie, '', { path: '/api/guest', maxAge: 0 })
      return response
    }
    const session = req.cookies.get(guestCookie)?.value
    if (!session) return NextResponse.json({ error: 'リンクから入り直してください。' }, { status: 401 })
    if (!['create', 'update', 'move', 'delete', 'complete', 'restore', 'review_comment', 'confirm', 'discard'].includes(body.action) || !Number.isInteger(body.version) || body.version < 0) return NextResponse.json({ error: '操作が不正です。' }, { status: 400 })
    if (body.action === 'update') {
      const current = await createAdminClient().rpc('vendor_guest_draft_action', { p_session_hash: hashSecret(session), p_action: 'read', p_data: { link_hash: hashSecret(req.headers.get('x-vendor-link') ?? '') } })
      if (current.error) return guestFailure(current.error)
      const task = (current.data as unknown as GuestData).tasks.find(task => task.id === body.data?.id)
      if (!task) return NextResponse.json({ error: '担当範囲外です。' }, { status: 403 })
      body.data = normalizeProgressReport(task, body.data)
    }
    const linkHash = hashSecret(req.headers.get('x-vendor-link') ?? '')
    const command = ['confirm', 'discard', 'complete'].includes(body.action) ? body.action : 'stage'
    const payload = command === 'stage'
      ? { kind: body.action, payload: body.data as Json, version: body.version, link_hash: linkHash }
      : { ...(body.data as Record<string, Json>), version: body.version, link_hash: linkHash }
    const { data, error } = await createAdminClient().rpc('vendor_guest_draft_action', { p_session_hash: hashSecret(session), p_action: command, p_data: payload })
    return error ? guestFailure(error) : NextResponse.json({ data }, { headers: { 'Cache-Control': 'no-store' } })
  } catch { return NextResponse.json({ error: '入力内容を確認してください。' }, { status: 400 }) }
}
