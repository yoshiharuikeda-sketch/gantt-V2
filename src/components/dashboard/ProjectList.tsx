'use client'

import { useEffect, useRef, useState } from 'react'
import { Archive, ArchiveRestore, ArrowRight, Building2, Tag, Layers, CirclePlay, Trash2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useProjectStore } from '@/store/projectStore'
import { matchesProjectView, type Organization } from '@/lib/utils/dashboardOrganization'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuCheckboxItem, DropdownMenuItem } from '@/components/ui/dropdown-menu'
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

export function ProjectList({ projects, initialOrganization, currentUserId }: ProjectListProps) {
  const t = useT()
  const router = useRouter()
  const statusLabels: Record<ProjectStatus, string> = {
    active: t('進行中', 'Active'),
    completed: t('完了', 'Completed'),
    archived: t('アーカイブ', 'Archived'),
  }
  const setCurrentProject = useProjectStore((s) => s.setCurrentProject)
  const setProjects = useProjectStore((s) => s.setProjects)

  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [deletedIds, setDeletedIds] = useState<string[]>([])
  const visibleProjects = projects.filter(project => !deletedIds.includes(project.id))
  const [organization, setOrganization] = useState(initialOrganization)
  const [label, setLabel] = useState('active')
  const [busy, setBusy] = useState(false)
  const saving = useRef(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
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
        setLabel(value => ['all', 'active', 'archived'].includes(value) || updated.labels.some(item => `label:${item.id}` === value) ? value : 'all')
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
        setLabel(value => ['all', 'active', 'archived'].includes(value) || latest.labels.some(item => `label:${item.id}` === value) ? value : 'all')
      }
      if (!response.ok) throw new Error(json.error ?? t('保存できませんでした。', 'Failed to save.'))
      setNotice(t('保存しました', 'Saved'))
      return true
    } catch (error) {
      setError(error instanceof Error ? error.message : t('保存できませんでした。', 'Failed to save.'))
      return false
    } finally { saving.current = false; setBusy(false) }
  }

  const filteredProjects = visibleProjects.filter(project => matchesProjectView(project, organization, label))
  const selected = filteredProjects.filter(project => selectedIds.includes(project.id))
  const hasSelection = selected.length > 0
  const archived = hasSelection && selected.every(project => organization.archivedProjectIds?.includes(project.id))
  const canDelete = hasSelection && selected.every(project => project.owner_id === currentUserId)
  function toggleSelection(projectId: string) {
    setSelectedIds(ids => ids.includes(projectId) ? ids.filter(id => id !== projectId) : [...ids, projectId])
  }
  async function assignLabel(labelId: string, checked: boolean) {
    await save(selected.map(project => {
      const assignment = organization.assignments.find(item => item.projectId === project.id)
      const labelIds = assignment?.labelIds ?? []
      return { type: 'assign', projectId: project.id, folderId: assignment?.folderId ?? null,
        labelIds: checked ? [...new Set([...labelIds, labelId])] : labelIds.filter(id => id !== labelId) }
    }))
  }
  async function deleteSelected() {
    if (!canDelete || saving.current) return
    if (!window.confirm(t(
      `${selected.length}件のプロジェクトを完全に削除しますか？\n${selected.map(project => `・${project.name}`).join('\n')}\n工程表・保存履歴も削除され、全メンバーがこのプロジェクトから除外されます。この操作は取り消せません。`,
      `Permanently delete ${selected.length} project(s)?\n${selected.map(project => `- ${project.name}`).join('\n')}\nAll schedules and saved versions will be deleted and all members removed. This cannot be undone.`,
    ))) return
    saving.current = true
    refreshVersion.current++
    setBusy(true); setError(''); setNotice('')
    let completed = 0
    try {
      for (const project of selected) {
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
  const views = [
    { id: 'all', name: t('すべて', 'All'), icon: Layers },
    { id: 'active', name: t('進行中', 'Active'), icon: CirclePlay, Trash2 },
    { id: 'archived', name: t('アーカイブ', 'Archived'), icon: Archive },
    ...organization.labels.map(item => ({ id: `label:${item.id}`, name: item.name, icon: Tag })),
  ]

  // サーバーから受け取ったプロジェクトをマウント時にストアへ同期する
  useEffect(() => {
    setProjects(projects.filter(project => !deletedIds.includes(project.id)))
  }, [projects, deletedIds, setProjects])

  function handleClick(project: Project) {
    setCurrentProject(project)
    router.push(`/projects/${project.id}`)
  }

  return (
    <div className="space-y-5">
      <div className="workspace-border border-b pb-3">
        <div className="flex flex-wrap items-center gap-2">
        <nav aria-label={t('プロジェクトの分類', 'Project categories')} className="flex min-w-0 flex-1 flex-wrap gap-1">
          {views.map(view => <button key={view.id} type="button" aria-pressed={label === view.id}
            disabled={busy} onClick={() => { setLabel(view.id); setSelectedIds([]) }}
            className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-indigo-500 ${label === view.id ? 'bg-indigo-50 text-indigo-700 font-semibold' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-900'}`}>
            <view.icon size={14} aria-hidden="true" />{view.name}
            <span className="min-w-4 text-center text-[10px] tabular-nums opacity-70">{visibleProjects.filter(project => matchesProjectView(project, organization, view.id)).length}</span>
          </button>)}
        </nav>
        <Button variant="ghost" size="sm" className="h-7 shrink-0 px-2 text-xs text-slate-500" onClick={() => { setManager('labels'); setEditingId(''); setName('') }}>{t('ラベルを作成・管理', 'Manage Labels')}</Button>
        </div>
        <Dialog open={manager !== null} onOpenChange={open => { if (!open && !busy) setManager(null) }}>
        {manager && <DialogContent className="sm:max-w-lg" showCloseButton={!busy}>
          <DialogHeader><DialogTitle>{t('ラベルを作成・管理', 'Create & Manage Labels')}</DialogTitle></DialogHeader>
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
          {(busy || notice) && <p role="status" className="text-xs text-slate-500">{busy ? t('保存中…', 'Saving...') : notice}</p>}
          <form className="flex gap-2" onSubmit={async e => {
            e.preventDefault()
            if (await save({ type: 'category', kind: manager, id: editingId || crypto.randomUUID(), name })) { setName(''); setEditingId('') }
          }}>
            <Input aria-label={t('ラベル名', 'Label name')} placeholder={t('名前（40文字以内）', 'Name (max 40 chars)')} maxLength={40} value={name} onChange={e => setName(e.target.value)} required disabled={busy} />
            <Button type="submit" disabled={busy || !name.trim()}>{editingId ? t('名前を保存', 'Save Name') : t('作成', 'Create')}</Button>
            {editingId && <Button type="button" variant="ghost" onClick={() => { setName(''); setEditingId('') }}>{t('取消', 'Cancel')}</Button>}
          </form>
          <ul className="max-h-[calc(var(--app-vh)*50)] space-y-1 overflow-y-auto">{organization[manager].map(item => <li key={item.id} className="flex items-center justify-between gap-2 text-sm">
            <span className="truncate">{item.name}</span><div className="flex shrink-0 gap-1">
              <Button variant="ghost" size="sm" disabled={busy} onClick={() => { setEditingId(item.id); setName(item.name) }}>{t('名前変更', 'Rename')}</Button>
              <Button variant="ghost" size="sm" disabled={busy} onClick={async () => {
                if (!window.confirm(t(`「${item.name}」を削除します。プロジェクト自体は削除されません。よろしいですか？`, `Delete label "${item.name}"? Projects will not be deleted.`))) return
                if (await save({ type: 'delete', kind: manager, id: item.id })) { setName(''); setEditingId('') }
              }}>{t('削除', 'Delete')}</Button>
            </div>
          </li>)}</ul>
          <DialogFooter><Button variant="outline" disabled={busy} onClick={() => setManager(null)}>{t('閉じる', 'Close')}</Button></DialogFooter>
        </DialogContent>}
        </Dialog>
      </div>
      {!manager && error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      {!manager && (busy || notice) && <p role="status" className="text-xs text-slate-500">{busy ? t('保存中…', 'Saving...') : notice}</p>}
      <h2 className="text-sm font-semibold text-slate-700">{t(`${views.find(view => view.id === label)?.name}（${filteredProjects.length}件）`, `${views.find(view => view.id === label)?.name} (${filteredProjects.length})`)}</h2>
      <div role="group" aria-label={t('選択したプロジェクトの操作', 'Selected project actions')} className="flex items-center gap-2 rounded-lg border bg-white px-3 py-2">
        <Button variant="outline" size="icon-sm" disabled={busy || !hasSelection}
          title={archived ? t('アーカイブから戻す', 'Unarchive') : t('アーカイブ', 'Archive')} aria-label={archived ? t('アーカイブから戻す', 'Unarchive') : t('アーカイブ', 'Archive')}
          onClick={async () => { if (hasSelection && await save(selected.map(project => ({ type: 'archive', projectId: project.id, archived: !archived })))) setSelectedIds([]) }}>
          {archived ? <ArchiveRestore size={14} /> : <Archive size={14} />}
        </Button>
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="outline" size="icon-sm" />} title={t('ラベルを選択', 'Assign labels')} aria-label={t('ラベルを選択', 'Assign labels')} disabled={busy || !hasSelection}>
                <Tag size={14} />
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                {organization.labels.length === 0 && <DropdownMenuItem onClick={() => { setManager('labels'); setEditingId(''); setName('') }}>{t('ラベルを作成', 'Create label')}</DropdownMenuItem>}
                {organization.labels.map(item => {
                  return <DropdownMenuCheckboxItem key={item.id} checked={hasSelection && selected.every(project => organization.assignments.some(assignment => assignment.projectId === project.id && assignment.labelIds.includes(item.id)))}
                    disabled={busy || !hasSelection} closeOnClick={false}
                    onCheckedChange={checked => void assignLabel(item.id, checked)}>
                    {item.name}
                  </DropdownMenuCheckboxItem>
                })}
              </DropdownMenuContent>
            </DropdownMenu>
        <Button variant="destructive" size="icon-sm" disabled={busy || !canDelete}
          title={hasSelection && !canDelete ? t('削除はプロジェクト所有者のみ可能です', 'Only project owners can delete projects') : t('削除', 'Delete')} aria-label={t('プロジェクトを削除', 'Delete project')}
          onClick={() => void deleteSelected()}><Trash2 size={14} /></Button>
        <span className="min-w-0 truncate text-xs text-slate-500">{hasSelection ? t(`選択中: ${selected.length}件`, `Selected: ${selected.length}`) : t('プロジェクトを選択してください', 'Select a project')}</span>
      </div>
      {filteredProjects.length === 0 && <p className="text-sm text-slate-500 py-8 text-center">{projects.length ? t('この分類のプロジェクトはありません。', 'No projects in this category.') : t('プロジェクトがまだありません。「新規プロジェクト作成」から始めてください。', 'No projects yet. Click "New Project" to get started.')}</p>}
    <ul className="flex flex-wrap gap-4">
      {filteredProjects.map((project) => {
        const color = project.color || '#6366F1'
        const isSelected = selectedIds.includes(project.id)
        const projectLabels = organization.labels.filter(item =>
          organization.assignments.find(a => a.projectId === project.id)?.labelIds.includes(item.id)
        )
        return (
          <li
            key={project.id}
            data-selected={isSelected}
            className={`workspace-project-card group relative flex min-h-44 w-[22.75rem] min-w-0 max-w-full flex-col overflow-hidden rounded-xl border bg-white shadow-xs transition-[transform,box-shadow,border-color,background-color] duration-150 hover:-translate-y-0.5 hover:shadow-md ${
              isSelected ? 'border-indigo-500 ring-2 ring-indigo-200' : 'border-slate-200'
            }`}
          >
            <button
              onClick={() => handleClick(project)}
              aria-label={t(`${project.name}を開く`, `Open ${project.name}`)}
              disabled={busy}
              className="absolute inset-0 h-full w-full cursor-pointer bg-transparent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-500"
            />
            <div
              className="pointer-events-none relative flex min-h-10 shrink-0 items-center justify-between gap-2 border-b px-3.5 py-2"
              style={{
                background: `linear-gradient(90deg, color-mix(in srgb, ${color} 16%, var(--workspace-surface, white)), color-mix(in srgb, ${color} 5%, var(--workspace-surface, white)))`,
                borderColor: `color-mix(in srgb, ${color} 22%, var(--workspace-edge, #dce3ee))`,
              }}
            >
              <div className="flex min-w-0 items-center gap-2">
                <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} aria-hidden="true" />
                {project.project_number && (
                  <span className="truncate font-mono text-xs font-semibold text-slate-800">
                    {project.project_number}
                  </span>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {project.status !== 'active' && (
                  <Badge variant={STATUS_VARIANTS[project.status]}>{statusLabels[project.status]}</Badge>
                )}
                <label
                  className="pointer-events-auto -m-1 inline-flex cursor-pointer items-center justify-center rounded p-1"
                  onClick={e => e.stopPropagation()}
                >
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => toggleSelection(project.id)}
                    disabled={busy}
                    aria-label={t(`${project.name}を選択`, `Select ${project.name}`)}
                    className="size-3.5 cursor-pointer rounded accent-indigo-600"
                  />
                </label>
              </div>
            </div>

            <div className="pointer-events-none relative flex min-h-0 flex-1 flex-col gap-2 px-3.5 py-3">
              <h3 className="min-h-10 text-sm leading-5 font-semibold text-slate-900 transition-colors group-hover:text-indigo-700 line-clamp-2 [overflow-wrap:anywhere]">
                {project.name}
              </h3>

              {project.client_name && (
                <p className="flex min-w-0 items-center gap-1.5 text-xs text-slate-500">
                  <Building2 size={13} className="shrink-0 opacity-70" aria-hidden="true" />
                  <span className="truncate">{project.client_name}</span>
                </p>
              )}

              <div className="mt-auto flex min-h-6 items-center justify-between gap-2 pt-2">
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                  {projectLabels.map(item => (
                    <Badge key={item.id} variant="secondary">{item.name}</Badge>
                  ))}
                </div>
                <ArrowRight
                  size={14}
                  aria-hidden="true"
                  className="shrink-0 -translate-x-1 text-indigo-600 opacity-0 transition-all duration-150 group-hover:translate-x-0 group-hover:opacity-100"
                />
              </div>
            </div>
          </li>
        )
      })}
    </ul>
    </div>
  )
}
