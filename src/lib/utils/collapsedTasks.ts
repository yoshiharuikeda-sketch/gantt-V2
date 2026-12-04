import { orderHierarchy } from './taskHierarchy.ts'
import type { BarStyle, LineCapPlacement, LineEndCap } from './barAppearance.ts'

const DAY_MS = 86_400_000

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

type CollapsedCapItem = {
  startDate: string
  endDate: string
  lane: number
  style: BarStyle
  endCap: LineEndCap
  x: number
  width: number
}

function shareJoinableSeam(prev: CollapsedCapItem, next: CollapsedCapItem): boolean {
  if (prev.lane !== next.lane) return false
  if (prev.startDate === prev.endDate || next.startDate === next.endDate) return false
  if (prev.style !== 'line' || next.style !== 'line') return false
  if (prev.endCap !== next.endCap || (prev.endCap !== 'dot' && prev.endCap !== 'bar')) return false
  const prevEnd = Date.parse(`${prev.endDate}T00:00:00Z`)
  const nextStart = Date.parse(`${next.startDate}T00:00:00Z`)
  if (!Number.isFinite(prevEnd) || !Number.isFinite(nextStart) || nextStart - prevEnd !== DAY_MS) return false
  return Math.abs((prev.x + prev.width) - next.x) < 0.5
}

export function collapsedLineCapPlacement(items: readonly CollapsedCapItem[], index: number): {
  leftCap: LineCapPlacement
  rightCap: LineCapPlacement
} {
  const current = items[index]
  if (!current || current.style !== 'line' || (current.endCap !== 'dot' && current.endCap !== 'bar')) {
    return { leftCap: 'inset', rightCap: 'inset' }
  }
  let prevOnLane: CollapsedCapItem | undefined
  for (let i = index - 1; i >= 0; i--) {
    if (items[i].lane === current.lane) { prevOnLane = items[i]; break }
  }
  let nextOnLane: CollapsedCapItem | undefined
  for (let i = index + 1; i < items.length; i++) {
    if (items[i].lane === current.lane) { nextOnLane = items[i]; break }
  }
  // Draw the single shared dot/bar on the right bar's seam (x=0) so it paints cleanly over both lines.
  return {
    leftCap: prevOnLane && shareJoinableSeam(prevOnLane, current) ? 'seam' : 'inset',
    rightCap: nextOnLane && shareJoinableSeam(current, nextOnLane) ? 'none' : 'inset',
  }
}
