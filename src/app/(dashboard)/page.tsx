import { ShortcutOpen } from '@/components/dashboard/ShortcutOpen'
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
    <div className="mx-auto max-w-7xl p-3 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] leading-7 font-semibold tracking-[-0.02em] text-[var(--workspace-ink)]"><LocalizedText ja="プロジェクト" en="Projects" /></h1>
        </div>
        <div className="flex flex-wrap items-center gap-2"><ShortcutOpen /><CreateProjectDialog /></div>
      </div>

      <ProjectList currentUserId={user?.id ?? null} key={user?.id} projects={projects} initialOrganization={readOrganization(user?.user_metadata[ORGANIZATION_KEY])} />
    </div>
  )
}
