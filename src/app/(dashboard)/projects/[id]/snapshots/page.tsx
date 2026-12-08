import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getProjectWithMembers } from '@/lib/repositories/projectRepository'
import { getSnapshots } from '@/lib/repositories/snapshotRepository'
import { getTasks } from '@/lib/repositories/taskRepository'
import { derivePermissions } from '@/types/rbac'
import { SnapshotList } from '@/components/snapshot/SnapshotList'
import { LocalizedText } from '@/components/i18n/LocaleController'
import type { MemberWithProfile, Task } from '@/types'

export default async function SnapshotsPage({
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

  const [projectWithMembers, snapshots, tasks] = await Promise.all([
    getProjectWithMembers(supabase, projectId),
    getSnapshots(supabase, projectId),
    getTasks(supabase, projectId),
  ])

  if (!projectWithMembers) {
    redirect('/projects')
  }

  const members = projectWithMembers.project_members as MemberWithProfile[]
  const currentMember = members.find((m) => m.user_id === user.id)
  const role = currentMember?.role ?? 'viewer'
  const vendorPhaseIds = currentMember?.vendor_phase_ids ?? null

  const permissions = derivePermissions(role, vendorPhaseIds, tasks as Task[])

  if (!permissions.canCreateSnapshot) {
    redirect(`/projects/${projectId}`)
  }

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between gap-4 border-b border-border px-6 py-4">
        <h1 className="text-lg font-semibold">{projectWithMembers.name} — <LocalizedText ja="履歴" en="History" /></h1>
        <Link href={`/projects/${projectId}`} className="shrink-0 rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"><LocalizedText ja="戻る" en="Back" /></Link>
      </div>
      <div className="flex-1 overflow-hidden px-6 py-4">
        <SnapshotList initialSnapshots={snapshots} />
      </div>
    </div>
  )
}
