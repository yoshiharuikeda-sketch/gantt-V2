import { normalizeProgressReport } from '../utils/progressReporting.ts'
import { sideTaskInput } from '../utils/sideTasks.ts'
import { isDelayDays } from '../utils/delayDays.ts'
import { readTaskCustomFields } from '../utils/customColumns.ts'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'
import type { Task, Phase } from '@/types'

type TypedSupabaseClient = SupabaseClient<Database>

export async function getTasks(
  supabase: TypedSupabaseClient,
  projectId: string
): Promise<Task[]> {
  const { data, error } = await supabase
    .from('tasks')
    .select('*')
    .eq('project_id', projectId)
    .order('display_order', { ascending: true })

  if (error) throw new Error(error.message)
  return withVendorAccess(supabase, projectId, (data ?? []) as Task[])
}

async function withVendorAccess(supabase: TypedSupabaseClient, projectId: string, tasks: Task[]): Promise<Task[]> {
  const { data: { user } } = await supabase.auth.getUser()
  if (user) {
    const { data: member, error: memberError } = await supabase.from('project_members').select('*')
      .eq('project_id', projectId).eq('user_id', user.id).maybeSingle()
    if (memberError) throw new Error(memberError.message)
    if (member?.role === 'vendor') {
      const { data: access, error: accessError } = await supabase.rpc('vendor_task_access', { p_project_id: projectId })
      if (accessError) throw new Error(accessError.message)
      const byId = new Map((access ?? []).map(item => [item.id, item]))
      return tasks.filter(task => byId.has(task.id)).map(task => ({ ...task,
        access: { user_id: user.id, edit: byId.get(task.id)!.edit, create: byId.get(task.id)!.create, scope: byId.get(task.id)!.scope },
      }))
    }
  }
  return tasks
}

// Triggers can update ancestor versions even when only a child was submitted.
export async function getTaskMutationVersions(
  supabase: TypedSupabaseClient,
  seeds: { id: string; parent_task_id: string | null }[],
): Promise<{ id: string; version: number }[]> {
  const visited = new Set<string>()
  const versions = new Map<string, number>()
  let ids = seeds.flatMap(task => task.parent_task_id ? [task.id, task.parent_task_id] : [task.id])
  while (ids.length) {
    ids = [...new Set(ids)].filter(id => !visited.has(id))
    if (!ids.length) break
    ids.forEach(id => visited.add(id))
    const { data, error } = await supabase.from('tasks').select('id,parent_task_id,version').in('id', ids)
    if (error) throw new Error(error.message)
    ids = []
    for (const task of data ?? []) {
      versions.set(task.id, task.version)
      if (task.parent_task_id) ids.push(task.parent_task_id)
    }
  }
  return [...versions].map(([id, version]) => ({ id, version }))
}

export async function getPhases(
  supabase: TypedSupabaseClient,
  projectId: string
): Promise<Phase[]> {
  const { data, error } = await supabase
    .from('phases')
    .select('*')
    .eq('project_id', projectId)
    .order('display_order', { ascending: true })

  if (error) throw new Error(error.message)
  return (data ?? []) as Phase[]
}

export async function createTask(
  supabase: TypedSupabaseClient,
  data: Database['public']['Tables']['tasks']['Insert']
): Promise<Task> {
  data = sideTaskInput(data)
  if ('custom_fields' in data && data.custom_fields !== undefined) {
    data = { ...data, custom_fields: readTaskCustomFields(data.custom_fields) }
  }
  if (data.duration_mode !== undefined && data.duration_mode !== 'calendar' && data.duration_mode !== 'working') {
    throw new Error('期間固定モードの指定が不正です。')
  }
  if (data.progress || data.delay_days != null) data = normalizeProgressReport({ start_date: null, end_date: null, progress: 0 }, data)
  if (data.delay_days !== undefined && !isDelayDays(data.delay_days)) throw new Error('遅延日数は整数で入力してください。')
  const { data: task, error } = await supabase
    .from('tasks')
    .insert(data)
    .select()
    .single()

  if (error) throw new Error(error.message)
  if (!task) throw new Error('Failed to create task')
  return (await withVendorAccess(supabase, task.project_id, [task as Task]))[0]
}

