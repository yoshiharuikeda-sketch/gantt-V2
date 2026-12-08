import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { AcceptInvitation } from '@/components/app-members/AcceptInvitation'
import { LocalizedText } from '@/components/i18n/LocaleController'
export default async function JoinPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  if (!/^[a-f0-9]{64}$/.test(token)) return <p className="p-8"><LocalizedText ja="招待リンクが不正です。" en="Invalid invitation link." /></p>
  const db = await createClient()
  const { data: { user } } = await db.auth.getUser()
  const next = encodeURIComponent(`/join/${token}`)
  return <main className="mx-auto max-w-lg space-y-5 p-8"><h1 className="text-xl font-semibold"><LocalizedText ja="アプリへの招待" en="App Invitation" /></h1><p><LocalizedText ja="招待されたメールアドレスのアカウントで参加してください。" en="Please join using the account associated with the invited email address." /></p>{user ? <AcceptInvitation token={token} email={user.email || ''} /> : <div className="flex gap-6"><Link className="underline" href={`/login?next=${next}`}><LocalizedText ja="ログインして参加" en="Sign In to Join" /></Link><Link className="underline" href={`/register?next=${next}`}><LocalizedText ja="アカウントを作成" en="Create Account" /></Link></div>}</main>
}
