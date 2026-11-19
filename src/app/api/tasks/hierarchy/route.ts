import { appAccess } from '@/lib/app-members/access'
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import type { Json } from '@/types/database'

export async function POST(req: NextRequest) {
  const { failure: appFailure } = await appAccess()
  if (appFailure) return appFailure
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const body = await req.json()
    if (typeof body.projectId !== 'string' || !Array.isArray(body.positions) || !Array.isArray(body.versions)) {
      return NextResponse.json({ error: '階層変更のデータが不正です。' }, { status: 400 })
    }
    const { data, error } = await supabase.rpc('apply_task_hierarchy', {
      p_project_id: body.projectId,
      p_positions: body.positions as Json,
      p_versions: body.versions as Json,
    })
    if (error) {
      const conflict = error.message.includes('CONFLICT')
      return NextResponse.json({ error: conflict ? '他の更新が入りました。画面を再読み込みしてやり直してください。' : error.message },
        { status: conflict ? 409 : error.code === '42501' ? 403 : 400 })
    }
    return NextResponse.json({ data })
  } catch {
    return NextResponse.json({ error: '階層変更のデータを読み取れませんでした。' }, { status: 400 })
  }
}
