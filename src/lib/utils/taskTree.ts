import type { Task, TaskWithDetails, Phase } from '@/types'
import { aggregateTaskDates } from './taskDates.ts'
import { orderHierarchy } from './taskHierarchy.ts'
import { aggregateTaskStatuses } from './taskStatus.ts'

export function buildTaskTree(tasks: Task[]): TaskWithDetails[] {
  const ordered = orderHierarchy(aggregateTaskStatuses(aggregateTaskDates(tasks)))
  const map = new Map<string, TaskWithDetails>(ordered.map(task => [task.id, {
    ...task, assignee: null, vendor: null, phase: null, children: [],
  }]))
  const roots: TaskWithDetails[] = []
  for (const task of ordered) {
    const node = map.get(task.id)!
    const parent = task.parent_task_id ? map.get(task.parent_task_id) : null
    if (parent && parent.depth === node.depth - 1) parent.children.push(node)
    else roots.push(node)
  }
  return roots
}

/** WBS follows parent tasks; legacy permission scopes do not add visible rows. */
export function buildWbsNumberMap(tasks: Task[], phases: Phase[] = []): Map<string, string> {
  void phases
  const map = new Map<string, string>()
  const counters = new Map<string | null, number>()
  const byId = new Map(tasks.map(task => [task.id, task]))
  for (const task of orderHierarchy(tasks)) {
    if (task.is_side_task) continue
    let parent = task.parent_task_id
    const seen = new Set([task.id])
    while (parent && !map.has(parent) && !seen.has(parent)) {
      seen.add(parent)
      parent = byId.get(parent)?.parent_task_id ?? null
    }
    if (parent && !map.has(parent)) parent = null
    const number = (counters.get(parent) ?? 0) + 1
    counters.set(parent, number)
    map.set(task.id, parent ? `${map.get(parent)}.${number}` : String(number))
  }
  return map
}

export function flattenTree(nodes: TaskWithDetails[]): TaskWithDetails[] {
  return nodes.flatMap(node => [node, ...flattenTree(node.children as TaskWithDetails[])])
}
