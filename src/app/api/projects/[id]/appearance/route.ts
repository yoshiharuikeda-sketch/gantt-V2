import { NextResponse } from 'next/server'
import { appAccess } from '@/lib/app-members/access'
import { sameOrigin } from '@/lib/vendor/server'
import { readBarPreferences } from '@/lib/utils/barAppearance'
import type { Json } from '@/types/database'

type Context = { params: Promise<{ id: string }> }
const headers = { 'Cache-Control': 'no-store' }

async function access(context: Context, write: boolean) {
  const result = await appAccess()
  if (result.failure || !result.user) return { ...result, id: '' }
  const { id } = await context.params
  const { data, error } = await result.db.rpc('is_project_member', {
    p_project_id: id, p_user_id: result.user.id, p_roles: write ? ['owner', 'editor'] : undefined,
  })
  return { ...result, id, failure: error || !data
    ? NextResponse.json({ error: '表示設定にアクセスする権限がありません。' }, { status: error ? 500 : 403, headers }) : null }
}

export async function GET(_request: Request, context: Context) {
  const { db, id, failure } = await access(context, false)
  if (failure) return failure
  const { data, error } = await db.from('project_appearance').select('preferences, version').eq('project_id', id).maybeSingle()
  if (error) return NextResponse.json({ error: '表示設定を読み込めませんでした。DB移行030の適用状況を確認してください。' }, { status: 500, headers })
  return NextResponse.json({ data }, { headers })
}

export async function PUT(request: Request, context: Context) {
  if (!sameOrigin(request)) return NextResponse.json({ error: 'Forbidden' }, { status: 403, headers })
  const { db, id, failure } = await access(context, true)
  if (failure) return failure
  let body: { preferences?: unknown; version?: unknown }
  try {
    const raw = await request.text()
    if (raw.length > 1_000_000) throw new Error('Too large')
    body = JSON.parse(raw)
    if (!body || !Number.isSafeInteger(body.version) || typeof body.version !== 'number' || body.version < 0 ||
      body.version >= 2147483647 || !body.preferences || typeof body.preferences !== 'object' || Array.isArray(body.preferences)) throw new Error('Invalid')
  } catch {
    return NextResponse.json({ error: '表示設定の形式を確認してください。' }, { status: 400, headers })
  }
  const version = body.version as number
  const preferences = JSON.parse(JSON.stringify(readBarPreferences(body.preferences))) as Json
  const table = db.from('project_appearance')
  const { data, error } = version === 0
    ? await table.insert({ project_id: id, preferences, version: 1 }).select('preferences, version').single()
    : await table.update({ preferences, version: version + 1 }).eq('project_id', id).eq('version', version).select('preferences, version').maybeSingle()
  if (error?.code === '23505' || !error && !data) return NextResponse.json({ error: '他の利用者が表示設定を更新しました。再読み込みしてから変更してください。' }, { status: 409, headers })
  if (error) return NextResponse.json({ error: '表示設定を保存できませんでした。' }, { status: 500, headers })
  return NextResponse.json({ data }, { headers })
}
