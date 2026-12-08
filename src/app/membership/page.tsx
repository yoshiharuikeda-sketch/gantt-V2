import { appMembershipState } from '@/lib/app-members/state'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { LocalizedText } from '@/components/i18n/LocaleController'
export default async function MembershipPage() {
  const db = await createClient()
  const { data: { user } } = await db.auth.getUser()
  if (!user) redirect('/login')
  const membership = await appMembershipState(db)
  if (!membership.error && membership.active) redirect('/')
  const { data: member, error } = await db.from('app_members').select('status').eq('user_id', user.id).maybeSingle()
  if (member?.status === 'active') redirect('/')
  return <main className="mx-auto max-w-lg space-y-4 p-8"><h1 className="text-xl font-semibold">{error ? <LocalizedText ja="アプリ参加情報を確認できません" en="Unable to verify app membership" /> : member?.status === 'suspended' ? <LocalizedText ja="利用停止中です" en="Access Suspended" /> : <LocalizedText ja="アプリへの参加登録待ちです" en="Pending App Invitation" />}</h1><p>{user.email}</p><p>{member?.status === 'suspended' ? <LocalizedText ja="管理者に利用再開を依頼してください。" en="Please ask an administrator to reactivate your access." /> : <LocalizedText ja="管理者から届いた招待リンクを開いて参加してください。アカウントの登録だけではアプリに参加できません。" en="Open the invitation link sent by an administrator to join. Creating an account alone does not grant access to the app." />}</p><Link href="/login" className="underline"><LocalizedText ja="別のアカウントでログイン" en="Sign in with a different account" /></Link></main>
}
