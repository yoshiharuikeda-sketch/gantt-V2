import { appAccess } from '@/lib/app-members/access'
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getTasks, createTask, createTasks, updateTask, deleteTask, getTaskMutationVersions } from '@/lib/repositories/taskRepository'
import { readTaskCustomFields } from '@/lib/utils/customColumns'
import type { Database } from '@/types/database'

type TaskInsert = Database['public']['Tables']['tasks']['Insert'] & { id?: string }
type TaskUpdate = Database['public']['Tables']['tasks']['Update']

function failure(err: unknown) {
  const detail = err instanceof Error ? err.message : '保存に失敗しました。'
  const message = detail.includes('is_side_task') && /column|schema cache/i.test(detail)
    ? 'サイドタスクの保存にはDB移行の適用が必要です。入力内容は保持されています。'
    : detail.includes('custom_fields') && /column|schema cache/i.test(detail)
      ? '任意列の値の保存にはDB移行の適用が必要です。入力内容は保持されています。'
      : detail.includes('duration_mode') && /column|schema cache/i.test(detail)
        ? '期間固定モードの保存にはDB移行の適用が必要です。入力内容は保持されています。'
        : detail
  return NextResponse.json({ error: message }, { status: message === 'CONFLICT' ? 409 : 400 })
}

export async function GET(req: NextRequest) {
  const { failure: appFailure } = await appAccess()
  if (appFailure) return appFailure
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const projectId = req.nextUrl.searchParams.get('projectId')
  if (!projectId) return NextResponse.json({ error: 'projectId is required' }, { status: 400 })
  const { data: member } = await supabase.rpc('is_project_member', {
    p_project_id: projectId, p_user_id: user.id,
    p_roles: ['owner', 'editor', 'viewer', 'limited_viewer', 'vendor'],
  })
  if (!member) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  try { return NextResponse.json({ data: await getTasks(supabase, projectId) }) }
  catch (err) { return failure(err) }
}

// Writes use the user's session: RLS checks the latest phase assignment.
// The database trigger additionally protects assignment and hierarchy fields.
export async function POST(req: NextRequest) {
  const { failure: appFailure } = await appAccess()
  if (appFailure) return appFailure
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const input = await req.json() as TaskInsert | { tasks: TaskInsert[] }
    const bulk = 'tasks' in input
    const rows = bulk ? input.tasks : [input]
    if (!Array.isArray(rows) || !rows.length || rows.length > 500 || rows.some(row => !row || !row.project_id || row.project_id !== rows[0].project_id)) {
      return NextResponse.json({ error: '同じプロジェクトのタスクを1〜500行指定してください。' }, { status: 400 })
    }
    const values = rows.map(body => {
      const data: TaskInsert = {
        assignee_id: body.assignee_id ?? null, vendor_id: body.vendor_id ?? null,
        assigned_company_id: body.assigned_company_id ?? null,
        is_side_task: body.is_side_task,
        project_id: body.project_id, name: body.name ?? '',
        parent_task_id: body.parent_task_id ?? null, phase_id: body.phase_id ?? null,
        description: body.description, start_date: body.start_date, end_date: body.end_date, duration_mode: body.duration_mode,
        status: body.status, progress: body.progress, delay_days: body.delay_days, progress_reported_at: body.progress_reported_at, display_order: body.display_order,
        dependencies: body.dependencies ?? [], updated_by: user.id,
      }
      if ('custom_fields' in body && body.custom_fields !== undefined) {
        const customFields = readTaskCustomFields(body.custom_fields)
        if (Object.keys(customFields).length > 0) data.custom_fields = customFields
      }
      if (body.id) data.id = body.id
      return data
    })
    const data = bulk ? await createTasks(supabase, values) : await createTask(supabase, values[0])
    const versions = await getTaskMutationVersions(supabase, Array.isArray(data) ? data : [data])
    return NextResponse.json({ data, versions }, { status: 201 })
  } catch (err) { return failure(err) }
}

export async function PATCH(req: NextRequest) {
  const { failure: appFailure } = await appAccess()
  if (appFailure) return appFailure
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const body = await req.json() as TaskUpdate & { id: string; version: number }
    if (!body.id || !Number.isInteger(body.version)) return NextResponse.json({ error: 'id and version are required' }, { status: 400 })
    if ('parent_task_id' in body) return NextResponse.json({ error: '階層は階層変更操作から更新してください。' }, { status: 400 })
    const allowed = ['is_side_task', 'name', 'description', 'start_date', 'end_date', 'duration_mode', 'progress', 'delay_days', 'progress_reported_at', 'custom_fields', 'status', 'assignee_id', 'assigned_company_id', 'vendor_id', 'phase_id', 'dependencies', 'display_order']
    const updates = Object.fromEntries(Object.entries(body).filter(([key]) => allowed.includes(key))) as TaskUpdate
    if ('custom_fields' in updates) updates.custom_fields = readTaskCustomFields(updates.custom_fields)
    const data = await updateTask(supabase, body.id, { ...updates, updated_by: user.id }, body.version)
    const versions = await getTaskMutationVersions(supabase, [data])
    return NextResponse.json({ data, versions })
  } catch (err) { return failure(err) }
}

export async function DELETE(req: NextRequest) {
  const { failure: appFailure } = await appAccess()
  if (appFailure) return appFailure
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const id = req.nextUrl.searchParams.get('id')
  if (!id) return NextResponse.json({ error: 'id is required' }, { status: 400 })
  const versionParam = req.nextUrl.searchParams.get('version')
  const version = versionParam === null ? undefined : Number(versionParam)
  if (version !== undefined && (!Number.isInteger(version) || version < 1)) return NextResponse.json({ error: 'Invalid version' }, { status: 400 })
  try {
    const { data: task, error } = await supabase.from('tasks').select('id,parent_task_id').eq('id', id).maybeSingle()
    if (error) throw new Error(error.message)
    await deleteTask(supabase, id, version)
    const versions = await getTaskMutationVersions(supabase, task ? [task] : [])
    return NextResponse.json({ data: null, versions })
  } catch (err) { return failure(err) }
}
