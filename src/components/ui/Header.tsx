'use client'

import { ThemeSelector } from '@/components/theme/ThemeController'
import { usePathname, useRouter } from 'next/navigation'
import Link from 'next/link'
import { User, LogOut, ChartNoAxesGantt, ChevronRight } from 'lucide-react'
import { useSignOut } from '@/hooks/useSignOut'
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuLabel,
  DropdownMenuGroup,
} from '@/components/ui/dropdown-menu'
import { NotificationBell } from '@/components/ui/NotificationBell'
import { useProjectStore } from '@/store/projectStore'

export function Header({ displayName = '?' }: { displayName: string }) {
  const initial = Array.from(new Intl.Segmenter('ja', { granularity: 'grapheme' }).segment(displayName.trim()))[0]?.segment ?? '?'
  const router = useRouter()
  const pathname = usePathname()
  const project = useProjectStore(s => s.currentProject)
  const handleSignOut = useSignOut()

  return (
    <header
      className="workspace-surface workspace-border flex h-12 shrink-0 items-center justify-between gap-3 border-b px-4 sm:px-5"
    >
      <Link href="/" className="flex items-center gap-2 text-base font-semibold text-slate-800 hover:text-indigo-600 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-indigo-600" aria-label="GanttV2 — ダッシュボードへ戻る">
        <ChartNoAxesGantt className="workspace-brand size-5" aria-hidden="true" />GanttV2
      </Link>

      <nav aria-label="パンくず" className="workspace-muted hidden min-w-0 flex-1 items-center gap-2 text-xs sm:flex">
        <Link href="/" className="shrink-0 hover:text-foreground">プロジェクト一覧</Link>
        {pathname.startsWith('/projects/') && project && <><ChevronRight className="size-3 shrink-0" aria-hidden="true" /><span className="truncate">{project.name}</span></>}
      </nav>
      <div className="flex items-center gap-2">
        <ThemeSelector />
        <NotificationBell />
        <DropdownMenu>
          <DropdownMenuTrigger
            className="flex items-center justify-center size-8 rounded-full text-sm font-semibold bg-indigo-100 text-indigo-700 hover:bg-indigo-200 transition-colors outline-none"
            aria-label={`ユーザーメニューを開く（${displayName}）`}
            title={displayName}
          >
            <span aria-hidden="true">{initial}</span>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" side="bottom">
            <DropdownMenuGroup>
              <DropdownMenuLabel>アカウント</DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem
                onClick={() => router.push('/profile')}
              >
                <User className="size-4" />
                プロフィール
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem
                variant="destructive"
                onClick={handleSignOut}
              >
                <LogOut className="size-4" />
                ログアウト
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  )
}
