import { appMembershipState } from '@/lib/app-members/state'
import { MembershipMonitor } from '@/components/app-members/MembershipMonitor'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { Sidebar } from '@/components/layout/Sidebar'
import { Header } from '@/components/ui/Header'
import { getProjects } from '@/lib/repositories/projectRepository'
import '@/components/layout/workspace.css'

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    redirect('/login')
  }

  const membership = await appMembershipState(supabase)
  if (membership.error || !membership.active) redirect('/membership')
  const { data: isAppAdmin } = await supabase.rpc('is_app_admin', {})

  const [{ data: profile }, projects, { data: canAccessDirectory }] = await Promise.all([
    supabase.from('profiles').select('display_name').eq('id', user.id).maybeSingle(),
    getProjects(supabase, user.id),
    supabase.rpc('is_directory_staff', {}),
  ])
  const displayName = profile?.display_name?.trim()
    || (typeof user.user_metadata.full_name === 'string' ? user.user_metadata.full_name.trim() : '')
    || (typeof user.user_metadata.name === 'string' ? user.user_metadata.name.trim() : '')
    || user.email
    || '?'

  return (
    <div className="workspace-shell flex h-dvh overflow-hidden">
      <MembershipMonitor /><Sidebar isAppAdmin={isAppAdmin === true} initialProjects={projects} canAccessDirectory={canAccessDirectory === true} />
      <div className="flex min-w-0 flex-col flex-1 overflow-hidden">
        <Header displayName={displayName} />
        <main className="min-h-0 flex-1 overflow-y-auto">{children}</main>
      </div>
    </div>
  )
}
