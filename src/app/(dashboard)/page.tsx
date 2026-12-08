import { createClient } from '@/lib/supabase/server'
import { ProjectList } from '@/components/dashboard/ProjectList'
import { CreateProjectDialog } from '@/components/dashboard/CreateProjectDialog'
import { LocalizedText } from '@/components/i18n/LocaleController'
import { ORGANIZATION_KEY, readOrganization } from '@/lib/utils/dashboardOrganization'
import type { Project } from '@/types/database'

export const dynamic = 'force-dynamic'

export default async function DashboardPage() {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  let projects: Project[] = []

  if (user) {
    const { data: memberRows } = await supabase
      .from('project_members')
      .select('project_id')
      .eq('user_id', user.id)

    if (memberRows && memberRows.length > 0) {
      const projectIds = memberRows.map((r) => r.project_id)
      const { data } = await supabase
        .from('projects')
        .select('*')
        .in('id', projectIds)
        .order('updated_at', { ascending: false })

      if (data) {
        projects = data
      }
    }
  }

  return (
    <div className="p-3 sm:p-4">
      <div className="flex items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-xl font-semibold text-slate-900"><LocalizedText ja="プロジェクト" en="Projects" /></h1>
        </div>
        <CreateProjectDialog />
      </div>

      <ProjectList currentUserId={user?.id ?? null} key={user?.id} projects={projects} initialOrganization={readOrganization(user?.user_metadata[ORGANIZATION_KEY])} />
    </div>
  )
}
