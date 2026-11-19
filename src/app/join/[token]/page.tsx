import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import { AcceptInvitation } from '@/components/app-members/AcceptInvitation'
export default async function JoinPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  if (!/^[a-f0-9]{64}$/.test(token)) return <p className="p-8">招待リンクが不正です。</p>
  const db = await createClient()
  const { data: { user } } = await db.auth.getUser()
  const next = encodeURIComponent(`/join/${token}`)
  return <main className="mx-auto max-w-lg space-y-5 p-8"><h1 className="text-xl font-semibold">アプリへの招待</h1><p>招待されたメールアドレスのアカウントで参加してください。</p>{user ? <AcceptInvitation token={token} email={user.email || ''} /> : <div className="flex gap-6"><Link className="underline" href={`/login?next=${next}`}>ログインして参加</Link><Link className="underline" href={`/register?next=${next}`}>アカウントを作成</Link></div>}</main>
}
