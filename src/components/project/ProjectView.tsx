'use client'

import { useEffect } from 'react'
import type { User } from '@supabase/supabase-js'
import { useTaskStore } from '@/store/taskStore'
import { useProjectStore } from '@/store/projectStore'
import { useSnapshotStore } from '@/store/snapshotStore'
import { useUiStore } from '@/store/uiStore'
import { derivePermissions } from '@/types/rbac'
import type {
  ProjectWithMembers,
  MemberWithProfile,
  Task,
  Phase,
  Snapshot,
} from '@/types'
import { useRealtimeProject } from '@/hooks/useRealtimeProject'
import GanttChart from '@/components/gantt/GanttChart'
import { ReportView } from '@/components/snapshot/ReportView'
import { TaskSheet } from '@/components/sheet/TaskSheet'
import { Eye, EyeOff, GanttChartSquare, History, Settings, Table2 } from 'lucide-react'
import { useProjectViewState } from '@/hooks/useProjectViewState'
import { VendorUpdateControl } from '@/components/update-request/VendorUpdateControl'
import Link from 'next/link'
import { BaselineToggle } from '@/components/gantt/BaselineToggle'
import { PdfExportDialog } from '@/components/pdf/PdfExportDialog'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useLocale, useT } from '@/components/i18n/LocaleController'
import { intlLocale } from '@/lib/i18n/locale'
import { initializeTaskEdits } from '@/lib/taskMutationClient'
import { EditSaveStatus } from '@/components/project/EditSaveStatus'

interface ProjectViewProps {
  project: ProjectWithMembers
  members: MemberWithProfile[]
  tasks: Task[]
  phases: Phase[]
  snapshots: Snapshot[]
  currentUser: User
  initialBaselineId?: string
}

