import { NextResponse } from 'next/server'
import { appAccess } from '@/lib/app-members/access'
import { sameOrigin } from '@/lib/vendor/server'
import { isMaterialUuid, readDriveMaterials } from '@/lib/utils/driveMaterials'
import type { ProjectDriveMaterial } from '@/types/database'

type Context = { params: Promise<{ id: string }> }
const headers = { 'Cache-Control': 'no-store' }

function fail(error: string, status: number) {
  return NextResponse.json({ error }, { status, headers })
}

function dbFailure(code?: string) {
  if (code === '42P01' || code === 'PGRST205') return fail('関連資料機能のDB移行が必要です。', 503)
  if (code === '42501' || code === '23503') return fail('関連資料を操作する権限がありません。', 403)
  return fail('関連資料の処理に失敗しました。', 500)
}

async function access(request: Request, context: Context, write: boolean) {
  const result = await appAccess()
  const { id } = await context.params
  const taskId = new URL(request.url).searchParams.get('taskId')
  const scope = { id, taskId }
  if (result.failure || !result.user) return { ...result, ...scope }
  if (!isMaterialUuid(id) || (taskId !== null && !isMaterialUuid(taskId))) {
    return { ...result, ...scope, failure: fail('対象が不正です。', 400) }
  }

  const roles = write ? ['owner', 'editor'] : taskId === null ? ['owner', 'editor', 'viewer'] : undefined
  const { data: member, error } = await result.db.rpc('is_project_member', { p_project_id: id, p_user_id: result.user.id, p_roles: roles })
  if (error || !member) return { ...result, ...scope, failure: fail('関連資料にアクセスする権限がありません。', error ? 500 : 403) }

  if (taskId !== null) {
    const { data: task, error: taskError } = await result.db.from('tasks').select('id').eq('project_id', id).eq('id', taskId).maybeSingle()
    if (taskError || !task) return { ...result, ...scope, failure: fail('対象タスクにアクセスできません。', taskError ? 500 : 404) }
  }
  return { ...result, ...scope }
}

export async function GET(request: Request, context: Context) {
  const { db, id, taskId, failure } = await access(request, context, false)
  if (failure) return failure
  const materials: ProjectDriveMaterial[] = []
  const pageSize = 200
  for (let offset = 0; ; offset += pageSize) {
    const query = db.from('project_drive_materials').select('*').eq('project_id', id)
    const { data, error } = await (taskId === null ? query.is('task_id', null) : query.eq('task_id', taskId))
      .order('created_at').order('id').range(offset, offset + pageSize - 1)
    if (error) return dbFailure(error.code)
    materials.push(...data)
    if (data.length < pageSize) break
  }
  return NextResponse.json({ data: materials }, { headers })
}

export async function POST(request: Request, context: Context) {
  if (!sameOrigin(request)) return fail('Forbidden', 403)
  const { db, id, taskId, failure } = await access(request, context, true)
  if (failure) return failure
  let materials
  try {
    const raw = await request.text()
    if (raw.length > 64_000) throw new Error('Too large')
    const body = JSON.parse(raw)
    materials = readDriveMaterials(body?.materials)
  } catch {
    return fail('関連資料の形式が不正です。', 400)
  }

  const rows = materials.map(item => ({ ...item, project_id: id, task_id: taskId }))
  const { error } = await db.from('project_drive_materials').upsert(rows, {
    onConflict: 'project_id,task_id,file_id', ignoreDuplicates: true,
  })
  if (error) return dbFailure(error.code)
  return NextResponse.json({ ok: true }, { headers })
}

export async function DELETE(request: Request, context: Context) {
  if (!sameOrigin(request)) return fail('Forbidden', 403)
  const { db, id, taskId, failure } = await access(request, context, true)
  if (failure) return failure
  const materialId = new URL(request.url).searchParams.get('materialId')
  if (!isMaterialUuid(materialId)) return fail('対象が不正です。', 400)
  const query = db.from('project_drive_materials').delete().eq('id', materialId).eq('project_id', id)
  const { error } = await (taskId === null ? query.is('task_id', null) : query.eq('task_id', taskId))
  if (error) return dbFailure(error.code)
  return NextResponse.json({ ok: true }, { headers })
}
