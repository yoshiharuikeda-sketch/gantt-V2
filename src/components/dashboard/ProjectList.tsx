'use client'

import { useEffect, useRef, useState } from 'react'
import { Archive, ArchiveRestore, Tag, Layers, CirclePlay, Trash2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useProjectStore } from '@/store/projectStore'
import { matchesProjectView, type Organization } from '@/lib/utils/dashboardOrganization'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuCheckboxItem, DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { Badge } from '@/components/ui/badge'
import type { Project, ProjectStatus } from '@/types/database'

const STATUS_LABELS: Record<ProjectStatus, string> = {
  active: '進行中',
  completed: '完了',
  archived: 'アーカイブ',
}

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
  const router = useRouter()
  const setCurrentProject = useProjectStore((s) => s.setCurrentProject)
  const setProjects = useProjectStore((s) => s.setProjects)

  const [selectedId, setSelectedId] = useState<string | null>(null)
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

  async function save(operation: Record<string, unknown>) {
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
      if (!response.ok) throw new Error(json.error ?? '保存できませんでした。')
      const updated = json.data as Organization
      setOrganization(updated)
      setNotice('保存しました')
      return true
    } catch (error) {
      setError(error instanceof Error ? error.message : '保存できませんでした。')
      return false
    } finally { saving.current = false; setBusy(false) }
  }

  const filteredProjects = visibleProjects.filter(project => matchesProjectView(project, organization, label))
  const selected = filteredProjects.find(project => project.id === selectedId)
  const archived = !!selected && !!organization.archivedProjectIds?.includes(selected.id)
  const assignment = organization.assignments.find(item => item.projectId === selected?.id)
  async function deleteSelected() {
    if (!selected || saving.current || selected.owner_id !== currentUserId) return
    if (!window.confirm(`「${selected.name}」を完全に削除しますか？\n工程表・保存履歴も削除され、全メンバーがこのプロジェクトから除外されます。この操作は取り消せません。`)) return
    saving.current = true
    refreshVersion.current++
    setBusy(true); setError(''); setNotice('')
    try {
      const response = await fetch(`/api/projects/${selected.id}`, { method: 'DELETE' })
      const json = await response.json()
      if (!response.ok) throw new Error(json.error ?? '削除できませんでした。')
      setDeletedIds(prev => [...prev, selected.id])
      setProjects(useProjectStore.getState().projects.filter(project => project.id !== selected.id))
      if (useProjectStore.getState().currentProject?.id === selected.id) {
        useProjectStore.setState({ currentProject: null, members: [], currentUserRole: null, permissions: null })
      }
      setSelectedId(null)
      setNotice('プロジェクトを削除しました')
      router.refresh()
    } catch (error) {
      setError(error instanceof Error ? error.message : '削除できませんでした。')
    } finally { saving.current = false; setBusy(false) }
  }
  const views = [
    { id: 'all', name: 'すべてのプロジェクト', icon: Layers },
    { id: 'active', name: '進行中のプロジェクト', icon: CirclePlay, Trash2 },
    { id: 'archived', name: 'アーカイブ', icon: Archive },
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
      <div className="rounded-xl border border-slate-200/80 bg-white px-3 py-2">
        <div className="flex flex-wrap items-center gap-2">
        <nav aria-label="プロジェクトの分類" className="flex min-w-0 flex-1 flex-wrap gap-1">
          {views.map(view => <button key={view.id} type="button" aria-pressed={label === view.id}
            disabled={busy} onClick={() => { setLabel(view.id); setSelectedId(null) }}
            className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-indigo-500 ${label === view.id ? 'bg-indigo-50 text-indigo-700 font-semibold' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-900'}`}>
            <view.icon size={14} aria-hidden="true" />{view.name}
            <span className="min-w-4 text-center text-[10px] tabular-nums opacity-70">{visibleProjects.filter(project => matchesProjectView(project, organization, view.id)).length}</span>
          </button>)}
        </nav>
        <Button variant="ghost" size="sm" className="h-7 shrink-0 px-2 text-xs text-slate-500" onClick={() => { setManager('labels'); setEditingId(''); setName('') }}>ラベルを作成・管理</Button>
        </div>
        {manager && <div className="mt-2 border-t pt-3 pb-1 space-y-3">
          <div className="flex items-center justify-between"><h3 className="text-sm font-medium">ラベルの管理</h3><Button variant="ghost" size="sm" onClick={() => setManager(null)}>閉じる</Button></div>
          <form className="flex gap-2" onSubmit={async e => {
            e.preventDefault()
            if (await save({ type: 'category', kind: manager, id: editingId || crypto.randomUUID(), name })) { setName(''); setEditingId('') }
          }}>
            <Input aria-label="ラベル名" placeholder="名前（40文字以内）" maxLength={40} value={name} onChange={e => setName(e.target.value)} required disabled={busy} />
            <Button type="submit" disabled={busy || !name.trim()}>{editingId ? '名前を保存' : '作成'}</Button>
            {editingId && <Button type="button" variant="ghost" onClick={() => { setName(''); setEditingId('') }}>取消</Button>}
          </form>
          <ul className="space-y-1">{organization[manager].map(item => <li key={item.id} className="flex items-center justify-between gap-2 text-sm">
            <span className="truncate">{item.name}</span><div className="flex shrink-0 gap-1">
              <Button variant="ghost" size="sm" disabled={busy} onClick={() => { setEditingId(item.id); setName(item.name) }}>名前変更</Button>
              <Button variant="ghost" size="sm" disabled={busy} onClick={async () => {
                if (!window.confirm(`「${item.name}」を削除します。プロジェクト自体は削除されません。よろしいですか？`)) return
                if (await save({ type: 'delete', kind: manager, id: item.id })) { setName(''); setEditingId('') }
              }}>削除</Button>
            </div>
          </li>)}</ul>
        </div>}
      </div>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <p role="status" className="text-xs text-slate-500">{busy ? '保存中…' : notice}</p>
      <h2 className="text-sm font-semibold text-slate-700">{views.find(view => view.id === label)?.name}（{filteredProjects.length}件）</h2>
      <div role="group" aria-label="選択したプロジェクトの操作" className="flex items-center gap-2 rounded-lg border bg-white px-3 py-2">
        <Button variant="outline" size="icon-sm" disabled={busy || !selected}
          title={archived ? 'アーカイブから戻す' : 'アーカイブ'} aria-label={archived ? 'アーカイブから戻す' : 'アーカイブ'}
          onClick={async () => { if (selected && await save({ type: 'archive', projectId: selected.id, archived: !archived })) setSelectedId(null) }}>
          {archived ? <ArchiveRestore size={14} /> : <Archive size={14} />}
        </Button>
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="outline" size="icon-sm" />} title="ラベルを選択" aria-label={'ラベルを選択'} disabled={busy || !selected}>
                <Tag size={14} />
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                {organization.labels.length === 0 && <DropdownMenuItem onClick={() => { setManager('labels'); setEditingId(''); setName('') }}>ラベルを作成</DropdownMenuItem>}
                {organization.labels.map(item => {
                  return <DropdownMenuCheckboxItem key={item.id} checked={assignment?.labelIds.includes(item.id) ?? false}
                    disabled={busy || !selected} closeOnClick={false}
                    onCheckedChange={checked => selected && void save({ type: 'assign', projectId: selected.id, folderId: assignment?.folderId ?? null,
                      labelIds: checked ? [...(assignment?.labelIds ?? []), item.id] : (assignment?.labelIds ?? []).filter(id => id !== item.id) })}>
                    {item.name}
                  </DropdownMenuCheckboxItem>
                })}
              </DropdownMenuContent>
            </DropdownMenu>
        <Button variant="destructive" size="icon-sm" disabled={busy || !selected || selected.owner_id !== currentUserId}
          title={selected && selected.owner_id !== currentUserId ? '削除はプロジェクト所有者のみ可能です' : '削除'} aria-label="プロジェクトを削除"
          onClick={() => void deleteSelected()}><Trash2 size={14} /></Button>
        <span className="text-xs text-slate-500">{selected ? `選択中: ${selected.name}` : 'プロジェクトを選択してください'}</span>
      </div>
      {filteredProjects.length === 0 && <p className="text-sm text-slate-500 py-8 text-center">{projects.length ? 'この分類のプロジェクトはありません。' : 'プロジェクトがまだありません。「新規プロジェクト作成」から始めてください。'}</p>}
    <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {filteredProjects.map((project) => (
        <li key={project.id} className={`flex flex-col rounded-xl border bg-white overflow-hidden ${selected?.id === project.id ? 'border-indigo-500 ring-2 ring-indigo-200' : 'border-slate-200'}`}>
          <button
            onClick={() => setSelectedId(selectedId === project.id ? null : project.id)}
            aria-label={`${project.name}を選択`} aria-pressed={selected?.id === project.id} disabled={busy}
            className="w-full text-left bg-white p-5 hover:bg-indigo-50 transition-all group"
          >
            {/* カラーバー */}
            <div
              className="h-1 w-12 rounded-full mb-4"
              style={{ backgroundColor: project.color || '#6366F1' }}
            />

            <div className="flex items-start justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 group-hover:text-indigo-700 transition-colors line-clamp-2">
                {project.name}
              </h3>
              <Badge variant={STATUS_VARIANTS[project.status]}>
                {STATUS_LABELS[project.status]}
              </Badge>
            </div>

            {project.client_name && (
              <p className="mt-2 text-xs text-slate-500 truncate">
                クライアント: {project.client_name}
              </p>
            )}

            {project.project_number && (
              <p className="mt-1 text-xs text-slate-400">
                #{project.project_number}
              </p>
            )}
          </button>
          <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-slate-100 px-5 py-3">
            {organization.labels.filter(item => organization.assignments.find(a => a.projectId === project.id)?.labelIds.includes(item.id))
              .map(item => <Badge key={item.id} variant="secondary">{item.name}</Badge>)}
            <Button variant="ghost" size="sm" className="ml-auto" onClick={() => handleClick(project)}>工程表を開く</Button>
          </div>
        </li>
      ))}
    </ul>
    </div>
  )
}
