'use client'

import { useTaskStore } from '@/store/taskStore'
import { useProjectStore } from '@/store/projectStore'
import type { Task } from '@/types'
import { inAssignedScope } from '@/lib/utils/taskResponsibility'

export function useVendorFilter(): Task[] {
  const tasks = useTaskStore((s) => s.tasks)
  const permissions = useProjectStore((s) => s.permissions)
  const userId = useProjectStore(s => s.currentUserId)

  // Vendor task lists are already filtered by the current database SELECT policy.
  if (!permissions || permissions.isVendor || permissions.visibleTaskIds === null) {
    return tasks
  }

  const visibleIds = permissions.visibleTaskIds
  return tasks.filter((task) => visibleIds.has(task.id) || (!!userId && inAssignedScope(task.id, userId, tasks)))
}
