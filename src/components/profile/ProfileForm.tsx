'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { Profile } from '@/types/database'

export function ProfileForm({ profile, email }: { profile: Profile; email: string }) {
  const router = useRouter()
  const [name, setName] = useState(profile.display_name)
  const [company, setCompany] = useState(profile.vendor_company_name ?? '')
  const [contact, setContact] = useState(profile.vendor_contact_info ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  useEffect(() => {
    if (!saved) return
    const timer = setTimeout(() => setSaved(false), 3000)
    return () => clearTimeout(timer)
  }, [saved])

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setError('')
    setSaved(false)
    try {
      const res = await fetch('/api/profile', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ display_name: name, vendor_company_name: company, vendor_contact_info: contact }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error ?? '保存できませんでした。')
      setName(name.trim()); setCompany(company.trim()); setContact(contact.trim())
      setSaved(true)
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存できませんでした。')
    } finally { setSaving(false) }
  }

  return (
    <div className="mx-auto max-w-xl p-6">
      <div className="mb-6 flex items-center gap-4">
        <Button variant="ghost" size="sm" onClick={() => router.back()}>← 戻る</Button>
        <h1 className="text-xl font-semibold">プロフィール</h1>
      </div>
      <form onSubmit={save} className="space-y-5 rounded-xl border bg-white p-6">
        <fieldset disabled={saving} className="space-y-5">
          <div className="space-y-2"><Label htmlFor="profile-name">表示名</Label>
            <Input id="profile-name" value={name} onChange={e => { setName(e.target.value); setSaved(false) }} required maxLength={100} autoComplete="name" /></div>
          <div className="space-y-2"><Label htmlFor="profile-email">メールアドレス</Label>
            <Input id="profile-email" value={email} readOnly className="bg-muted" /></div>
          <div className="space-y-2"><Label htmlFor="profile-company">会社名（任意）</Label>
            <Input id="profile-company" value={company} onChange={e => { setCompany(e.target.value); setSaved(false) }} maxLength={200} autoComplete="organization" /></div>
          <div className="space-y-2"><Label htmlFor="profile-contact">連絡先（任意）</Label>
            <Input id="profile-contact" value={contact} onChange={e => { setContact(e.target.value); setSaved(false) }} maxLength={500} /></div>
        </fieldset>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {saved && <p role="status" className="text-sm text-green-700">保存しました</p>}
        <div className="flex items-center justify-between">
          <Link href="/" className="text-sm text-muted-foreground hover:underline">ダッシュボードへ</Link>
          <Button type="submit" disabled={saving || !name.trim()}>{saving ? '保存中...' : '保存'}</Button>
        </div>
      </form>
    </div>
  )
}
