'use client'

import { useMemo } from 'react'
import { useVendorFilter } from '@/hooks/useVendorFilter'
import { useProjectViewState } from '@/hooks/useProjectViewState'
import { filterCompletedTasks } from '@/lib/utils/taskVisibility'

export function useVisibleTasks() {
  const tasks = useVendorFilter()
  const [hideCompleted] = useProjectViewState('hide-completed', false)
  return useMemo(() => filterCompletedTasks(tasks, hideCompleted), [tasks, hideCompleted])
}
