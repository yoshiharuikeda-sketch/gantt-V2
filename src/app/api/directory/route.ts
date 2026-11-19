import { appMembershipState } from '@/lib/app-members/state'
import { NextRequest, NextResponse } from 'next/server'
import { directoryAccess } from '@/lib/directory/access'
import { normalizeDirectoryInput } from '@/lib/utils/directoryCsv'

function saveError(error: { code: string; message: string }) {
  return NextResponse.json({ error: error.code === '23505' ? '同じメールアドレスが登録されています。' : error.code === '42501' || error.code === '22023' ? error.message : '保存できませんでした。入力内容を確認してください。' }, { status: error.code === '42501' ? 403 : 400 })
}

export async function GET() {
  const { db, failure } = await directoryAccess()
  if (failure) return failure
  const membership = await appMembershipState(db)
  if (membership.error) return NextResponse.json({ error: 'アプリ参加情報を取得できません。' }, { status: 503 })
  const { data: people, error: peopleError } = membership.legacy ? { data: [], error: null } : await db.rpc('app_people', {})
  if (peopleError) return NextResponse.json({ error: 'アプリ参加情報を取得できません。' }, { status: 503 })
  const { error: fieldError } = await db.from('member_directory').select('name_kana,employee_number,employee_category,primary_department').limit(0)
  if (fieldError && !['42703', 'PGRST204'].includes(fieldError.code)) return NextResponse.json({ error: '台帳の項目を確認できません。' }, { status: 503 })
  const { data, error } = await db.from('member_directory').select('*').order('name').limit(10000)
  return error ? NextResponse.json({ error: '共通台帳を取得できませんでした。' }, { status: 500 })
    : NextResponse.json({ data, people, employeeFieldsAvailable: !fieldError, membershipReady: !membership.legacy }, { headers: { 'Cache-Control': 'no-store' } })
}

export async function POST(req: NextRequest) {
  const { db, failure } = await directoryAccess()
  if (failure) return failure
  try {
    const body = await req.json()
    if (body.action === 'import') {
      if (!Array.isArray(body.rows) || !body.rows.length || body.rows.length > 1000 || !['update', 'skip'].includes(body.duplicates)) throw new Error('取り込み内容を確認してください。')
      const rows = body.rows.map((row: unknown) => normalizeDirectoryInput(row))
      if (new Set(rows.map((row: { email: string }) => row.email)).size !== rows.length) throw new Error('CSV内にメールアドレスの重複があります。')
      const { data, error } = await db.rpc('import_member_directory', { p_rows: rows, p_duplicates: body.duplicates })
      return error ? saveError(error) : NextResponse.json(data)
    }
    const { data, error } = await db.rpc('save_member_directory', { p_data: normalizeDirectoryInput(body) })
    return error ? saveError(error) : NextResponse.json({ data })
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : '入力を確認してください。' }, { status: 400 }) }
}

export async function PATCH(req: NextRequest) {
  const { db, failure } = await directoryAccess()
  if (failure) return failure
  try {
    const body = await req.json()
    if (typeof body.id !== 'string') throw new Error('連絡先を指定してください。')
    const updates = typeof body.active === 'boolean' ? { active: body.active } : normalizeDirectoryInput(body)
    const { data, error } = await db.rpc('save_member_directory', { p_data: { id: body.id, ...updates } })
    return error ? saveError(error) : NextResponse.json({ data })
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : '入力を確認してください。' }, { status: 400 }) }
}
