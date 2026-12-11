'use client'

import { useMemo } from 'react'
import { useVendorFilter } from '@/hooks/useVendorFilter'
import { useProjectViewState } from '@/hooks/useProjectViewState'
import { filterSideTasks } from '@/lib/utils/sideTasks'
import { filterCompletedTasks } from '@/lib/utils/taskVisibility'

export function useVisibleTasks(includeSideTasks = false) {
  const tasks = useVendorFilter()
  const [hideCompleted] = useProjectViewState('hide-completed', false)
  const [showSideTasks] = useProjectViewState('show-side-tasks', false)
  return useMemo(() => filterSideTasks(filterCompletedTasks(tasks, hideCompleted), showSideTasks || includeSideTasks), [tasks, hideCompleted, showSideTasks, includeSideTasks])
}
