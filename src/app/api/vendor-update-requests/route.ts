import { appAccess } from '@/lib/app-members/access'
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { isRequestId, parseVendorUpdateRequest, parseVendorUpdateRequestDelete } from '@/lib/utils/vendorUpdateRequest'

function databaseFailure(error: { code: string; message: string }) {
  const status = error.code === '42501' ? 403 : error.code === '23505' ? 409 : error.code.startsWith('22') ? 400 : 500
  return NextResponse.json({ error: status === 500 ? '更新リクエストの処理に失敗しました。' : error.message }, { status })
}

export async function GET(req: NextRequest) {
  const { failure: appFailure } = await appAccess()
  if (appFailure) return appFailure
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const projectId = req.nextUrl.searchParams.get('projectId')
  if (!isRequestId(projectId)) return NextResponse.json({ error: 'プロジェクトを指定してください。' }, { status: 400 })
  const { data: member, error: memberError } = await supabase.rpc('is_project_member', {
    p_project_id: projectId, p_user_id: user.id, p_roles: ['owner', 'editor', 'vendor'],
  })
  if (memberError) return databaseFailure(memberError)
  if (!member) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const [requests, recipients, companies, membership, guestCompanies] = await Promise.all([
    supabase.from('vendor_update_requests').select('*').eq('project_id', projectId).order('created_at', { ascending: false }),
    supabase.from('vendor_update_recipients').select('*').eq('project_id', projectId),
    supabase.from('project_vendor_companies').select('*').eq('project_id', projectId),
    supabase.from('project_members').select('vendor_company_id').eq('project_id', projectId).eq('user_id', user.id).maybeSingle(),
    supabase.rpc('vendor_guest_company_ids', { p_project: projectId }),
  ])
  if (requests.error) return databaseFailure(requests.error)
  if (recipients.error) return databaseFailure(recipients.error)
  if (companies.error) return databaseFailure(companies.error)
  if (membership.error) return databaseFailure(membership.error)
  return NextResponse.json({ guestCompanyIds: guestCompanies.data ?? [], companies: companies.data, companyId: membership.data?.vendor_company_id ?? null, data: requests.data.map(request => ({ ...request,
    recipients: recipients.data.filter(recipient => recipient.request_id === request.id),
  })) }, { headers: { 'Cache-Control': 'no-store' } })
}

export async function POST(req: NextRequest) {
  const { failure: appFailure } = await appAccess()
  if (appFailure) return appFailure
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  let input: ReturnType<typeof parseVendorUpdateRequest>
  try { input = parseVendorUpdateRequest(await req.json()) }
  catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : '入力内容が不正です。' }, { status: 400 }) }
  const { data, error } = await supabase.rpc('create_vendor_update_request', {
    p_project_id: input.projectId, p_name: input.name, p_company_ids: input.companyIds,
    p_message: input.message, p_due_date: input.dueDate,
  })
  if (error) return databaseFailure(error)
  return NextResponse.json({ data: { id: data } }, { status: 201 })
}

export async function PATCH(req: NextRequest) {
  const { failure: appFailure } = await appAccess()
  if (appFailure) return appFailure
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  let body: unknown
  try { body = await req.json() } catch { return NextResponse.json({ error: '入力内容が不正です。' }, { status: 400 }) }
  if (!body || typeof body !== 'object' || !('id' in body) || !isRequestId(body.id)
    || !('action' in body) || (body.action !== 'complete' && body.action !== 'cancel')) {
    return NextResponse.json({ error: '操作が不正です。' }, { status: 400 })
  }
  const { error } = await supabase.rpc('finish_vendor_update_request', { p_recipient_id: body.id, p_action: body.action })
  if (error) return databaseFailure(error)
  return NextResponse.json({ data: null })
}

export async function DELETE(req: NextRequest) {
  const { failure: appFailure } = await appAccess()
  if (appFailure) return appFailure
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  let input: ReturnType<typeof parseVendorUpdateRequestDelete>
  try { input = parseVendorUpdateRequestDelete(await req.json()) }
  catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : '入力内容が不正です。' }, { status: 400 }) }
  const { data: isOwner, error: ownerError } = await supabase.rpc('is_project_member', {
    p_project_id: input.projectId, p_user_id: user.id, p_roles: ['owner'],
  })
  if (ownerError) return databaseFailure(ownerError)
  if (!isOwner) return NextResponse.json({ error: '更新依頼履歴の削除はオーナーのみ行えます。' }, { status: 403 })
  const { data, error } = await supabase.rpc('delete_vendor_update_requests', {
    p_project_id: input.projectId,
    p_request_ids: input.requestIds,
  })
  if (error) return databaseFailure(error)
  return NextResponse.json({ deletedCount: data ?? 0 })
}
