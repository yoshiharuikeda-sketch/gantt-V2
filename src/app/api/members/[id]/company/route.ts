import { appAccess } from '@/lib/app-members/access'
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { isRequestId } from '@/lib/utils/vendorUpdateRequest'
import { cleanupUnusedVendorCompany } from '@/lib/vendor/companyCleanupServer'

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { failure: appFailure } = await appAccess()
  if (appFailure) return appFailure
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'ログインしてください。' }, { status: 401 })
  let body: Record<string, unknown>
  try {
    body = await request.json()
    if (!body || typeof body !== 'object' || (body.company_id !== null && !isRequestId(body.company_id))) throw new Error()
  } catch { return NextResponse.json({ error: '所属会社を指定してください。' }, { status: 400 }) }
  const { id } = await params
  const { data: target, error: targetError } = await supabase.from('project_members').select('project_id, role, vendor_company_id').eq('id', id).maybeSingle()
  if (targetError) return NextResponse.json({ error: 'メンバーを確認できませんでした。' }, { status: 500 })
  if (!target) return NextResponse.json({ error: 'メンバーが見つかりません。' }, { status: 404 })
  const { data: owner, error: ownerError } = await supabase.rpc('is_project_member', { p_project_id: target.project_id, p_user_id: user.id, p_roles: ['owner'] })
  if (ownerError) return NextResponse.json({ error: '権限を確認できませんでした。' }, { status: 500 })
  if (!owner || target.role !== 'vendor') return NextResponse.json({ error: 'ベンダーの所属会社はオーナーのみ変更できます。' }, { status: 403 })
  const { data, error } = await supabase.from('project_members').update({ vendor_company_id: body.company_id as string | null }).eq('id', id).eq('project_id', target.project_id).select().maybeSingle()
  if (error) return NextResponse.json({ error: '所属会社を保存できませんでした。このプロジェクトの会社を選択してください。' }, { status: 400 })
  if (!data) return NextResponse.json({ error: 'メンバーが見つかりません。' }, { status: 404 })
  const deletedCompanyId = target.vendor_company_id && target.vendor_company_id !== body.company_id
    ? await cleanupUnusedVendorCompany(supabase, target.project_id, target.vendor_company_id)
    : null
  return NextResponse.json({ data, deletedCompanyId }, { headers: { 'Cache-Control': 'no-store' } })
}
