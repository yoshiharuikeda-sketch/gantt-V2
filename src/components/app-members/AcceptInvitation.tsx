'use client'
import { useState } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
export function AcceptInvitation({ token, email }: { token: string; email: string }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  return <div className="space-y-4"><p>{email}</p><Button disabled={busy} onClick={async () => {
    setBusy(true); setError('')
    try {
      const res = await fetch('/api/app-members/accept', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error)
      window.location.href = '/'
    } catch (e) { setError(e instanceof Error ? e.message : '参加できませんでした。'); setBusy(false) }
  }}>{busy ? '参加処理中…' : '招待を受諾して参加'}</Button>{error && <p role="alert" className="text-red-700">{error}</p>}<p><Link className="underline" href={`/login?next=${encodeURIComponent(`/join/${token}`)}`}>別のアカウントでログイン</Link></p></div>
}