export function ProjectView({
  project,
  members,
  tasks,
  phases,
  snapshots,
  currentUser,
  initialBaselineId,
}: ProjectViewProps) {
  const setTasks = useTaskStore((s) => s.setTasks)
  const liveTasks = useTaskStore(s => s.tasks)
  const setPhases = useTaskStore((s) => s.setPhases)
  const setCurrentProject = useProjectStore((s) => s.setCurrentProject)
  const setMembers = useProjectStore((s) => s.setMembers)
  const setCurrentUserRole = useProjectStore((s) => s.setCurrentUserRole)
  const setCurrentUserId = useProjectStore((s) => s.setCurrentUserId)
  const setPermissions = useProjectStore((s) => s.setPermissions)
  const setSnapshots = useSnapshotStore((s) => s.setSnapshots)
  const viewMode = useUiStore((s) => s.viewMode)
  const [hideCompleted, setHideCompleted] = useProjectViewState('hide-completed', false)
  const setViewMode = useUiStore((s) => s.setViewMode)
  const permissions = useProjectStore((s) => s.permissions)
  const storeProjectId = useProjectStore((s) => s.currentProject?.id)
  const reportMode = !!initialBaselineId
  const savedReports = useSnapshotStore(s => s.snapshots)
  const effectiveSnapshots = storeProjectId === project.id ? savedReports : snapshots
  const latestBaseline = effectiveSnapshots.reduce<Snapshot | null>(
    (latest, item) => (!latest || item.created_at > latest.created_at ? item : latest),
    null,
  )
  const canReport = members.some(member => member.user_id === currentUser.id && ['owner', 'editor'].includes(member.role))
  const locale = useLocale()
  const t = useT()
  const latestBaselineTime = latestBaseline
    ? new Date(latestBaseline.created_at).toLocaleString(intlLocale(locale), {
      timeZone: 'Asia/Tokyo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
    : ''

  useEffect(() => {
    setTasks(initializeTaskEdits(project.id, tasks, currentUser.id).tasks)
    setPhases(phases)

    setSnapshots(snapshots)

    const currentMember = members.find((m) => m.user_id === currentUser.id)
    const role = currentMember?.role ?? 'viewer'
    const vendorPhaseIds = currentMember?.vendor_phase_ids ?? null

    useProjectStore.getState().setVendorCompanies(project.vendor_companies)
    setCurrentProject(project)
    setMembers(members)
    setCurrentUserRole(role)
    setCurrentUserId(currentUser.id)
    setPermissions(derivePermissions(role, vendorPhaseIds, tasks, currentUser.id))
  }, [
    project,
    members,
    tasks,
    phases,
    snapshots,
    currentUser,
    setTasks,
    setPhases,
    setSnapshots,
    setCurrentProject,
    setMembers,
    setCurrentUserRole,
    setCurrentUserId,
    setPermissions,
  ])

  useRealtimeProject(project.id)

  useEffect(() => {
    const member = members.find(m => m.user_id === currentUser.id)
    setPermissions(derivePermissions(member?.role ?? 'viewer', member?.vendor_phase_ids ?? null,
      liveTasks.filter(t => t.project_id === project.id), currentUser.id))
  }, [liveTasks, members, currentUser.id, project.id, setPermissions])

  return (
    <div className="flex min-h-0 flex-col h-full">
      <div className="workspace-surface workspace-border flex shrink-0 flex-wrap items-center gap-2 border-b px-3 py-2 sm:px-4">
        <div className="mr-auto min-w-0">
          {(project.project_number || project.client_name) && <p className="workspace-muted mb-1 text-xs">
            {project.project_number && <span className="font-bold">{project.project_number}</span>}
            {project.project_number && project.client_name && ' '}
            {project.client_name}
          </p>}
          <h2 className="truncate text-lg font-semibold text-slate-900">{project.name}</h2>
        </div>
        {latestBaseline && (
          <Tooltip>
            <TooltipTrigger
              render={
                permissions?.canCreateSnapshot ? (
                  <Link
                    href={`/projects/${project.id}/snapshots`}
                    className="workspace-border inline-flex max-w-full items-center gap-1.5 rounded-md border bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100"
                  />
                ) : (
                  <span
                    tabIndex={0}
                    className="workspace-border inline-flex max-w-full items-center gap-1.5 rounded-md border bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-800"
                  />
                )
              }
            >
              <History aria-hidden="true" className="size-3.5 shrink-0 text-slate-400" />
              <span className="shrink-0">{t('最新の版', 'Latest version')}</span>
              <span className="max-w-56 truncate">{latestBaseline.name}</span>
            </TooltipTrigger>
            <TooltipContent side="bottom">
              <span>{t(`保存日時：${latestBaselineTime}`, `Saved: ${latestBaselineTime}`)}</span>
            </TooltipContent>
          </Tooltip>
        )}
        <div className="flex w-full flex-wrap items-start gap-2">
          {!reportMode && <button type="button" onClick={() => setViewMode(viewMode === 'gantt' ? 'sheet' : 'gantt')}
            aria-label={viewMode === 'gantt' ? t('シートビューに切替', 'Switch to sheet view') : t('ガントチャートに切替', 'Switch to Gantt chart')}
            className="inline-flex h-8 w-36 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-slate-100 px-3 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500">
            {viewMode === 'gantt' ? <><Table2 aria-hidden="true" className="h-4 w-4 shrink-0" />{t('シートビュー', 'Sheet View')}</> : <><GanttChartSquare aria-hidden="true" className="h-4 w-4 shrink-0" />{t('ガントチャート', 'Gantt Chart')}</>}
          </button>}
          {!reportMode && <button type="button" aria-pressed={hideCompleted} onClick={() => setHideCompleted(value => !value)}
            className={`inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 ${hideCompleted ? 'border-indigo-300 bg-indigo-50 text-indigo-700' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'}`}>
            {hideCompleted ? <Eye aria-hidden="true" className="h-4 w-4" /> : <EyeOff aria-hidden="true" className="h-4 w-4" />}
            {hideCompleted ? t('完了タスクを表示', 'Show completed tasks') : t('完了タスクを非表示', 'Hide completed tasks')}
          </button>}
          <div className="ml-auto flex flex-wrap items-center gap-2">
          {project.vendor_companies_available ? <VendorUpdateControl key={project.id} projectId={project.id} userId={currentUser.id}
            role={members.find(member => member.user_id === currentUser.id)?.role ?? 'viewer'} members={members} />
            : <span className="text-xs text-slate-500">{t('会社単位の設定はDB反映待ちです', 'Company-level settings are pending DB migration')}</span>}
          {permissions?.canAccessSettings && (
            <Link
              href={`/projects/${project.id}/settings`}
              className="flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 transition-colors"
              aria-label={t('プロジェクト設定', 'Project settings')}
            >
              <Settings className="h-4 w-4" />
              {t('設定', 'Settings')}
            </Link>
          )}
          <PdfExportDialog />
          {!reportMode && viewMode === 'gantt' && <BaselineToggle />}
          </div>
        </div>
      </div>
      <EditSaveStatus projectId={project.id} />
      <div className="min-h-0 flex-1 overflow-hidden">
        {reportMode && canReport ? (
          <ReportView key={project.id} projectId={project.id} tasks={liveTasks} snapshots={savedReports} initialBaselineId={initialBaselineId} />
        ) : viewMode === 'gantt' ? (
          <GanttChart key={project.id} />
        ) : (
          <TaskSheet key={project.id} />
        )}
      </div>
    </div>
  )
}
