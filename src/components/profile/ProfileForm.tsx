'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { LogOut } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { updateLocale, useLocale, useT } from '@/components/i18n/LocaleController'
import { LOCALE_OPTIONS, readLocale } from '@/lib/i18n/locale'
import type { Profile } from '@/types/database'

export type ProfileFormData = Pick<Profile, 'display_name' | 'vendor_contact_info'>

function ProfileFormFields({
  profile,
  email,
  onClose,
  showDashboardLink = false,
}: {
  profile: ProfileFormData
  email: string
  onClose?: () => void
  showDashboardLink?: boolean
}) {
  const router = useRouter()
  const locale = useLocale()
  const t = useT()
  const [name, setName] = useState(profile.display_name)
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
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ display_name: name, vendor_contact_info: contact }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error ?? t('保存できませんでした。', 'Failed to save.'))
      setName(name.trim())
      setContact(contact.trim())
      setSaved(true)
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : t('保存できませんでした。', 'Failed to save.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={save} className="space-y-5">
      <fieldset disabled={saving} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="profile-name">{t('表示名', 'Display Name')}</Label>
          <Input
            id="profile-name"
            value={name}
            onChange={e => { setName(e.target.value); setSaved(false) }}
            required
            maxLength={100}
            autoComplete="name"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="profile-email">{t('メールアドレス', 'Email')}</Label>
          <Input id="profile-email" value={email} readOnly className="bg-muted" />
        </div>
        <p className="text-xs text-muted-foreground">
          {t('所属会社はプロジェクトごとにオーナーが設定します。', 'Company assignment is configured per project by the project owner.')}
        </p>
        <div className="space-y-2">
          <Label htmlFor="profile-contact">{t('連絡先（任意）', 'Contact Info (optional)')}</Label>
          <Input
            id="profile-contact"
            value={contact}
            onChange={e => { setContact(e.target.value); setSaved(false) }}
            maxLength={500}
          />
        </div>
      </fieldset>

      <div className="space-y-2 border-t pt-4">
        <Label htmlFor="profile-locale">{t('表示言語', 'Language')}</Label>
        <select
          id="profile-locale"
          value={locale}
          onChange={e => updateLocale(readLocale(e.target.value))}
          className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {Object.entries(LOCALE_OPTIONS).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
        <p className="text-xs text-muted-foreground">
          {t('UIとPDF出力の表示言語を切り替えます（この端末に保存されます）。', 'Switch the UI and PDF output language (saved on this device).')}
        </p>
      </div>

      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {saved && <p role="status" className="text-sm text-green-700">{t('保存しました', 'Saved')}</p>}

      <div className="flex items-center justify-between gap-2 pt-1">
        {showDashboardLink ? (
          <Link href="/" className="text-sm text-muted-foreground hover:underline">
            {t('ダッシュボードへ', 'Back to Dashboard')}
          </Link>
        ) : (
          <Button type="button" variant="outline" disabled={saving} onClick={onClose}>
            {t('閉じる', 'Close')}
          </Button>
        )}
        <Button type="submit" disabled={saving || !name.trim()}>
          {saving ? t('保存中...', 'Saving...') : t('保存', 'Save')}
        </Button>
      </div>
    </form>
  )
}

export function ProfileDialog({
  open,
  onOpenChange,
  profile,
  email,
  onSignOut,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  profile: ProfileFormData
  email: string
  onSignOut?: () => void
}) {
  const t = useT()
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(var(--app-vh)*90)] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('プロフィール', 'Profile')}</DialogTitle>
          <DialogDescription>
            {t('表示名・連絡先と表示言語を設定します。', 'Manage your display name, contact info, and display language.')}
          </DialogDescription>
        </DialogHeader>
        {open && (
          <ProfileFormFields
            key={`${profile.display_name}:${profile.vendor_contact_info ?? ''}`}
            profile={profile}
            email={email}
            onClose={() => onOpenChange(false)}
          />
        )}
        {onSignOut && (
          <div className="border-t pt-3">
            <Button
              type="button"
              variant="destructive"
              className="w-full gap-2"
              onClick={() => {
                onOpenChange(false)
                onSignOut()
              }}
            >
              <LogOut className="size-4" />
              {t('ログアウト', 'Log out')}
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

export function ProfileForm({ profile, email }: { profile: Profile; email: string }) {
  const router = useRouter()
  const t = useT()

  return (
    <div className="mx-auto max-w-xl p-6">
      <div className="mb-6 flex items-center gap-4">
        <Button variant="ghost" size="sm" onClick={() => router.back()}>{t('← 戻る', '← Back')}</Button>
        <h1 className="text-xl font-semibold">{t('プロフィール', 'Profile')}</h1>
      </div>
      <div className="rounded-xl border bg-white p-6">
        <ProfileFormFields profile={profile} email={email} showDashboardLink />
      </div>
    </div>
  )
}
