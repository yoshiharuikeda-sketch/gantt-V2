'use client'

import { useEffect, useRef, useState } from 'react'
import Script from 'next/script'
import { useQuery } from '@tanstack/react-query'
import { ExternalLink, FileText, Folder, Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useT } from '@/components/i18n/LocaleController'
import { driveEnabled, pickDriveMaterials } from '@/lib/drive'
import { driveMaterialUrl, maxDriveMaterialsPerSelection } from '@/lib/utils/driveMaterials'
import { orderHierarchy } from '@/lib/utils/taskHierarchy'
import type { ProjectDriveMaterial, Task, UserRole } from '@/types/database'

interface Props {
  projectId: string
  userId: string
  role: UserRole
  tasks: Task[]
  taskId: string | null
  onChangeTask: (id: string | null) => void
  onClose: () => void
}

async function materialRequest<T>(url: string, options?: RequestInit) {
  const response = await fetch(url, { ...options, cache: 'no-store' })
  const result = await response.json()
  if (!response.ok) throw new Error(typeof result.error === 'string' ? result.error : 'Could not load materials')
  return result as T
}

export function DriveMaterialsPanel({ projectId, userId, role, tasks, taskId, onChangeTask, onClose }: Props) {
  const t = useT()
  const canManage = role === 'owner' || role === 'editor'
  const canReadProject = canManage || role === 'viewer'
  const validScope = taskId === null ? canReadProject : tasks.some(task => task.id === taskId)
  const endpoint = `/api/projects/${projectId}/drive-materials${taskId === null ? '' : `?taskId=${encodeURIComponent(taskId)}`}`
  const query = useQuery({
    queryKey: ['drive-materials', userId, projectId, taskId],
    queryFn: ({ signal }) => materialRequest<{ data: ProjectDriveMaterial[] }>(endpoint, { signal }),
    enabled: validScope,
    retry: false,
    refetchOnMount: 'always',
  })
  const [identityReady, setIdentityReady] = useState(false)
  const [pickerReady, setPickerReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])

  const ordered = orderHierarchy(tasks)
  const taskOption = (task: typeof ordered[number]) => (
    <option key={task.id} value={task.id}>
      {'—'.repeat(task.depth)}{task.name || t('名称未設定', 'Untitled')}
    </option>
  )
  const loadError = () => setError(t('Google Driveを読み込めません。', 'Could not load Google Drive.'))

  async function add() {
    if (busy || !canManage || !validScope || !query.isSuccess) return
    setBusy(true)
    setError('')
    try {
      const picked = await pickDriveMaterials()
      if (!picked || !alive.current) return
      await materialRequest(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ materials: picked }) })
      await query.refetch()
    } catch (cause) {
      if (alive.current) setError(cause instanceof Error ? cause.message : t('関連資料を登録できませんでした。', 'Could not add materials.'))
    } finally {
      if (alive.current) setBusy(false)
    }
  }

  async function remove(id: string) {
    if (busy || !canManage || !validScope) return
    setBusy(true)
    setError('')
    const params = new URLSearchParams({ materialId: id })
    if (taskId !== null) params.set('taskId', taskId)
    try {
      await materialRequest(`/api/projects/${projectId}/drive-materials?${params}`, { method: 'DELETE' })
      await query.refetch()
    } catch (cause) {
      if (alive.current) setError(cause instanceof Error ? cause.message : t('関連資料のリンクを解除できませんでした。', 'Could not unlink material.'))
    } finally {
      if (alive.current) setBusy(false)
    }
  }

  const materials = query.data?.data ?? []
  return (
    <section aria-label={t('関連資料', 'Related materials')} className="workspace-surface workspace-border shrink-0 max-h-[40vh] overflow-auto border-b px-3 py-3 sm:px-4">
      {canManage && driveEnabled && <>
        <Script src="https://accounts.google.com/gsi/client" onReady={() => setIdentityReady(true)} onError={loadError} />
        <Script src="https://apis.google.com/js/api.js" onReady={() => gapi.load('picker', { callback: () => setPickerReady(true), onerror: loadError })} onError={loadError} />
      </>}
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="mr-1 text-sm font-semibold">{t('関連資料', 'Related materials')}</h3>
        <select
          aria-label={t('資料の紐付け先', 'Material target')}
          className="max-w-full min-w-0 rounded-md border border-input bg-background px-2 py-1 text-xs sm:max-w-80"
          value={taskId ?? ''}
          disabled={busy}
          onChange={event => onChangeTask(event.target.value || null)}
        >
          {canReadProject && <option value="">{t('プロジェクト全体', 'Whole project')}</option>}
          {!validScope && <option value={taskId ?? ''} disabled>{t('対象を選択してください', 'Select a target')}</option>}
          <optgroup label={t('サイドタスク', 'Side tasks')}>{ordered.filter(task => task.is_side_task).map(taskOption)}</optgroup>
          <optgroup label={t('タスク', 'Tasks')}>{ordered.filter(task => !task.is_side_task).map(taskOption)}</optgroup>
        </select>
        {canManage && driveEnabled && <Button size="sm" variant="outline" disabled={!identityReady || !pickerReady || !query.isSuccess || busy || !validScope} onClick={() => void add()}>
          <Plus className="size-4" />{t('Driveから追加', 'Add from Drive')}
        </Button>}
        {validScope && <Button variant="ghost" size="sm" disabled={busy || query.isFetching} onClick={() => void query.refetch()}>{t('再取得', 'Refresh')}</Button>}
        <Button className="ml-auto" variant="ghost" size="icon-sm" onClick={onClose} disabled={busy} aria-label={t('関連資料を閉じる', 'Close related materials')}><X className="size-4" /></Button>
      </div>
      {canManage && !driveEnabled && <p className="mt-2 text-xs text-muted-foreground">{t('Google Drive連携は未設定です。', 'Google Drive is not configured.')}</p>}
      {!validScope ? <p className="mt-2 text-xs text-muted-foreground">{t('閲覧可能なタスクを選択してください。', 'Select a visible task.')}</p>
        : query.isPending ? <p role="status" className="mt-2 text-xs text-muted-foreground">{t('読み込み中…', 'Loading…')}</p>
          : query.isError ? <p role="alert" className="mt-2 text-xs text-destructive">{query.error.message}</p>
            : <>
              {materials.length ? <ul className="mt-2 divide-y divide-border rounded-md border border-border">
                {materials.map(material => (
                  <li key={material.id} className="flex min-w-0 items-center gap-2 px-2 py-1.5 text-xs">
                    {material.mime_type === 'application/vnd.google-apps.folder' ? <Folder className="size-4 shrink-0 text-amber-600" /> : <FileText className="size-4 shrink-0 text-muted-foreground" />}
                    <a href={driveMaterialUrl(material)} target="_blank" rel="noopener noreferrer" className="flex min-w-0 flex-1 items-center gap-1 text-indigo-600 hover:underline dark:text-indigo-300" title={material.name}>
                      <span className="truncate">{material.name}</span><ExternalLink className="size-3 shrink-0" />
                    </a>
                    {canManage && <Button size="sm" variant="ghost" disabled={busy} onClick={() => void remove(material.id)} aria-label={t(`${material.name}のリンクを解除`, `Unlink ${material.name}`)}>{t('リンク解除', 'Unlink')}</Button>}
                  </li>
                ))}
              </ul> : <p className="mt-2 text-xs text-muted-foreground">{t('関連資料はまだありません。', 'No related materials yet.')}</p>}
              <p className="mt-2 text-xs text-muted-foreground">{t(`Driveの共有設定に従って開きます。一度に${maxDriveMaterialsPerSelection}件まで登録できます。`, `Opening follows Drive sharing settings. Add up to ${maxDriveMaterialsPerSelection} items at once.`)}</p>
            </>}
      {busy && <p role="status" className="mt-2 text-xs text-muted-foreground">{t('処理中…', 'Working…')}</p>}
      {error && <p role="alert" className="mt-2 text-xs text-destructive">{error}</p>}
    </section>
  )
}
