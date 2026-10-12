import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { SavedSchedule } from '@/components/snapshot/SavedSchedule'

export default async function SavedSchedulePage({ params }: {
  params: Promise<{ id: string; snapshotId: string }>
}) {
  const { id, snapshotId } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  // Match access to the saved-plan management screen; never expose a complete
  // historical project to a member whose current task visibility is restricted.
  const { data: member } = await supabase.from('project_members').select('role')
    .eq('project_id', id).eq('user_id', user.id).maybeSingle()
  if (!member || !['owner', 'editor'].includes(member.role)) notFound()
  const { data: snapshot, error } = await supabase.from('snapshots').select('*')
    .eq('project_id', id).eq('id', snapshotId).maybeSingle()
  if (error) throw new Error('保存した工程表を読み込めませんでした。')
  if (!snapshot) notFound()
  return <SavedSchedule snapshot={snapshot} />
}
