'use client'

import { useState, useSyncExternalStore } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Users, LogOut, PanelLeftClose, PanelLeftOpen, LayoutGrid, ChartNoAxesGantt } from 'lucide-react'
import { useSignOut } from '@/hooks/useSignOut'
import { useProjectStore } from '@/store/projectStore'
import { cn } from '@/lib/utils'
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
        <button type="button" onClick={toggle} aria-label={isOpen ? 'サイドバーを閉じる' : 'サイドバーを開く'} aria-expanded={isOpen}
          className="workspace-muted rounded-lg p-2 hover:bg-accent focus-visible:outline-2 focus-visible:outline-indigo-500">
          {isOpen ? <PanelLeftClose className="size-5" /> : <PanelLeftOpen className="size-5" />}
        </button>
      </div>
      {isOpen && <span className="whitespace-nowrap text-sm font-semibold">ワークスペース</span>}
    </div>
    <nav aria-label="メインナビゲーション" className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-2 pt-4">
      <Link href="/" aria-current={pathname === '/' ? 'page' : undefined} className={cn('flex items-center gap-3 rounded-lg px-2 py-2.5 text-xs hover:bg-accent', !isOpen && 'flex-col gap-1', pathname === '/' ? 'workspace-selected' : 'workspace-muted')}>
        <LayoutGrid className="size-4 shrink-0" /><span>{isOpen ? 'プロジェクト一覧' : '一覧'}</span>
      </Link>
      {canAccessDirectory && <Link href="/directory" aria-current={pathname === '/directory' ? 'page' : undefined} className={cn('flex items-center gap-3 rounded-lg px-2 py-2.5 text-xs hover:bg-accent', !isOpen && 'flex-col gap-1', pathname === '/directory' ? 'workspace-selected' : 'workspace-muted')}>
        <Users className="size-4 shrink-0" /><span>{isOpen ? 'メンバー管理' : 'メンバー'}</span>
      </Link>}
      {isAppAdmin && <Link href="/app-members" className={cn('flex items-center gap-3 rounded-lg px-2 py-2.5 text-xs hover:bg-accent', !isOpen && 'flex-col gap-1', pathname === '/app-members' ? 'workspace-selected' : 'workspace-muted')}>
        <Users className="size-4 shrink-0" /><span>{isOpen ? 'アプリ参加者' : '参加者'}</span>
      </Link>}
      {currentProject && <button type="button" onClick={() => handleProjectClick(currentProject)} aria-current={projectPath ? 'page' : undefined}
        className={cn('flex items-center gap-3 rounded-lg px-2 py-2.5 text-xs hover:bg-accent', !isOpen && 'flex-col gap-1', projectPath ? 'workspace-selected' : 'workspace-muted')}>
        <ChartNoAxesGantt className="size-4 shrink-0" /><span className="truncate">{isOpen ? currentProject.name : '工程表'}</span>
      </button>}
      {isOpen && <>
        <p className="workspace-muted mb-1 mt-5 px-2 text-xs font-medium">プロジェクト</p>
        {projects.map(project => <button type="button" key={project.id} onClick={() => handleProjectClick(project)}
          className="flex items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-accent">
          <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: project.color }} /><span className="truncate">{project.name}</span>
        </button>)}
        {!projects.length && <p className="workspace-muted px-2 text-xs">プロジェクトはありません</p>}
      </>}
    </nav>
    {isOpen && <div className="workspace-border border-t p-3"><button type="button" onClick={handleSignOut} className="workspace-muted flex w-full items-center gap-3 rounded-lg px-2 py-2 text-sm hover:bg-accent"><LogOut className="size-4" />ログアウト</button></div>}
  </aside>
}
