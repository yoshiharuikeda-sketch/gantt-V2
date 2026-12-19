'use client'

import Script from 'next/script'
import { Link2, Download, CloudUpload } from 'lucide-react'
import { driveEnabled, installDriveApp, saveToDrive } from '@/lib/drive'
import { shortcutContent, shortcutMime } from '@/lib/utils/projectShortcut'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import Link from 'next/link'
import {
  Archive,
  ArchiveRestore,
  ArrowRight,
  Building2,
  CirclePlay,
  ExternalLink,
  Layers,
  LayoutGrid,
  List,
  MoreHorizontal,
  Search,
  Tag,
  Trash2,
} from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useProjectStore } from '@/store/projectStore'
import { matchesProjectView, type Organization } from '@/lib/utils/dashboardOrganization'
import {
  filterAndSortProjects,
  getStoredProjectListDensity,
  getStoredProjectListSortKey,
  getStoredProjectListViewMode,
  saveProjectListDensity,
  saveProjectListSortKey,
  saveProjectListViewMode,
  subscribeProjectListPreferences,
  type ProjectListDensity,
  type ProjectListSortKey,
  type ProjectListViewMode,
  type ProjectStatusFilter,
} from '@/lib/utils/projectListPreferences'
import { ProjectMenuActions } from '@/components/layout/HeaderActionsMenu'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Badge } from '@/components/ui/badge'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { useT } from '@/components/i18n/LocaleController'
import type { Project, ProjectStatus } from '@/types/database'

const STATUS_VARIANTS: Record<
  ProjectStatus,
  'default' | 'secondary' | 'outline'
> = {
  active: 'default',
  completed: 'secondary',
  archived: 'outline',
}

interface ProjectListProps {
  projects: Project[]
  currentUserId: string | null
  initialOrganization: Organization
}

type ShortcutAction = 'copy' | 'download' | 'drive'

