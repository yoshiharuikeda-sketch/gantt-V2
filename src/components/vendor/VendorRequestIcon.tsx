'use client'

import { Clock3 } from 'lucide-react'
import { useT } from '@/components/i18n/LocaleController'
import { useVendorUpdateStore } from '@/store/vendorUpdateStore'
import { useProjectStore } from '@/store/projectStore'
import { useTaskStore } from '@/store/taskStore'
import { pendingCompanyUpdates } from '@/lib/utils/vendorUpdateRequest'
import { taskCompanyAssignments } from '@/lib/utils/taskCompanyAssignment'
import type { Task } from '@/types'
import type { PendingVendorUpdate } from './VendorUpdateBanner'

export function RequestInProgressIcon({ requests }: { requests: PendingVendorUpdate[] }) {
  const t = useT()
  if (!requests.length) return null
  const label = requests.map(request => `${t('更新リクエスト中', 'Update requested')}：${request.name}${request.due_date ? ` (${t('期限：', 'Due: ')}${request.due_date})` : ''}`).join('\n')
  return <span role="img" aria-label={label} title={label} className="mx-1 inline-flex shrink-0 align-middle text-amber-600 dark:text-amber-400"><Clock3 className="size-3.5" aria-hidden="true" /></span>
}

const assignmentCache = new WeakMap<Task[], ReturnType<typeof taskCompanyAssignments>>()

export function VendorRequestIcon({ task }: { task: Task }) {
  const userId = useVendorUpdateStore(state => state.userId)
  const currentUserId = useProjectStore(state => state.currentUserId)
  const projectId = useVendorUpdateStore(state => state.projectId)
  const requests = useVendorUpdateStore(state => state.requests)
  const tasks = useTaskStore(state => state.tasks)
  let assignments = assignmentCache.get(tasks)
  if (!assignments) { assignments = taskCompanyAssignments(tasks); assignmentCache.set(tasks, assignments) }
  const company = assignments.get(task.id)?.companyId
  return <RequestInProgressIcon requests={projectId === task.project_id && userId === currentUserId && company ? pendingCompanyUpdates(requests, company) : []} />
}
