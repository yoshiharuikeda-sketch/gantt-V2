'use client'

import { useState } from 'react'
import { HeaderActionsMenu } from '@/components/layout/HeaderActionsMenu'
import { useT } from '@/components/i18n/LocaleController'
import { usePathname } from 'next/navigation'
import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { PpmpMark } from '@/components/brand/PpmpLogo'
import { useSignOut } from '@/hooks/useSignOut'
import { NotificationBell } from '@/components/ui/NotificationBell'
import { ProfileDialog, type ProfileFormData } from '@/components/profile/ProfileForm'
import { useProjectStore } from '@/store/projectStore'

export function Header({
  displayName = '?',
  email = '',
  profile,
}: {
  displayName: string
  email?: string
  profile?: ProfileFormData
}) {
  const t = useT()
  const [profileOpen, setProfileOpen] = useState(false)
  const initial = Array.from(new Intl.Segmenter('ja', { granularity: 'grapheme' }).segment(displayName.trim()))[0]?.segment ?? '?'
  const pathname = usePathname()
  const project = useProjectStore(s => s.currentProject)
  const handleSignOut = useSignOut()
  const profileData: ProfileFormData = profile ?? { display_name: displayName, vendor_contact_info: null }

  return (
    <header
      className="app-header workspace-surface workspace-border flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b px-4 py-1 sm:px-5"
    >
      <Link href="/" className="flex items-center gap-2 text-base font-bold tracking-wide text-slate-800 hover:text-indigo-600 dark:text-[#e7edf7] dark:hover:text-[#a5a9ff] rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-indigo-600" aria-label={t('PPMP — ダッシュボードへ戻る', 'PPMP — Back to dashboard')}>
        <PpmpMark className="size-6" />PPMP
      </Link>

      <nav aria-label={t('パンくず', 'Breadcrumb')} className="workspace-muted hidden min-w-0 flex-1 items-center gap-2 text-xs sm:flex">
        <Link href="/" className="shrink-0 hover:text-foreground">{t('プロジェクト一覧', 'Projects')}</Link>
        {pathname.startsWith('/projects/') && project && <><ChevronRight className="size-3 shrink-0" aria-hidden="true" /><span className="truncate">{project.name}</span></>}
      </nav>
      <div className="app-header-actions flex items-center gap-2">
        <HeaderActionsMenu />
        <NotificationBell />
        <button
          type="button"
          onClick={() => setProfileOpen(true)}
          className="flex items-center justify-center size-8 cursor-pointer rounded-full text-sm font-semibold bg-indigo-100 text-indigo-700 hover:bg-indigo-200 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
          aria-label={t(`プロフィールを開く（${displayName}）`, `Open profile (${displayName})`)}
          title={displayName}
        >
          <span aria-hidden="true">{initial}</span>
        </button>
        <ProfileDialog
          open={profileOpen}
          onOpenChange={setProfileOpen}
          profile={profileData}
          email={email}
          onSignOut={handleSignOut}
        />
      </div>
    </header>
  )
}
