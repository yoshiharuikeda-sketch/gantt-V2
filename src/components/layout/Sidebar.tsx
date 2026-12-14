'use client'

import { useState, useSyncExternalStore } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Users, LogOut, PanelLeftClose, PanelLeftOpen, LayoutGrid, ChartNoAxesGantt } from 'lucide-react'
import { useSignOut } from '@/hooks/useSignOut'
import { useProjectStore } from '@/store/projectStore'
import { cn } from '@/lib/utils'
import { useT } from '@/components/i18n/LocaleController'
import type { Project } from '@/types/database'

const STORAGE_KEY = 'sidebar-open'
function subscribeToSidebar(callback: () => void) {
  window.addEventListener('storage', callback)
  return () => window.removeEventListener('storage', callback)
}
function readSidebar() {
  try { return localStorage.getItem(STORAGE_KEY) === 'true' }
  catch { return false }
}


export function Sidebar({ initialProjects, canAccessDirectory, isAppAdmin }: { initialProjects: Project[]; canAccessDirectory: boolean; isAppAdmin: boolean }) {
  const t = useT()
  const pathname = usePathname()
  const handleSignOut = useSignOut()
  const projects = useProjectStore(s => s.projectsLoaded ? s.projects : initialProjects)
  const currentProject = useProjectStore(s => s.currentProject)
  const storedOpen = useSyncExternalStore(subscribeToSidebar, readSidebar, () => false)
  const [localOpen, setLocalOpen] = useState<boolean | null>(null)
  const isOpen = localOpen ?? storedOpen

  function toggle() {
    const next = !isOpen
    setLocalOpen(next)
    try { localStorage.setItem(STORAGE_KEY, String(next)) }
    catch { /* Keep the current navigation state for this session. */ }
  }
  function handleProjectClick(project: Project) {
    window.location.assign(`/projects/${project.id}`)
  }
  const projectPath = pathname.startsWith('/projects/')
  return <aside className={cn('workspace-surface workspace-border flex h-full shrink-0 flex-col border-r transition-[width] duration-200', isOpen ? 'w-60' : 'w-14 sm:w-16')}>
    <div className="flex h-[58px] shrink-0 items-center border-b border-inherit">
      <div className="flex w-14 shrink-0 items-center justify-center sm:w-16">
        <button type="button" onClick={toggle} aria-label={isOpen ? t('サイドバーを閉じる', 'Collapse sidebar') : t('サイドバーを開く', 'Expand sidebar')} aria-expanded={isOpen}
          className="workspace-muted rounded-lg p-2 hover:bg-accent focus-visible:outline-2 focus-visible:outline-indigo-500">
          {isOpen ? <PanelLeftClose className="size-5" /> : <PanelLeftOpen className="size-5" />}
        </button>
      </div>
      {isOpen && <span className="whitespace-nowrap text-sm font-semibold">{t('ワークスペース', 'Workspace')}</span>}
    </div>
    <nav aria-label={t('メインナビゲーション', 'Main navigation')} className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-2 pt-4">
      <Link href="/" aria-current={pathname === '/' ? 'page' : undefined} className={cn('flex items-center gap-3 rounded-lg px-2 py-2.5 text-xs hover:bg-accent', !isOpen && 'flex-col gap-1', pathname === '/' ? 'workspace-selected' : 'workspace-muted')}>
        <LayoutGrid className="size-4 shrink-0" /><span className="whitespace-nowrap">{isOpen ? t('プロジェクト一覧', 'Projects') : t('一覧', 'List')}</span>
      </Link>
      {canAccessDirectory && <Link href="/directory" aria-current={pathname === '/directory' ? 'page' : undefined} className={cn('flex items-center gap-3 rounded-lg px-2 py-2.5 text-xs hover:bg-accent', !isOpen && 'flex-col gap-1', pathname === '/directory' ? 'workspace-selected' : 'workspace-muted')}>
        <Users className="size-4 shrink-0" /><span className="whitespace-nowrap">{isOpen ? t('メンバー管理', 'Directory') : t('メンバー', 'People')}</span>
      </Link>}
      {isAppAdmin && <Link href="/app-members" className={cn('flex items-center gap-3 rounded-lg px-2 py-2.5 text-xs hover:bg-accent', !isOpen && 'flex-col gap-1', pathname === '/app-members' ? 'workspace-selected' : 'workspace-muted')}>
        <Users className="size-4 shrink-0" /><span className="whitespace-nowrap">{isOpen ? t('アプリ参加者', 'App Members') : t('参加者', 'Users')}</span>
      </Link>}
      {currentProject && <button type="button" onClick={() => handleProjectClick(currentProject)} aria-current={projectPath ? 'page' : undefined}
        className={cn('flex items-center gap-3 rounded-lg px-2 py-2.5 text-xs hover:bg-accent', !isOpen && 'flex-col gap-1', projectPath ? 'workspace-selected' : 'workspace-muted')}>
        <ChartNoAxesGantt className="size-4 shrink-0" /><span className={cn('whitespace-nowrap', isOpen && 'truncate')}>{isOpen ? currentProject.name : t('工程表', 'Gantt')}</span>
      </button>}
      {isOpen && <>
        <p className="workspace-muted mb-1 mt-5 px-2 text-xs font-medium">{t('プロジェクト', 'Projects')}</p>
        {projects.map(project => <button type="button" key={project.id} onClick={() => handleProjectClick(project)}
          className="flex items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-accent">
          <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: project.color }} /><span className="truncate">{project.name}</span>
        </button>)}
        {!projects.length && <p className="workspace-muted px-2 text-xs">{t('プロジェクトはありません', 'No projects yet')}</p>}
      </>}
    </nav>
    {isOpen && <div className="workspace-border border-t p-3"><button type="button" onClick={handleSignOut} className="workspace-muted flex w-full items-center gap-3 rounded-lg px-2 py-2 text-sm hover:bg-accent"><LogOut className="size-4" />{t('ログアウト', 'Log out')}</button></div>}
  </aside>
}
