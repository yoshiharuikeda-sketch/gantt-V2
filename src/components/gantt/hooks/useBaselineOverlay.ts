import { useMemo } from 'react'
import { useTaskStore } from '@/store/taskStore'
import { buildTaskTree, flattenTree } from '@/lib/utils/taskTree'
import type { TaskWithBaseline } from '@/types'

export function useBaselineOverlay(): TaskWithBaseline[] {
  const tasks = useTaskStore((s) => s.tasks)

  return useMemo(() => {
    const tree = buildTaskTree(tasks)
    const flat = flattenTree(tree)

    return flat.map((task): TaskWithBaseline => ({
      ...task,
      baseline: null,
    }))
  }, [tasks])
}
