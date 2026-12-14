import { validProgressReviewDays } from '@/lib/utils/progressReporting'
import { appAccess } from '@/lib/app-members/access'
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { failure: appFailure } = await appAccess()
  if (appFailure) return appFailure
  const supabase = await createClient()
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError || !user) return NextResponse.json({ error: 'ログインしてください。' }, { status: 401 })
  const { id } = await params
  const { data, error } = await supabase.rpc('delete_owned_project', { p_project_id: id })
  if (error) {
    return NextResponse.json({ error: error.code === '42501'
      ? '削除する権限がないか、プロジェクトが見つかりません。'
      : 'プロジェクトを削除できませんでした。時間をおいて再度お試しください。' },
    { status: error.code === '42501' ? 403 : 500 })
  }
  if (data !== id) return NextResponse.json({ error: 'プロジェクトを削除できませんでした。' }, { status: 500 })
  return NextResponse.json({ data: { id } })
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { failure: appFailure } = await appAccess()
  if (appFailure) return appFailure
  const supabase = await createClient()
  const { data: { user }, error: authError } = await supabase.auth.getUser()

  if (authError || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { id } = await params

  const { data: isOwnerOrEditor } = await supabase.rpc('is_project_member', {
    p_project_id: id,
    p_user_id: user.id,
    p_roles: ['owner', 'editor'],
  })

  if (!isOwnerOrEditor) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  try {
    const body = await req.json() as {
      progress_review_days?: number | null
      name?: string
      description?: string
      color?: string
      client_name?: string
      project_number?: string
      start_date?: string | null
      end_date?: string | null
    }

    if (body.progress_review_days !== undefined && !validProgressReviewDays(body.progress_review_days)) return NextResponse.json({ error: '再確認日数は1〜3650日、または無効を指定してください。' }, { status: 400 })

    if (body.name !== undefined && !body.name.trim()) {
      return NextResponse.json({ error: 'name is required' }, { status: 400 })
    }

    const allowed = ['progress_review_days', 'name', 'description', 'color', 'client_name', 'project_number', 'start_date', 'end_date']
    const updates = Object.fromEntries(Object.entries(body).filter(([key]) => allowed.includes(key))) as typeof body
    const { data, error } = await supabase
      .from('projects')
      .update(updates)
      .eq('id', id)
      .select()
      .maybeSingle()

    if (error) throw new Error(error.message)
    if (!data) return NextResponse.json({ error: '保存する権限がないか、プロジェクトが見つかりません。' }, { status: 403 })

    return NextResponse.json({ data })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