export async function createTasks(
  supabase: TypedSupabaseClient,
  rows: Database['public']['Tables']['tasks']['Insert'][]
): Promise<Task[]> {
  if (rows.some(row => row.delay_days !== undefined && !isDelayDays(row.delay_days))) throw new Error('遅延日数は整数で入力してください。')
  if (rows.some(row => row.duration_mode !== undefined && row.duration_mode !== 'calendar' && row.duration_mode !== 'working')) {
    throw new Error('期間固定モードの指定が不正です。')
  }
  const values = rows.map(row => {
    const normalized = row.progress || row.delay_days != null ? normalizeProgressReport({ start_date: null, end_date: null, progress: 0 }, sideTaskInput(row)) : sideTaskInput(row)
    return {
      ...normalized,
      ...('custom_fields' in normalized && normalized.custom_fields !== undefined ? { custom_fields: readTaskCustomFields(normalized.custom_fields) } : {}),
      dependencies: row.dependencies ?? [],
    }
  })
  const { data, error } = await supabase.from('tasks').insert(values, { defaultToNull: false }).select()
  if (error) throw new Error(error.message)
  return withVendorAccess(supabase, rows[0].project_id, (data ?? []) as Task[])
}

export async function updateTask(
  supabase: TypedSupabaseClient,
  id: string,
  updates: Database['public']['Tables']['tasks']['Update'],
  currentVersion: number
): Promise<Task> {
  updates = sideTaskInput(updates)
  if ('custom_fields' in updates && updates.custom_fields !== undefined) {
    updates = { ...updates, custom_fields: readTaskCustomFields(updates.custom_fields) }
  }
  if (updates.duration_mode !== undefined && updates.duration_mode !== 'calendar' && updates.duration_mode !== 'working') {
    throw new Error('期間固定モードの指定が不正です。')
  }
  if (updates.delay_days !== undefined && !isDelayDays(updates.delay_days)) throw new Error('遅延日数は整数で入力してください。')
  if (updates.progress !== undefined || updates.delay_days !== undefined) {
    const { data: children, error } = await supabase.from('tasks').select('id').eq('parent_task_id', id).limit(1)
    if (error) throw new Error(error.message)
    if (children?.length) throw new Error('フェーズタスクの進捗%・遅延日数は変更できません。')
  }
  if (updates.progress !== undefined || updates.delay_days !== undefined) {
    const current = await supabase.from('tasks').select('*').eq('id', id).single()
    if (current.error) throw new Error(current.error.message)
    updates = normalizeProgressReport(current.data, updates)
  }
  const { data, error } = await supabase
    .from('tasks')
    .update({ ...updates, version: currentVersion + 1 })
    .eq('id', id)
    .eq('version', currentVersion)
    .select()
    .single()

  if (error) throw new Error(error.message)
  if (!data) throw new Error('CONFLICT')
  return (await withVendorAccess(supabase, data.project_id, [data as Task]))[0]
}

export async function deleteTask(
  supabase: TypedSupabaseClient,
  id: string,
  version?: number,
): Promise<void> {
  let query = supabase
    .from('tasks')
    .delete()
    .eq('id', id)
  if (version !== undefined) query = query.eq('version', version)
  const { data, error } = await query.select('id')

  if (error) throw new Error(error.message)
  if (!data?.length) throw new Error(version === undefined ? '削除する権限がないか、タスクが存在しません。' : 'CONFLICT')
}

export async function reorderTasks(
  supabase: TypedSupabaseClient,
  items: { id: string; display_order: number }[]
): Promise<void> {
  const updates = items.map(({ id, display_order }) =>
    supabase
      .from('tasks')
      .update({ display_order })
      .eq('id', id)
  )

  const results = await Promise.all(updates)
  for (const { error } of results) {
    if (error) throw new Error(error.message)
  }
}

export async function createPhase(
  supabase: TypedSupabaseClient,
  data: Database['public']['Tables']['phases']['Insert']
): Promise<Phase> {
  const { data: phase, error } = await supabase
    .from('phases')
    .insert(data)
    .select()
    .single()

  if (error) throw new Error(error.message)
  if (!phase) throw new Error('Failed to create phase')
  return phase as Phase
}

export async function updatePhase(
  supabase: TypedSupabaseClient,
  id: string,
  updates: Database['public']['Tables']['phases']['Update']
): Promise<Phase> {
  const { data, error } = await supabase
    .from('phases')
    .update(updates)
    .eq('id', id)
    .select()
    .single()

  if (error) throw new Error(error.message)
  if (!data) throw new Error('Phase not found')
  return data as Phase
}

export async function deletePhase(
  supabase: TypedSupabaseClient,
  id: string
): Promise<void> {
  const { error } = await supabase
    .from('phases')
    .delete()
    .eq('id', id)

  if (error) throw new Error(error.message)
}
