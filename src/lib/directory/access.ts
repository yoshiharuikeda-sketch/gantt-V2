import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

export async function directoryAccess() {
  const db = await createClient()
  const { data: { user } } = await db.auth.getUser()
  if (!user) return { db, user, failure: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  const { data: staff, error } = await db.rpc('is_directory_staff', {})
  if (error) return { db, user, failure: NextResponse.json({ error: '共通台帳を準備中です。' }, { status: 503 }) }
  if (!staff) return { db, user, failure: NextResponse.json({ error: '社内メンバーのみ台帳を利用できます。' }, { status: 403 }) }
  return { db, user, failure: null }
}
