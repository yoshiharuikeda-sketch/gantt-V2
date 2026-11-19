import { appAccess } from '@/lib/app-members/access'
import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { changeOrganization, ORGANIZATION_KEY, readOrganization } from '@/lib/utils/dashboardOrganization'

export async function GET() {
  const { failure: appFailure } = await appAccess()
  if (appFailure) return appFailure
  const supabase = await createClient()
  const { data: { user }, error } = await supabase.auth.getUser()
  if (error || !user) return NextResponse.json({ error: 'ログインしてください。' }, { status: 401 })
  return NextResponse.json({ data: readOrganization(user.user_metadata[ORGANIZATION_KEY]) },
    { headers: { 'Cache-Control': 'no-store' } })
}

export async function PATCH(request: Request) {
  const { failure: appFailure } = await appAccess()
  if (appFailure) return appFailure
  const supabase = await createClient()
  const { data: { user }, error } = await supabase.auth.getUser()
  if (error || !user) return NextResponse.json({ error: 'ログインしてください。' }, { status: 401 })
  try {
    const input = await request.json()
    const { data: memberships, error: memberError } = await supabase.from('project_members').select('project_id').eq('user_id', user.id)
    if (memberError) throw new Error('プロジェクトを確認できませんでした。')
    const organization = changeOrganization(readOrganization(user.user_metadata[ORGANIZATION_KEY]), input,
      new Set((memberships ?? []).map(item => item.project_id)))
    const { error: saveError } = await supabase.auth.updateUser({ data: { [ORGANIZATION_KEY]: organization } })
    if (saveError) throw new Error('保存できませんでした。時間をおいて再度お試しください。')
    return NextResponse.json({ data: organization })
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : '保存できませんでした。',
      data: readOrganization(user.user_metadata[ORGANIZATION_KEY]) }, { status: 400 })
  }
}
