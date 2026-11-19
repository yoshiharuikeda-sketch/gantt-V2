import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { hashSecret, sameOrigin } from '@/lib/vendor/server'
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const db = await createClient()
  const { data: { user } } = await db.auth.getUser()
  if (!user) return NextResponse.json({ error: 'ログインしてください。' }, { status: 401 })
  try {
    const { token } = await req.json()
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) throw new Error('招待リンクが不正です。')
    const { data, error } = await db.rpc('accept_app_invitation', { p_token_hash: hashSecret(token) })
    if (error) return NextResponse.json({ error: error.message }, { status: 403 })
    const { data: pending } = await db.from('pending_invites').select('project_id, role').eq('email', (user.email || '').toLowerCase())
    for (const invite of pending || []) {
      await db.rpc('invite_member', { p_project_id: invite.project_id, p_email: user.email || '', p_role: invite.role })
    }
    return NextResponse.json({ data })
  } catch { return NextResponse.json({ error: '招待リンクを確認してください。' }, { status: 400 }) }
}
