import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getProjectWithMembers } from '@/lib/repositories/projectRepository'
import { getTasks, getPhases } from '@/lib/repositories/taskRepository'
import { derivePermissions } from '@/types/rbac'
import { ProjectSettings } from '@/components/project/ProjectSettings'
import type { MemberWithProfile, Task, Phase } from '@/types'

export default async function ProjectSettingsPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id: projectId } = await params
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    redirect('/login')
  }

  const [projectWithMembers, tasks, phases] = await Promise.all([
    getProjectWithMembers(supabase, projectId),
    getTasks(supabase, projectId),
    getPhases(supabase, projectId),
  ])

  if (!projectWithMembers) {
    notFound()
  }

  const members = projectWithMembers.project_members as MemberWithProfile[]
  const currentMember = members.find((m) => m.user_id === user.id)
  const role = currentMember?.role ?? 'viewer'
  const vendorPhaseIds = currentMember?.vendor_phase_ids ?? null

  const permissions = derivePermissions(role, vendorPhaseIds, tasks as Task[])

  // viewer / limited_viewer / vendor はガントビューにリダイレクト（editor と owner は閲覧可）
  if (role === 'viewer' || role === 'limited_viewer' || role === 'vendor') {
    redirect(`/projects/${projectId}`)
  }

  const [{ data: pendingInvites }, { data: guestCompanyIds }] = await Promise.all([
    permissions.canInviteMembers
      ? supabase.from('pending_invites').select('id, email, role').eq('project_id', projectId)
      : Promise.resolve({ data: [] }),
    projectWithMembers.vendor_companies_available
      ? supabase.rpc('vendor_guest_company_ids', { p_project: projectId })
      : Promise.resolve({ data: [] as string[] }),
  ])

  return (
    <ProjectSettings
      project={projectWithMembers}
      members={members}
      companies={projectWithMembers.vendor_companies}
      guestCompanyIds={guestCompanyIds ?? []}
      companyManagementAvailable={projectWithMembers.vendor_companies_available}
      pendingInvites={pendingInvites ?? []}
      tasks={tasks as Task[]}
      phases={phases as Phase[]}
      currentUserId={user.id}
      permissions={permissions}
    />
  )
}
