import { orderHierarchy } from './taskHierarchy.ts'

type Node = { id: string; parent_task_id: string | null; display_order: number }

// Use only the permission-filtered task list supplied by the caller.
export function collapsedRows<T extends Node>(tasks: T[], collapsed: Set<string>) {
  const ordered = orderHierarchy(tasks)
  const parents = new Set(tasks.map(t => t.parent_task_id).filter(Boolean))
  const rows: { task: T & { depth: number }; collapsed: boolean; leaves: T[] }[] = []
  let hiddenBelow: number | null = null
  for (let i = 0; i < ordered.length; i++) {
    const task = ordered[i]
    if (hiddenBelow !== null && task.depth > hiddenBelow) continue
    hiddenBelow = null
    const isCollapsed = parents.has(task.id) && collapsed.has(task.id)
    const leaves: T[] = []
    if (isCollapsed) {
      hiddenBelow = task.depth
      for (let j = i + 1; j < ordered.length && ordered[j].depth > task.depth; j++) {
        if (!parents.has(ordered[j].id)) leaves.push(ordered[j])
      }
    }
    rows.push({ task, collapsed: isCollapsed, leaves })
  }
  return rows
}

export function intervalLanes<T extends { start_date: string | null; end_date: string | null }>(tasks: T[]) {
  const ends: string[] = []
  const bars = tasks.filter((t): t is T & { start_date: string; end_date: string } =>
    !!t.start_date && !!t.end_date && t.end_date >= t.start_date
  ).sort((a, b) => a.start_date.localeCompare(b.start_date) || a.end_date.localeCompare(b.end_date))
    .map(task => {
      let lane = ends.findIndex(end => end < task.start_date)
      if (lane < 0) lane = ends.length
      ends[lane] = task.end_date
      return { task, lane }
    })
  return { bars, laneCount: ends.length }
}
