'use client'

import { LockKeyhole } from 'lucide-react'
import { useT } from '@/components/i18n/LocaleController'
import { useProjectStore } from '@/store/projectStore'
import { useTaskStore } from '@/store/taskStore'
import { vendorTaskLockReason } from '@/lib/utils/taskResponsibility'
import type { Task } from '@/types'

export function ReadOnlyTaskLock({ reason }: { reason: 'assigned' | 'view-only' }) {
  const t = useT()
  const label = reason === 'assigned'
    ? t('親工程は編集できません。配下のタスクを編集できます。', 'The assigned parent is read-only. You can edit its subtasks.')
    : t('閲覧のみ', 'View only')
  return <span role="img" aria-label={label} title={label} className="mx-1 inline-flex shrink-0 align-middle text-muted-foreground">
    <LockKeyhole className="size-3" strokeWidth={1.5} aria-hidden="true" />
  </span>
}

export function VendorTaskLock({ task }: { task: Task }) {
  const role = useProjectStore(state => state.permissions?.role)
  const userId = useProjectStore(state => state.currentUserId)
  const tasks = useTaskStore(state => state.tasks)
  const reason = vendorTaskLockReason(role, userId, task, tasks)
  return reason ? <ReadOnlyTaskLock reason={reason} /> : null
}
