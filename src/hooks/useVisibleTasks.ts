'use client'

import { useMemo } from 'react'
import { useVendorFilter } from '@/hooks/useVendorFilter'
import { useProjectViewState } from '@/hooks/useProjectViewState'
import { filterSideTasks } from '@/lib/utils/sideTasks'
import { useProjectStore } from '@/store/projectStore'
import { filterAssignedTasks, filterCompletedTasks } from '@/lib/utils/taskVisibility'

export function useVisibleTasks(forNumbering = false) {
  const tasks = useVendorFilter()
  const role = useProjectStore(state => state.currentUserRole)
  const userId = useProjectStore(state => state.currentUserId)
  const members = useProjectStore(state => state.members)
  const companyId = members.find(member => member.user_id === userId)?.vendor_company_id ?? null
  const [onlyAssigned] = useProjectViewState('only-assigned', false)
  const [hideCompleted] = useProjectViewState('hide-completed', false)
  const [showSideTasks] = useProjectViewState('show-side-tasks', false)
  // Number before display filters so hiding rows never changes their WBS identity.
  return useMemo(() => forNumbering ? tasks : filterSideTasks(filterCompletedTasks(filterAssignedTasks(tasks, onlyAssigned, role, userId, companyId), hideCompleted), showSideTasks), [tasks, onlyAssigned, role, userId, companyId, hideCompleted, showSideTasks, forNumbering])
}
