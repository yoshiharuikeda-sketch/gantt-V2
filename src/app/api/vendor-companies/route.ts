import { appAccess } from '@/lib/app-members/access'
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { isRequestId } from '@/lib/utils/vendorUpdateRequest'
import { parseCompanyName, parseCompanyScope } from '@/lib/utils/projectVendorCompany'

export async function GET(request: NextRequest) {
  const { failure: appFailure } = await appAccess()
  if (appFailure) return appFailure
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'ログインしてください。' }, { status: 401 })
  const projectId = request.nextUrl.searchParams.get('projectId')
  if (!isRequestId(projectId)) return NextResponse.json({ error: 'プロジェクトを指定してください。' }, { status: 400 })
  const [companies, guestCompanies] = await Promise.all([
    supabase.from('project_vendor_companies').select('*').eq('project_id', projectId).order('name'),
    supabase.rpc('vendor_guest_company_ids', { p_project: projectId }),
  ])
  if (companies.error) return NextResponse.json({ error: '会社一覧を取得できませんでした。' }, { status: 500 })
  return NextResponse.json(
    { data: companies.data, guestCompanyIds: guestCompanies.error ? [] : (guestCompanies.data ?? []) },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}

async function save(request: NextRequest, create: boolean) {
  const { failure: appFailure } = await appAccess()
  if (appFailure) return appFailure
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'ログインしてください。' }, { status: 401 })
  let body: Record<string, unknown>
  let name: string | undefined
  let scope: string[] | null | undefined
  try {
    body = await request.json()
    if (!body || typeof body !== 'object' || !isRequestId(body.project_id) || (!create && !isRequestId(body.id))) throw new Error('会社とプロジェクトを指定してください。')
    if (create || body.name !== undefined) name = parseCompanyName(body.name)
    if (body.view_task_ids !== undefined) scope = parseCompanyScope(body.view_task_ids)
    if (!create && name === undefined && scope === undefined) throw new Error('変更内容を指定してください。')
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : '入力内容が不正です。' }, { status: 400 })
  }
  const projectId = body.project_id as string
  const { data: owner, error: ownerError } = await supabase.rpc('is_project_member', { p_project_id: projectId, p_user_id: user.id, p_roles: ['owner'] })
  if (ownerError) return NextResponse.json({ error: '権限を確認できませんでした。' }, { status: 500 })
  if (!owner) return NextResponse.json({ error: '会社の設定はオーナーのみ変更できます。' }, { status: 403 })
  const result = create
    ? await supabase.from('project_vendor_companies').insert({ project_id: projectId, name: name! }).select().single()
    : await supabase.from('project_vendor_companies').update({ ...(name !== undefined ? { name } : {}), ...(scope !== undefined ? { view_task_ids: scope } : {}) })
      .eq('id', body.id as string).eq('project_id', projectId).select().maybeSingle()
  if (result.error) return NextResponse.json({ error: result.error.code === '23505' ? '同じ会社名が登録されています。' : result.error.code === '22023' ? result.error.message : '会社の設定を保存できませんでした。' }, { status: result.error.code === '23505' ? 409 : 400 })
  if (!result.data) return NextResponse.json({ error: '会社が見つかりません。' }, { status: 404 })
  return NextResponse.json({ data: result.data }, { status: create ? 201 : 200 })
}

export async function POST(request: NextRequest) { return save(request, true) }
export async function PATCH(request: NextRequest) { return save(request, false) }

export async function DELETE(request: NextRequest) {
  const { failure: appFailure } = await appAccess()
  if (appFailure) return appFailure
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'ログインしてください。' }, { status: 401 })
  let body: Record<string, unknown>
  try {
    body = await request.json()
    if (!body || !isRequestId(body.project_id) || !isRequestId(body.id)) throw new Error()
  } catch { return NextResponse.json({ error: '会社とプロジェクトを指定してください。' }, { status: 400 }) }
  const projectId = body.project_id as string
  const { data: owner, error: ownerError } = await supabase.rpc('is_project_member', { p_project_id: projectId, p_user_id: user.id, p_roles: ['owner'] })
  if (ownerError) return NextResponse.json({ error: '権限を確認できませんでした。' }, { status: 500 })
  if (!owner) return NextResponse.json({ error: '会社の削除はオーナーのみ行えます。' }, { status: 403 })
  // Company DELETE is intentionally not granted to browser clients. Foreign keys
  // reject deletion while participants remain; the RPC cleans up task assignments and view scopes.
  const { data, error } = await supabase.rpc('delete_project_vendor_company', { p_project_id: projectId, p_company_id: body.id as string })
  if (error) return NextResponse.json({ error: error.code === '23503' ? '所属メンバー・有効な共有リンク・未移行参照がある会社は削除できません。' : '会社を削除できませんでした。' }, { status: error.code === '23503' ? 409 : 500 })
  if (!data) return NextResponse.json({ error: '会社が見つからないか削除できませんでした。' }, { status: 404 })
  return NextResponse.json({ data })
}