function ProjectQuickMenu({
  project,
  isArchived,
  canDelete,
  busy,
  organization,
  onShortcut,
  driveReady,
  onOpen,
  onToggleArchive,
  onToggleLabel,
  onOpenLabelManager,
  onDelete,
}: {
  project: Project
  isArchived: boolean
  canDelete: boolean
  busy: boolean
  organization: Organization
  onShortcut: (action: ShortcutAction) => void
  driveReady: boolean
  onOpen: () => void
  onToggleArchive: () => void
  onToggleLabel: (labelId: string, checked: boolean) => void
  onOpenLabelManager: () => void
  onDelete: () => void
}) {
  const t = useT()
  const assignedLabelIds = organization.assignments.find(a => a.projectId === project.id)?.labelIds ?? []

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            disabled={busy}
            aria-label={t(`${project.name}の操作メニュー`, `Actions for ${project.name}`)}
            className="text-[var(--workspace-muted)] hover:bg-black/5 hover:text-[var(--workspace-ink)] dark:hover:bg-white/10"
            onClick={e => e.stopPropagation()}
          />
        }
      >
        <MoreHorizontal className="size-3.5" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuItem onClick={onOpen}>
          <ExternalLink className="size-3.5" aria-hidden="true" />
          {t('工程表を開く', 'Open schedule')}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => onShortcut('copy')}>
          <Link2 />{t('リンクをコピー', 'Copy link')}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => onShortcut('download')}>
          <Download />{t('.gantt ファイルを保存', 'Save .gantt file')}
        </DropdownMenuItem>
        {driveEnabled && <DropdownMenuItem disabled={!driveReady} onClick={() => onShortcut('drive')}>
          <CloudUpload />{t('Google Driveに追加', 'Add to Google Drive')}
        </DropdownMenuItem>}
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <Tag className="size-3.5" aria-hidden="true" />
            {t('ラベルを設定', 'Labels')}
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="w-44">
            {organization.labels.length === 0 ? (
              <DropdownMenuItem onClick={onOpenLabelManager}>
                {t('ラベルを作成', 'Create label')}
              </DropdownMenuItem>
            ) : (
              organization.labels.map(item => (
                <DropdownMenuCheckboxItem
                  key={item.id}
                  checked={assignedLabelIds.includes(item.id)}
                  closeOnClick={false}
                  disabled={busy}
                  onCheckedChange={checked => onToggleLabel(item.id, checked)}
                >
                  {item.name}
                </DropdownMenuCheckboxItem>
              ))
            )}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuItem onClick={onToggleArchive} disabled={busy}>
          {isArchived
            ? <ArchiveRestore className="size-3.5" aria-hidden="true" />
            : <Archive className="size-3.5" aria-hidden="true" />}
          {isArchived ? t('アーカイブから戻す', 'Unarchive') : t('アーカイブ', 'Archive')}
        </DropdownMenuItem>
        {canDelete && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={onDelete} disabled={busy}>
              <Trash2 className="size-3.5" aria-hidden="true" />
              {t('削除', 'Delete')}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function ProjectList({ projects, initialOrganization, currentUserId }: ProjectListProps) {
  const t = useT()
  const router = useRouter()
  const statusLabels: Record<ProjectStatus, string> = {
    active: t('進行中', 'Active'),
    completed: t('完了', 'Completed'),
    archived: t('アーカイブ', 'Archived'),
  }
  const sortLabels: Record<ProjectListSortKey, string> = {
    updated: t('更新が新しい順', 'Recently updated'),
    number: t('工事番号順', 'Project number'),
    name: t('プロジェクト名順', 'Project name'),
  }
  const setCurrentProject = useProjectStore((s) => s.setCurrentProject)
  const setProjects = useProjectStore((s) => s.setProjects)

  const density = useSyncExternalStore(subscribeProjectListPreferences, getStoredProjectListDensity, (): ProjectListDensity => 'balanced')
  const viewMode = useSyncExternalStore(subscribeProjectListPreferences, getStoredProjectListViewMode, (): ProjectListViewMode => 'card')
  const sortKey = useSyncExternalStore(subscribeProjectListPreferences, getStoredProjectListSortKey, (): ProjectListSortKey => 'updated')
  const isCompact = density === 'compact'

  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [deletedIds, setDeletedIds] = useState<string[]>([])
  const visibleProjects = projects.filter(project => !deletedIds.includes(project.id))
  const [organization, setOrganization] = useState(initialOrganization)
  const [statusFilter, setStatusFilter] = useState<ProjectStatusFilter>('active')
  const [selectedLabelId, setSelectedLabelId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const saving = useRef(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [identityReady, setIdentityReady] = useState(false)
  const [pickerReady, setPickerReady] = useState(false)
  const [driveSave, setDriveSave] = useState<{ projectId: string; name: string } | null>(null)
  const [driveBusy, setDriveBusy] = useState(false)
  const [savedDriveId, setSavedDriveId] = useState<string | null>(null)
  const driveLoadError = () => setError(t('Google Driveを読み込めません。', 'Could not load Google Drive.'))

  async function handleShortcut(project: Project, action: ShortcutAction) {
    setError('')
    setNotice('')
    const name = project.name.replace(/[\\/:*?"<>|]/g, '_') + '.gantt'
    try {
      if (action === 'copy') {
        await navigator.clipboard.writeText(window.location.origin + '/projects/' + project.id)
        setNotice(t('リンクをコピーしました。', 'Link copied.'))
      } else if (action === 'download') {
        const link = document.createElement('a')
        link.href = URL.createObjectURL(new Blob([shortcutContent(project.id)], { type: shortcutMime }))
        link.download = name
        link.click()
        setTimeout(() => URL.revokeObjectURL(link.href), 10000)
      } else {
        setDriveSave({ projectId: project.id, name })
      }
    } catch {
      setError(t('操作できませんでした。ブラウザの許可設定とアクセス権を確認してください。', 'Check browser permissions and access rights.'))
    }
  }

  async function confirmDriveSave() {
    if (!driveSave || driveBusy) return
    const filename = driveSave.name.trim()
    if (!filename) return
    setDriveBusy(true)
    setSavedDriveId(null)
    setDriveSave(null)
    try {
      setSavedDriveId(await saveToDrive(driveSave.projectId, /\.gantt$/i.test(filename) ? filename : filename + '.gantt'))
    } catch (cause) {
      setError(t('Google Driveに追加できませんでした。', 'Could not add to Google Drive.') + (cause instanceof Error ? ` (${cause.message})` : ''))
    } finally {
      setDriveBusy(false)
    }
  }

  async function connectDrive() {
    if (driveBusy) return
    setDriveBusy(true)
    setError('')
    try {
      await installDriveApp()
      setNotice(t('Google Driveにアプリを接続しました。', 'App connected to Google Drive.'))
    } catch (cause) {
      setError(t('Google Driveに接続できませんでした。', 'Could not connect to Google Drive.') + (cause instanceof Error ? ` (${cause.message})` : ''))
    } finally {
      setDriveBusy(false)
    }
  }

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(''), 3000)
    return () => window.clearTimeout(timer)
  }, [notice])
  const [manager, setManager] = useState<'labels' | null>(null)
  const [editingId, setEditingId] = useState('')
  const [name, setName] = useState('')

  const refreshVersion = useRef(0)
  useEffect(() => {
    let disposed = false
    async function refresh() {
      if (saving.current) return
      const version = ++refreshVersion.current
      try {
        const response = await fetch('/api/dashboard/organization', { cache: 'no-store' })
        if (!response.ok) return
        const json = await response.json()
        if (disposed || saving.current || version !== refreshVersion.current) return
        const updated = json.data as Organization
        setOrganization(updated)
        setSelectedLabelId(prev => prev && updated.labels.some(item => item.id === prev) ? prev : null)
      } catch { /* Preserve the displayed list if offline. */ }
    }
    void refresh()
    window.addEventListener('focus', refresh)
    return () => { disposed = true; window.removeEventListener('focus', refresh) }
  }, [])

  async function save(operation: Record<string, unknown> | Record<string, unknown>[]) {
    if (saving.current) return false
    refreshVersion.current++
    saving.current = true
    setBusy(true); setError(''); setNotice('')
    try {
      const response = await fetch('/api/dashboard/organization', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(operation),
      })
      const json = await response.json()
      if (json.data) {
        const latest = json.data as Organization
        setOrganization(latest)
        setSelectedLabelId(prev => prev && latest.labels.some(item => item.id === prev) ? prev : null)
      }
      if (!response.ok) throw new Error(json.error ?? t('保存できませんでした。', 'Failed to save.'))
      setNotice(t('保存しました', 'Saved'))
      return true
    } catch (error) {
      setError(error instanceof Error ? error.message : t('保存できませんでした。', 'Failed to save.'))
      return false
    } finally { saving.current = false; setBusy(false) }
  }

  const filteredProjects = filterAndSortProjects(visibleProjects, organization, {
    status: statusFilter,
    labelId: selectedLabelId,
    query,
    sort: sortKey,
  })
  const selected = filteredProjects.filter(project => selectedIds.includes(project.id))
  const hasSelection = selected.length > 0
  const archived = hasSelection && selected.every(project => organization.archivedProjectIds?.includes(project.id))
  const canDeleteSelected = hasSelection && selected.every(project => project.owner_id === currentUserId)
  const allVisibleSelected = filteredProjects.length > 0 && selected.length === filteredProjects.length

  function toggleSelection(projectId: string) {
    setSelectedIds(ids => ids.includes(projectId) ? ids.filter(id => id !== projectId) : [...ids, projectId])
  }

  function toggleSelectAllVisible() {
    if (allVisibleSelected) {
      const visibleSet = new Set(filteredProjects.map(p => p.id))
      setSelectedIds(ids => ids.filter(id => !visibleSet.has(id)))
    } else {
      setSelectedIds(ids => [...new Set([...ids, ...filteredProjects.map(p => p.id)])])
    }
  }

  async function assignLabel(targets: Project[], labelId: string, checked: boolean) {
    if (!targets.length) return
    await save(targets.map(project => {
      const assignment = organization.assignments.find(item => item.projectId === project.id)
      const labelIds = assignment?.labelIds ?? []
      return {
        type: 'assign',
        projectId: project.id,
        folderId: assignment?.folderId ?? null,
        labelIds: checked ? [...new Set([...labelIds, labelId])] : labelIds.filter(id => id !== labelId),
      }
    }))
  }

  async function deleteProjects(targets: Project[]) {
    if (!targets.length || targets.some(project => project.owner_id !== currentUserId) || saving.current) return
    if (!window.confirm(t(
      `${targets.length}件のプロジェクトを完全に削除しますか？\n${targets.map(project => `・${project.name}`).join('\n')}\n工程表・保存履歴も削除され、全メンバーがこのプロジェクトから除外されます。この操作は取り消せません。`,
      `Permanently delete ${targets.length} project(s)?\n${targets.map(project => `- ${project.name}`).join('\n')}\nAll schedules and saved versions will be deleted and all members removed. This cannot be undone.`,
    ))) return
    saving.current = true
    refreshVersion.current++
    setBusy(true); setError(''); setNotice('')
    let completed = 0
    try {
      for (const project of targets) {
        const response = await fetch(`/api/projects/${project.id}`, { method: 'DELETE' })
        const json = await response.json()
        if (!response.ok) throw new Error(json.error ?? t('削除できませんでした。', 'Failed to delete.'))
        setDeletedIds(prev => [...prev, project.id])
        setProjects(useProjectStore.getState().projects.filter(item => item.id !== project.id))
        if (useProjectStore.getState().currentProject?.id === project.id) {
          useProjectStore.setState({ currentProject: null, members: [], currentUserRole: null, permissions: null })
        }
        setSelectedIds(ids => ids.filter(id => id !== project.id))
        completed++
      }
      setNotice(t('プロジェクトを削除しました', 'Deleted project(s)'))
    } catch (error) {
      const partial = completed > 0 ? t(`${completed}件を削除済みです。残りの処理を停止しました。`, `Deleted ${completed} project(s). Stopped remaining deletions. `) : ''
      setError(`${partial}${error instanceof Error ? error.message : t('削除できませんでした。', 'Failed to delete.')}`)
    } finally { saving.current = false; setBusy(false); router.refresh() }
  }

  const statusTabs: { id: ProjectStatusFilter; name: string; icon: typeof Layers }[] = [
    { id: 'all', name: t('すべて', 'All'), icon: Layers },
    { id: 'active', name: t('進行中', 'Active'), icon: CirclePlay },
    { id: 'archived', name: t('アーカイブ', 'Archived'), icon: Archive },
  ]

  // サーバーから受け取ったプロジェクトをマウント時にストアへ同期する
  useEffect(() => {
    setProjects(projects.filter(project => !deletedIds.includes(project.id)))
  }, [projects, deletedIds, setProjects])

  const activeStatusLabel = statusTabs.find(tab => tab.id === statusFilter)?.name ?? ''
  const activeLabelName = selectedLabelId ? organization.labels.find(item => item.id === selectedLabelId)?.name : null

  return (
    <div className={isCompact ? 'space-y-3' : 'space-y-4'} data-density={density}>
      {driveEnabled && <>
        <Script src="https://accounts.google.com/gsi/client" onReady={() => setIdentityReady(true)} onError={driveLoadError} />
        <Script src="https://apis.google.com/js/api.js" onError={driveLoadError}
          onReady={() => gapi.load('picker', { callback: () => setPickerReady(true), onerror: driveLoadError })} />
      </>}
      {/* Inject dashboard density & view mode switchers into the top-right Header Menu */}
      <ProjectMenuActions>
        {driveEnabled && <Button type="button" variant="outline" size="sm" disabled={!identityReady || driveBusy} onClick={() => void connectDrive()}>{t('Driveの「アプリで開く」に接続', 'Connect to Drive Open with')}</Button>}
        <div className="space-y-2.5 px-2 py-1">
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-[var(--workspace-ink)]">{t('一覧の表示密度', 'List density')}</span>
            <div role="group" aria-label={t('一覧の表示密度', 'List density')} className="grid grid-cols-2 gap-1 rounded-lg bg-[var(--muted)] p-0.5">
              <button
                type="button"
                aria-pressed={density === 'balanced'}
                onClick={() => saveProjectListDensity('balanced')}
                className={`h-7 cursor-pointer rounded-md px-2 text-xs font-medium transition-colors ${
                  density === 'balanced'
                    ? 'bg-[var(--workspace-surface)] text-[var(--workspace-brand)] shadow-[0_1px_2px_rgb(0_0_0/0.06)]'
                    : 'text-[var(--workspace-muted)] hover:text-[var(--workspace-ink)]'
                }`}
              >
                {t('バランス重視', 'Balanced')}
              </button>
              <button
                type="button"
                aria-pressed={density === 'compact'}
                onClick={() => saveProjectListDensity('compact')}
                className={`h-7 cursor-pointer rounded-md px-2 text-xs font-medium transition-colors ${
                  density === 'compact'
                    ? 'bg-[var(--workspace-surface)] text-[var(--workspace-brand)] shadow-[0_1px_2px_rgb(0_0_0/0.06)]'
                    : 'text-[var(--workspace-muted)] hover:text-[var(--workspace-ink)]'
                }`}
              >
                {t('高密度', 'Compact')}
              </button>
            </div>
          </div>
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-[var(--workspace-ink)]">{t('表示形式', 'View mode')}</span>
            <div role="group" aria-label={t('表示形式', 'View mode')} className="grid grid-cols-2 gap-1 rounded-lg bg-[var(--muted)] p-0.5">
              <button
                type="button"
                aria-pressed={viewMode === 'card'}
                onClick={() => saveProjectListViewMode('card')}
                className={`h-7 cursor-pointer rounded-md px-2 text-xs font-medium transition-colors ${
                  viewMode === 'card'
                    ? 'bg-[var(--workspace-surface)] text-[var(--workspace-brand)] shadow-[0_1px_2px_rgb(0_0_0/0.06)]'
                    : 'text-[var(--workspace-muted)] hover:text-[var(--workspace-ink)]'
                }`}
              >
                {t('カード', 'Cards')}
              </button>
              <button
                type="button"
                aria-pressed={viewMode === 'list'}
                onClick={() => saveProjectListViewMode('list')}
                className={`h-7 cursor-pointer rounded-md px-2 text-xs font-medium transition-colors ${
                  viewMode === 'list'
                    ? 'bg-[var(--workspace-surface)] text-[var(--workspace-brand)] shadow-[0_1px_2px_rgb(0_0_0/0.06)]'
                    : 'text-[var(--workspace-muted)] hover:text-[var(--workspace-ink)]'
                }`}
              >
                {t('リスト', 'List')}
              </button>
            </div>
          </div>
        </div>
      </ProjectMenuActions>

      {/* Unified Filter & Toolbar Panel */}
      <section className={`workspace-surface workspace-border rounded-xl border ${isCompact ? 'space-y-2 p-2.5' : 'space-y-2.5 p-3'}`}>
        {/* Row 1: Status Tabs + Label Chips + Manage Labels */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            <nav aria-label={t('プロジェクトの分類', 'Project categories')} className="inline-flex h-8 items-center gap-0.5 rounded-lg bg-[var(--muted)] p-0.5">
              {statusTabs.map(tab => {
                const count = visibleProjects.filter(project => matchesProjectView(project, organization, tab.id)).length
                const active = statusFilter === tab.id
                return (
                  <button
                    key={tab.id}
                    type="button"
                    aria-pressed={active}
                    disabled={busy}
                    onClick={() => { setStatusFilter(tab.id); setSelectedIds([]) }}
                    className={`inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[var(--workspace-brand)] ${
                      active
                        ? 'bg-[var(--workspace-surface)] text-[var(--workspace-brand)] shadow-[0_1px_2px_rgb(0_0_0/0.06)]'
                        : 'text-[var(--workspace-muted)] hover:text-[var(--workspace-ink)]'
                    }`}
                  >
                    <tab.icon size={13} aria-hidden="true" />
                    <span>{tab.name}</span>
                    <span className="min-w-3 text-center text-xs tabular-nums opacity-70">{count}</span>
                  </button>
                )
              })}
            </nav>

            {organization.labels.length > 0 && (
              <>
                <span aria-hidden="true" className="hidden h-4 w-px bg-[var(--workspace-edge)] md:block" />
                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t('ラベルで絞り込み', 'Filter by label')}>
                  {organization.labels.map(item => {
                    const count = visibleProjects.filter(project =>
                      matchesProjectView(project, organization, statusFilter) &&
                      matchesProjectView(project, organization, `label:${item.id}`),
                    ).length
                    const active = selectedLabelId === item.id
                    return (
                      <button
                        key={item.id}
                        type="button"
                        aria-pressed={active}
                        disabled={busy}
                        onClick={() => { setSelectedLabelId(prev => prev === item.id ? null : item.id); setSelectedIds([]) }}
                        className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border px-2.5 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-[var(--workspace-brand)] ${
                          active
                            ? 'border-[var(--workspace-brand)] bg-[var(--workspace-soft)] font-semibold text-[var(--workspace-brand)]'
                            : 'workspace-border text-[var(--workspace-muted)] hover:bg-[var(--workspace-hover)] hover:text-[var(--workspace-ink)]'
                        }`}
                      >
                        <Tag size={11} aria-hidden="true" />
                        <span>{item.name}</span>
                        <span className="tabular-nums opacity-70">{count}</span>
                      </button>
                    )
                  })}
                </div>
              </>
            )}
          </div>

          <Button
            variant="ghost"
            size="sm"
            className="h-8 shrink-0 px-2.5 text-xs text-[var(--workspace-muted)] hover:text-[var(--workspace-ink)]"
            onClick={() => { setManager('labels'); setEditingId(''); setName('') }}
          >
            {t('ラベルを作成・管理', 'Manage Labels')}
          </Button>
        </div>

        {/* Row 2: Invariant min-h-9 (36px) height prevents card grid jump on selection */}
        <div className="workspace-border border-t pt-2.5">
          {hasSelection ? (
            <div role="group" aria-label={t('選択したプロジェクトの操作', 'Selected project actions')} className="flex min-h-9 flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--workspace-group-row)] px-2.5 py-1 sm:flex-nowrap">
              <div className="flex shrink-0 items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={allVisibleSelected}
                  onChange={toggleSelectAllVisible}
                  disabled={busy}
                  aria-label={t('表示中のプロジェクトをすべて選択', 'Select all visible projects')}
                  className="size-3.5 cursor-pointer rounded accent-[var(--workspace-brand)]"
                />
                <span className="text-xs font-semibold tabular-nums text-[var(--workspace-brand)]">
                  {t(`選択中: ${selected.length}件`, `Selected: ${selected.length}`)}
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setSelectedIds([])}
                  className="cursor-pointer text-xs text-[var(--workspace-muted)] underline-offset-2 hover:text-[var(--workspace-ink)] hover:underline"
                >
                  {t('選択解除', 'Clear')}
                </button>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-1.5 sm:flex-nowrap">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 gap-1.5 px-2.5 text-xs"
                  disabled={busy}
                  onClick={async () => {
                    if (await save(selected.map(project => ({ type: 'archive', projectId: project.id, archived: !archived })))) {
                      setSelectedIds([])
                    }
                  }}
                >
                  {archived ? <ArchiveRestore size={13} aria-hidden="true" /> : <Archive size={13} aria-hidden="true" />}
                  {archived ? t('アーカイブから戻す', 'Unarchive') : t('アーカイブ', 'Archive')}
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={<Button variant="outline" size="sm" className="h-7 gap-1.5 px-2.5 text-xs" />}
                    disabled={busy}
                  >
                    <Tag size={13} aria-hidden="true" />
                    {t('ラベルを設定', 'Labels')}
                  </DropdownMenuTrigger>
                  <DropdownMenuContent className="w-44">
                    {organization.labels.length === 0 && (
                      <DropdownMenuItem onClick={() => { setManager('labels'); setEditingId(''); setName('') }}>
                        {t('ラベルを作成', 'Create label')}
                      </DropdownMenuItem>
                    )}
                    {organization.labels.map(item => (
                      <DropdownMenuCheckboxItem
                        key={item.id}
                        checked={selected.every(project => organization.assignments.some(assignment => assignment.projectId === project.id && assignment.labelIds.includes(item.id)))}
                        disabled={busy}
                        closeOnClick={false}
                        onCheckedChange={checked => void assignLabel(selected, item.id, checked)}
                      >
                        {item.name}
                      </DropdownMenuCheckboxItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
                <Button
                  variant="destructive"
                  size="sm"
                  className="h-7 gap-1.5 px-2.5 text-xs"
                  disabled={busy || !canDeleteSelected}
                  title={!canDeleteSelected ? t('削除はプロジェクト所有者のみ可能です', 'Only project owners can delete projects') : undefined}
                  onClick={() => void deleteProjects(selected)}
                >
                  <Trash2 size={13} aria-hidden="true" />
                  {t('削除', 'Delete')}
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex min-h-9 flex-wrap items-center justify-between gap-2">
              <div className="relative min-w-[12rem] flex-1 max-w-md">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-[var(--workspace-muted)]" aria-hidden="true" />
                <Input
                  type="search"
                  value={query}
                  onChange={e => setQuery(e.target.value)}
                  aria-label={t('プロジェクトを検索', 'Search projects')}
                  placeholder={t('工事番号・プロジェクト名・クライアントで検索…', 'Search by number, name, or client…')}
                  className="h-8 rounded-lg pl-8 text-xs"
                />
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <div className="inline-flex items-center gap-1.5 text-xs text-[var(--workspace-muted)]">
                  <span className="hidden sm:inline">{t('並び替え', 'Sort')}</span>
                  <Select
                    value={sortKey}
                    onValueChange={(value) => {
                      if (value === 'updated' || value === 'number' || value === 'name') {
                        saveProjectListSortKey(value)
                      }
                    }}
                  >
                    <SelectTrigger
                      aria-label={t('並び替え', 'Sort order')}
                      className="workspace-border workspace-surface h-8 min-w-[9.25rem] rounded-lg px-2.5 py-0 text-xs font-medium text-[var(--workspace-ink)] data-[size=default]:h-8"
                    >
                      <SelectValue>{sortLabels[sortKey]}</SelectValue>
                    </SelectTrigger>
                    <SelectContent align="end">
                      <SelectItem value="updated" className="text-xs">{sortLabels.updated}</SelectItem>
                      <SelectItem value="number" className="text-xs">{sortLabels.number}</SelectItem>
                      <SelectItem value="name" className="text-xs">{sortLabels.name}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div role="group" aria-label={t('表示形式', 'View mode')} className="inline-flex h-8 items-center gap-0.5 rounded-lg bg-[var(--muted)] p-0.5">
                  <button
                    type="button"
                    aria-pressed={viewMode === 'card'}
                    onClick={() => saveProjectListViewMode('card')}
                    title={t('カード表示', 'Card view')}
                    aria-label={t('カード表示', 'Card view')}
                    className={`inline-flex size-7 cursor-pointer items-center justify-center rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-[var(--workspace-brand)] ${
                      viewMode === 'card'
                        ? 'bg-[var(--workspace-surface)] text-[var(--workspace-brand)] shadow-[0_1px_2px_rgb(0_0_0/0.06)]'
                        : 'text-[var(--workspace-muted)] hover:text-[var(--workspace-ink)]'
                    }`}
                  >
                    <LayoutGrid size={14} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-pressed={viewMode === 'list'}
                    onClick={() => saveProjectListViewMode('list')}
                    title={t('リスト表示', 'List view')}
                    aria-label={t('リスト表示', 'List view')}
                    className={`inline-flex size-7 cursor-pointer items-center justify-center rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-[var(--workspace-brand)] ${
                      viewMode === 'list'
                        ? 'bg-[var(--workspace-surface)] text-[var(--workspace-brand)] shadow-[0_1px_2px_rgb(0_0_0/0.06)]'
                        : 'text-[var(--workspace-muted)] hover:text-[var(--workspace-ink)]'
                    }`}
                  >
                    <List size={14} aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Label Manager Dialog */}
      <Dialog open={manager !== null} onOpenChange={open => { if (!open && !busy) setManager(null) }}>
        {manager && (
          <DialogContent className="sm:max-w-lg" showCloseButton={!busy}>
            <DialogHeader><DialogTitle>{t('ラベルを作成・管理', 'Create & Manage Labels')}</DialogTitle></DialogHeader>
            {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
            {(busy || notice) && <p role="status" className="text-xs text-slate-500">{busy ? t('保存中…', 'Saving...') : notice}</p>}
            <form
              className="flex gap-2"
              onSubmit={async e => {
                e.preventDefault()
                if (await save({ type: 'category', kind: manager, id: editingId || crypto.randomUUID(), name })) {
                  setName('')
                  setEditingId('')
                }
              }}
            >
              <Input
                aria-label={t('ラベル名', 'Label name')}
                placeholder={t('名前（40文字以内）', 'Name (max 40 chars)')}
                maxLength={40}
                value={name}
                onChange={e => setName(e.target.value)}
                required
                disabled={busy}
              />
              <Button type="submit" disabled={busy || !name.trim()}>
                {editingId ? t('名前を保存', 'Save Name') : t('作成', 'Create')}
              </Button>
              {editingId && (
                <Button type="button" variant="ghost" onClick={() => { setName(''); setEditingId('') }}>
                  {t('取消', 'Cancel')}
                </Button>
              )}
            </form>
            <ul className="max-h-[calc(var(--app-vh)*50)] space-y-1 overflow-y-auto">
              {organization[manager].map(item => (
                <li key={item.id} className="flex items-center justify-between gap-2 text-sm">
                  <span className="truncate">{item.name}</span>
                  <div className="flex shrink-0 gap-1">
                    <Button variant="ghost" size="sm" disabled={busy} onClick={() => { setEditingId(item.id); setName(item.name) }}>
                      {t('名前変更', 'Rename')}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      onClick={async () => {
                        if (!window.confirm(t(`「${item.name}」を削除します。プロジェクト自体は削除されません。よろしいですか？`, `Delete label "${item.name}"? Projects will not be deleted.`))) return
                        if (await save({ type: 'delete', kind: manager, id: item.id })) { setName(''); setEditingId('') }
                      }}
                    >
                      {t('削除', 'Delete')}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
            <DialogFooter>
              <Button variant="outline" disabled={busy} onClick={() => setManager(null)}>{t('閉じる', 'Close')}</Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>

      <Dialog open={driveSave !== null} onOpenChange={open => { if (!open) setDriveSave(null) }}>
        {driveSave && <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>{t('Google Driveに追加', 'Add to Google Drive')}</DialogTitle></DialogHeader>
          <form className="space-y-4" onSubmit={event => { event.preventDefault(); void confirmDriveSave() }}>
            <Input aria-label={t('保存するファイル名', 'File name')} value={driveSave.name} onChange={event => setDriveSave({ ...driveSave, name: event.target.value })} required />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDriveSave(null)}>{t('取消', 'Cancel')}</Button>
              <Button type="submit" disabled={!driveSave.name.trim()}>{t('保存先を選ぶ', 'Choose folder')}</Button>
            </DialogFooter>
          </form>
        </DialogContent>}
      </Dialog>

      {!manager && error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      {savedDriveId && <p role="status" className="text-sm">
        {t('Google Driveに追加しました。', 'Added to Google Drive.')} {' '}
        <a className="underline" href={`https://drive.google.com/open?id=${encodeURIComponent(savedDriveId)}`} target="_blank" rel="noreferrer">{t('Driveでファイルを表示', 'Show file in Drive')}</a>
      </p>}

      {/* Result & Feedback Bar */}
      <div className="flex min-h-5 items-center justify-between gap-2 px-0.5 text-xs tabular-nums text-[var(--workspace-muted)]">
        <p role="status" className="truncate">
          {t(
            `${activeStatusLabel}${activeLabelName ? ` / #${activeLabelName}` : ''}：${filteredProjects.length}件`,
            `${activeStatusLabel}${activeLabelName ? ` / #${activeLabelName}` : ''}: ${filteredProjects.length}`,
          )}
        </p>
        {!manager && (busy || notice) && (
          <span role="status" className="shrink-0">
            {busy ? t('保存中…', 'Saving...') : notice}
          </span>
        )}
      </div>

      {/* Empty State */}
      {filteredProjects.length === 0 && (
        <div className="workspace-surface workspace-border rounded-xl border border-dashed px-4 py-10 text-center">
          <p className="text-sm font-medium text-slate-700">
            {visibleProjects.length
              ? t('一致するプロジェクトがありません。', 'No matching projects.')
              : t('プロジェクトがまだありません。', 'No projects yet.')}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {visibleProjects.length
              ? t('検索語やステータス・ラベルの絞り込み条件を変更してください。', 'Try adjusting your search or filter criteria.')
              : t('「新規プロジェクト作成」から始めてください。', 'Click "New Project" to get started.')}
          </p>
        </div>
      )}

      {/* List View */}
      {filteredProjects.length > 0 && viewMode === 'list' && (
        <div className="workspace-surface workspace-border overflow-x-auto rounded-xl border">
          <table className="w-full min-w-[600px] border-collapse text-left">
            <thead>
              <tr className="workspace-border border-b bg-slate-50 text-xs text-slate-500">
                <th className={isCompact ? 'w-9 px-2.5 py-1.5' : 'w-10 px-3.5 py-2.5'}>
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={toggleSelectAllVisible}
                    disabled={busy}
                    aria-label={t('表示中のプロジェクトをすべて選択', 'Select all visible projects')}
                    className="size-3.5 cursor-pointer rounded accent-[var(--workspace-brand)]"
                  />
                </th>
                <th className={`${isCompact ? 'px-2.5 py-1.5' : 'px-3.5 py-2.5'} font-medium`}>{t('工事番号 / プロジェクト名', 'Project')}</th>
                <th className={`${isCompact ? 'px-2.5 py-1.5' : 'px-3.5 py-2.5'} font-medium`}>{t('クライアント', 'Client')}</th>
                <th className={`${isCompact ? 'px-2.5 py-1.5' : 'px-3.5 py-2.5'} font-medium`}>{t('状態', 'Status')}</th>
                <th className={`${isCompact ? 'px-2.5 py-1.5' : 'px-3.5 py-2.5'} font-medium`}>{t('ラベル', 'Labels')}</th>
                <th className={isCompact ? 'w-10 px-2.5 py-1.5' : 'w-12 px-3.5 py-2.5'}><span className="sr-only">{t('操作', 'Actions')}</span></th>
              </tr>
            </thead>
            <tbody className="text-xs [&>tr]:border-b [&>tr]:border-[var(--workspace-edge)] [&>tr:last-child]:border-b-0">
              {filteredProjects.map(project => {
                const color = project.color || '#6366F1'
                const isSelected = selectedIds.includes(project.id)
                const isProjectArchived = organization.archivedProjectIds?.includes(project.id) ?? false
                const projectLabels = organization.labels.filter(item =>
                  organization.assignments.find(a => a.projectId === project.id)?.labelIds.includes(item.id),
                )
                const cellPad = isCompact ? 'px-2.5 py-1.5' : 'px-3.5 py-2.5'
                return (
                  <tr
                    key={project.id}
                    data-selected={isSelected}
                    className={`transition-colors hover:bg-[var(--workspace-hover)] ${isSelected ? 'bg-[var(--workspace-soft)]' : ''}`}
                  >
                    <td className={cellPad}>
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelection(project.id)}
                        disabled={busy}
                        aria-label={t(`${project.name}を選択`, `Select ${project.name}`)}
                        className="size-3.5 cursor-pointer rounded accent-[var(--workspace-brand)]"
                      />
                    </td>
                    <td className={cellPad}>
                      <Link
                        href={`/projects/${project.id}`}
                        onClick={() => setCurrentProject(project)}
                        className="group flex min-w-0 items-center gap-2 font-medium text-[var(--workspace-ink)] hover:text-[var(--workspace-brand)] focus-visible:outline-2 focus-visible:outline-[var(--workspace-brand)]"
                      >
                        <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} aria-hidden="true" />
                        {project.project_number && (
                          <span className="shrink-0 font-mono text-xs font-semibold text-slate-600">
                            {project.project_number}
                          </span>
                        )}
                        <span className="max-w-[15rem] truncate font-semibold">{project.name}</span>
                      </Link>
                    </td>
                    <td className={`${cellPad} max-w-[11rem] truncate text-slate-500`}>
                      {project.client_name || '—'}
                    </td>
                    <td className={cellPad}>
                      <div className="flex flex-wrap items-center gap-1">
                        <Badge variant={STATUS_VARIANTS[project.status]}>{statusLabels[project.status]}</Badge>
                        {isProjectArchived && <Badge variant="outline">{t('アーカイブ', 'Archived')}</Badge>}
                      </div>
                    </td>
                    <td className={cellPad}>
                      <div className="flex flex-wrap gap-1">
                        {projectLabels.map(item => (
                          <Badge key={item.id} variant="secondary">{item.name}</Badge>
                        ))}
                      </div>
                    </td>
                    <td className={`${cellPad} text-right`}>
                      <ProjectQuickMenu
                        project={project}
                        driveReady={identityReady && pickerReady && !driveBusy}
                        onShortcut={action => handleShortcut(project, action)}
                        isArchived={isProjectArchived}
                        canDelete={project.owner_id === currentUserId}
                        busy={busy}
                        organization={organization}
                        onOpen={() => { setCurrentProject(project); router.push(`/projects/${project.id}`) }}
                        onToggleArchive={() => void save({ type: 'archive', projectId: project.id, archived: !isProjectArchived })}
                        onToggleLabel={(labelId, checked) => void assignLabel([project], labelId, checked)}
                        onOpenLabelManager={() => { setManager('labels'); setEditingId(''); setName('') }}
                        onDelete={() => void deleteProjects([project])}
                      />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Card Grid View */}
      {filteredProjects.length > 0 && viewMode === 'card' && (
        <ul
          className={
            isCompact
              ? 'grid gap-2.5 grid-cols-[repeat(auto-fill,minmax(min(100%,17rem),1fr))]'
              : 'grid gap-4 grid-cols-[repeat(auto-fill,minmax(min(100%,20rem),1fr))]'
          }
        >
          {filteredProjects.map((project) => {
            const color = project.color || '#6366F1'
            const isSelected = selectedIds.includes(project.id)
            const isProjectArchived = organization.archivedProjectIds?.includes(project.id) ?? false
            const projectLabels = organization.labels.filter(item =>
              organization.assignments.find(a => a.projectId === project.id)?.labelIds.includes(item.id),
            )
            return (
              <li key={project.id} className="min-w-0">
                <article
                  data-selected={isSelected}
                  className={`workspace-project-card group relative flex flex-col overflow-hidden rounded-xl border border-[var(--workspace-edge)] bg-[var(--workspace-surface)] shadow-[0_1px_2px_rgb(0_0_0/0.04)] transition-[box-shadow,border-color,background-color] duration-150 hover:shadow-[0_6px_16px_-4px_rgb(0_0_0/0.08)] ${
                    isCompact ? 'min-h-[7.75rem]' : 'min-h-40'
                  }`}
                >
                  <div
                    className={`flex shrink-0 items-center justify-between gap-2 border-b ${
                      isCompact ? 'min-h-8 px-3 py-1.5' : 'min-h-10 px-3.5 py-2'
                    }`}
                    style={{
                      background: `linear-gradient(90deg, color-mix(in srgb, ${color} 10%, var(--workspace-surface, white)), color-mix(in srgb, ${color} 3%, var(--workspace-surface, white)))`,
                      borderColor: `color-mix(in srgb, ${color} 16%, var(--workspace-edge, #dce3ee))`,
                    }}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} aria-hidden="true" />
                      {project.project_number && (
                        <span className="truncate font-mono text-xs font-semibold text-[var(--workspace-ink)]">
                          {project.project_number}
                        </span>
                      )}
                      {project.status !== 'active' && (
                        <Badge variant={STATUS_VARIANTS[project.status]}>{statusLabels[project.status]}</Badge>
                      )}
                      {isProjectArchived && project.status === 'active' && (
                        <Badge variant="outline">{t('アーカイブ', 'Archived')}</Badge>
                      )}
                    </div>
                    <div className="card-control relative z-10 flex shrink-0 items-center gap-1">
                      <ProjectQuickMenu
                        project={project}
                        driveReady={identityReady && pickerReady && !driveBusy}
                        onShortcut={action => handleShortcut(project, action)}
                        isArchived={isProjectArchived}
                        canDelete={project.owner_id === currentUserId}
                        busy={busy}
                        organization={organization}
                        onOpen={() => { setCurrentProject(project); router.push(`/projects/${project.id}`) }}
                        onToggleArchive={() => void save({ type: 'archive', projectId: project.id, archived: !isProjectArchived })}
                        onToggleLabel={(labelId, checked) => void assignLabel([project], labelId, checked)}
                        onOpenLabelManager={() => { setManager('labels'); setEditingId(''); setName('') }}
                        onDelete={() => void deleteProjects([project])}
                      />
                      <label
                        className="inline-flex size-6 cursor-pointer items-center justify-center rounded-md transition-colors hover:bg-black/5 dark:hover:bg-white/10"
                        onClick={e => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelection(project.id)}
                          disabled={busy}
                          aria-label={t(`${project.name}を選択`, `Select ${project.name}`)}
                          className="size-3.5 cursor-pointer rounded accent-[var(--workspace-brand)] opacity-60 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 checked:opacity-100"
                        />
                      </label>
                    </div>
                  </div>

                  <div className={`flex min-h-0 flex-1 flex-col ${isCompact ? 'gap-1.5 px-3 py-2' : 'gap-2 px-3.5 py-3'}`}>
                    <h2 className={`${isCompact ? 'min-h-8 text-xs leading-4' : 'min-h-10 text-sm leading-5'} font-semibold tracking-[-0.01em] text-[var(--workspace-ink)] transition-colors group-hover:text-[var(--workspace-brand)] line-clamp-2 [overflow-wrap:anywhere]`}>
                      <Link
                        href={`/projects/${project.id}`}
                        onClick={() => setCurrentProject(project)}
                        className="card-primary-link after:absolute after:inset-0 after:z-0 focus-visible:outline-none"
                      >
                        {project.name}
                      </Link>
                    </h2>

                    {project.client_name && (
                      <p className="flex min-w-0 items-center gap-1.5 text-xs text-[var(--workspace-muted)]">
                        <Building2 size={13} className="shrink-0" aria-hidden="true" />
                        <span className="truncate">{project.client_name}</span>
                      </p>
                    )}

                    <div className={`mt-auto flex items-center justify-between gap-2 ${isCompact ? 'min-h-5 pt-1' : 'min-h-6 pt-2'}`}>
                      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                        {projectLabels.map(item => (
                          <Badge key={item.id} variant="secondary">{item.name}</Badge>
                        ))}
                      </div>
                      <ArrowRight
                        size={14}
                        aria-hidden="true"
                        className="pointer-events-none shrink-0 -translate-x-1 text-[var(--workspace-brand)] opacity-0 transition-all duration-150 group-hover:translate-x-0 group-hover:opacity-100 group-focus-within:translate-x-0 group-focus-within:opacity-100"
                      />
                    </div>
                  </div>
                </article>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
