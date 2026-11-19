import { appMembershipState } from './state'
import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

export async function appAccess(admin = false) {
  const db = await createClient()
  const { data: { user } } = await db.auth.getUser()
  if (!user) return { db, user, failure: NextResponse.json({ error: 'ログインしてください。' }, { status: 401 }) }
  const state = await appMembershipState(db)
  const { data, error } = admin ? await db.rpc('is_app_admin', {}) : { data: state.active, error: state.error }
  if (error) return { db, user, failure: NextResponse.json({ error: 'アプリ参加情報を確認できません。' }, { status: 503 }) }
  if (!data) return { db, user, failure: NextResponse.json({ error: admin ? 'アプリ管理者のみ利用できます。' : 'アプリ未参加または利用停止中です。' }, { status: 403 }) }
  return { db, user, failure: null }
}
