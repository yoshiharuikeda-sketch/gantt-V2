import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'
import type { Project, ProjectWithMembers } from '@/types'

type TypedSupabaseClient = SupabaseClient<Database>

export async function getProjects(
  supabase: TypedSupabaseClient,
  userId: string
): Promise<Project[]> {
  // まず project_members からプロジェクトIDを取得
  const { data: memberRows, error: memberError } = await supabase
    .from('project_members')
    .select('project_id')
    .eq('user_id', userId)

  if (memberError) throw new Error(memberError.message)
  if (!memberRows || memberRows.length === 0) return []

  const projectIds = memberRows.map((r) => r.project_id)

  // 次に projects を取得
  const { data: projects, error: projectError } = await supabase
    .from('projects')
    .select('*')
    .in('id', projectIds)
    .order('updated_at', { ascending: false })

  if (projectError) throw new Error(projectError.message)
  return (projects ?? []) as Project[]
}

export async function getProjectWithMembers(
  supabase: TypedSupabaseClient,
  projectId: string
): Promise<ProjectWithMembers | null> {
  const { data, error } = await supabase
    .from('projects')
    .select(`
      *,
      project_members(
        *,
        profiles!project_members_user_id_fkey!left(*)
      )
    `)
    .eq('id', projectId)
    .maybeSingle()

  if (error) throw new Error(error.message)
  if (!data) return null

  // A pending company migration must not hide an existing project.
  const companies = await supabase.from('project_vendor_companies').select('*').eq('project_id', projectId)
  const migrationPending = companies.error?.code === 'PGRST205' || companies.error?.code === '42P01'
  if (companies.error && !migrationPending) throw new Error(companies.error.message)
  // Supabase cannot infer the profile join with Relationships: [].
  const project = data as unknown as ProjectWithMembers
  return { ...project, vendor_companies: companies.data ?? [], vendor_companies_available: !migrationPending }
}

export async function createProject(
  supabase: TypedSupabaseClient,
  data: {
    name: string
    description?: string
    color: string
    client_name?: string
    project_number?: string
    owner_id: string
  }
): Promise<Project> {
  const { data: project, error } = await supabase
    .from('projects')
    .insert({
      name: data.name,
      description: data.description ?? null,
      color: data.color,
      client_name: data.client_name ?? null,
      project_number: data.project_number ?? null,
      owner_id: data.owner_id,
      status: 'active',
      start_date: null,
      end_date: null,
    })
    .select()
    .single()

  if (error) throw new Error(error.message)
  if (!project) throw new Error('Failed to create project')

  return project as Project
}
