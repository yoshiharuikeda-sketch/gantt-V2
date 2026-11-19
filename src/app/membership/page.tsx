import { appMembershipState } from '@/lib/app-members/state'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
export default async function MembershipPage() {
  const db = await createClient()
  const { data: { user } } = await db.auth.getUser()
  if (!user) redirect('/login')
  const membership = await appMembershipState(db)
  if (!membership.error && membership.active) redirect('/')
  const { data: member, error } = await db.from('app_members').select('status').eq('user_id', user.id).maybeSingle()
  if (member?.status === 'active') redirect('/')
  return <main className="mx-auto max-w-lg space-y-4 p-8"><h1 className="text-xl font-semibold">{error ? 'アプリ参加情報を確認できません' : member?.status === 'suspended' ? '利用停止中です' : 'アプリへの参加登録待ちです'}</h1><p>{user.email}</p><p>{member?.status === 'suspended' ? '管理者に利用再開を依頼してください。' : '管理者から届いた招待リンクを開いて参加してください。アカウントの登録だけではアプリに参加できません。'}</p><Link href="/login" className="underline">別のアカウントでログイン</Link></main>
}
