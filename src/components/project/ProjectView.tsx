'use client'

import './project-actions.css'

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
import { ProjectMenuActions } from '@/components/layout/HeaderActionsMenu'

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

  const canSaveVersion = !reportMode && viewMode === 'gantt' && !!permissions?.canCreateSnapshot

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

        <div className="project-action-bar flex w-full flex-wrap items-center gap-2">
          {!reportMode && <button type="button" onClick={() => setViewMode(viewMode === 'gantt' ? 'sheet' : 'gantt')}
            aria-label={viewMode === 'gantt' ? t('シートビューに切替', 'Switch to sheet view') : t('ガントチャートに切替', 'Switch to Gantt chart')}
            className="inline-flex h-8 w-36 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-border bg-background px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500">
            {viewMode === 'gantt' ? <><Table2 aria-hidden="true" className="h-4 w-4 shrink-0" />{t('シートビュー', 'Sheet View')}</> : <><GanttChartSquare aria-hidden="true" className="h-4 w-4 shrink-0" />{t('ガントチャート', 'Gantt Chart')}</>}
          </button>}
          {!reportMode && <button type="button" aria-pressed={hideCompleted} onClick={() => setHideCompleted(value => !value)}
            className={`inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 ${hideCompleted ? 'border-indigo-300 bg-indigo-50 text-indigo-700' : 'border-border bg-background text-foreground hover:bg-muted'}`}>
            {hideCompleted ? <Eye aria-hidden="true" className="h-4 w-4" /> : <EyeOff aria-hidden="true" className="h-4 w-4" />}
            {hideCompleted ? t('完了タスクを表示', 'Show completed tasks') : t('完了タスクを非表示', 'Hide completed tasks')}
          </button>}
          <div className="ml-auto flex flex-wrap items-center gap-2">
          <div id="project-display-settings" className="empty:hidden" />
          <ProjectMenuActions>
          {permissions?.canAccessSettings && (
            <Link
              href={`/projects/${project.id}/settings`}
              data-project-action
              className="flex h-9 items-center gap-2 rounded-md px-2 text-xs font-medium text-foreground transition-colors hover:bg-muted"
              aria-label={t('プロジェクト設定', 'Project settings')}
            >
              <Settings className="h-4 w-4" />
              {t('設定', 'Settings')}
            </Link>
          )}
            {project.vendor_companies_available ? <VendorUpdateControl key={project.id} projectId={project.id} userId={currentUser.id}
              role={members.find(member => member.user_id === currentUser.id)?.role ?? 'viewer'} members={members} />
              : <span className="text-xs text-muted-foreground">{t('会社単位の設定はDB反映待ちです', 'Company-level settings are pending DB migration')}</span>}
            <PdfExportDialog />
            {canSaveVersion && <BaselineToggle />}
          </ProjectMenuActions>
          {latestBaseline && <div role="group" aria-label={t('最新の版', 'Latest version')} className="version-actions flex min-w-0 max-w-full items-center overflow-hidden border border-indigo-200 bg-indigo-50 text-indigo-900 dark:border-indigo-400/40 dark:bg-indigo-400/15 dark:text-indigo-100">
            {latestBaseline && (
              <Tooltip>
                <TooltipTrigger
                  render={
                    permissions?.canCreateSnapshot ? (
                      <Link
                        href={`/projects/${project.id}/snapshots`}
                        className="inline-flex min-w-0 max-w-full items-center gap-2 px-3 transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-indigo-500"
                      />
                    ) : (
                      <span
                        tabIndex={0}
                        className="inline-flex min-w-0 max-w-full items-center gap-2 px-3 focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-indigo-500"
                      />
                    )
                  }
                >
                  <History aria-hidden="true" className="size-3.5 shrink-0" />
                  <span className="shrink-0 text-[10px] font-medium opacity-75">{t('最新の版', 'Latest version')}</span>
                  <span className="max-w-56 truncate text-sm font-bold">{latestBaseline.name}</span>
                </TooltipTrigger>
                <TooltipContent side="bottom">
                  <span>{t(`保存日時：${latestBaselineTime}`, `Saved: ${latestBaselineTime}`)}</span>
                </TooltipContent>
              </Tooltip>
            )}
          </div>}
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
