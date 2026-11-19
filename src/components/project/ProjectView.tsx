'use client'

import { useEffect, useState } from 'react'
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
import { GanttChartSquare, Settings, Table2 } from 'lucide-react'
import { VendorUpdateControl } from '@/components/update-request/VendorUpdateControl'
import Link from 'next/link'
import { BaselineToggle } from '@/components/gantt/BaselineToggle'
import { PdfExportDialog } from '@/components/pdf/PdfExportDialog'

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
  const setViewMode = useUiStore((s) => s.setViewMode)
  const loadCollapsedPhases = useUiStore(s => s.loadCollapsedPhases)
  useEffect(() => { loadCollapsedPhases(currentUser.id, project.id) }, [currentUser.id, project.id, loadCollapsedPhases])
  const permissions = useProjectStore((s) => s.permissions)
  const [reportMode, setReportMode] = useState(!!initialBaselineId)
  const savedReports = useSnapshotStore(s => s.snapshots)
  const canReport = members.some(member => member.user_id === currentUser.id && ['owner', 'editor'].includes(member.role))

  useEffect(() => {
    setTasks(tasks)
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
          <div className="flex items-center gap-2"><h2 className="truncate text-lg font-semibold text-slate-900">{project.name}</h2>
            {project.project_number && <span className="workspace-muted rounded bg-accent px-2 py-0.5 text-xs">{project.project_number}</span>}
          </div>
          {project.client_name && <p className="workspace-muted mt-1 text-xs">クライアント：{project.client_name}</p>}
        </div>
        {canReport && <div className="inline-flex rounded-lg bg-slate-100 p-1" role="group" aria-label="工程表の表示モード">
          <button type="button" aria-pressed={!reportMode} onClick={() => setReportMode(false)} className={`rounded-md px-3 py-1 text-xs ${!reportMode ? 'bg-white font-semibold shadow-sm' : 'text-slate-500'}`}>編集</button>
          <button type="button" aria-pressed={reportMode} onClick={() => setReportMode(true)} className={`rounded-md px-3 py-1 text-xs ${reportMode ? 'bg-white font-semibold shadow-sm' : 'text-slate-500'}`}>報告</button>
        </div>}
        <div className="flex w-full flex-wrap items-start gap-2">
          {!reportMode && <button type="button" onClick={() => setViewMode(viewMode === 'gantt' ? 'sheet' : 'gantt')}
            aria-label={viewMode === 'gantt' ? 'シートビューに切替' : 'ガントチャートに切替'}
            className="inline-flex h-8 w-36 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-slate-100 px-3 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500">
            {viewMode === 'gantt' ? <><Table2 aria-hidden="true" className="h-4 w-4 shrink-0" />シートビュー</> : <><GanttChartSquare aria-hidden="true" className="h-4 w-4 shrink-0" />ガントチャート</>}
          </button>}
          <div className="ml-auto flex flex-wrap items-center gap-2">
          {project.vendor_companies_available ? <VendorUpdateControl key={project.id} projectId={project.id} userId={currentUser.id}
            role={members.find(member => member.user_id === currentUser.id)?.role ?? 'viewer'} members={members} />
            : <span className="text-xs text-slate-500">会社単位の設定はDB反映待ちです</span>}
          {permissions?.canAccessSettings && (
            <Link
              href={`/projects/${project.id}/settings`}
              className="flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 transition-colors"
              aria-label="プロジェクト設定"
            >
              <Settings className="h-4 w-4" />
              設定
            </Link>
          )}
          <PdfExportDialog />
          {!reportMode && viewMode === 'gantt' && <BaselineToggle />}
          </div>
        </div>
      </div>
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
