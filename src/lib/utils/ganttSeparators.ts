export type GanttSeparator = { id: string; taskId: string; position: 'before' | 'after'; showLine: boolean }
export const MAX_GANTT_SEPARATORS = 500
export function readGanttSeparators(value: unknown): GanttSeparator[] {
  if (!Array.isArray(value)) return []
  const ids = new Set<string>(), anchors = new Set<string>()
  const result: GanttSeparator[] = []
  for (const item of value.slice(0, MAX_GANTT_SEPARATORS)) {
    if (!item || typeof item !== 'object' || typeof item.id !== 'string' || !item.id || item.id.length > 100 ||
      typeof item.taskId !== 'string' || !item.taskId || item.taskId.length > 100 ||
      (item.position !== 'before' && item.position !== 'after') || typeof item.showLine !== 'boolean') continue
    const anchor = `${item.taskId}:${item.position}`
    if (ids.has(item.id) || anchors.has(anchor)) continue
    ids.add(item.id); anchors.add(anchor)
    result.push({ id: item.id, taskId: item.taskId, position: item.position, showLine: item.showLine })
  }
  return result
}
export function interleaveGanttSeparators<T extends { task: { id: string } }>(rows: T[], separators: GanttSeparator[]) {
  const byAnchor = new Map<string, GanttSeparator>()
  for (const separator of separators) byAnchor.set(`${separator.taskId}:${separator.position}`, separator)
  const result: ({ kind: 'task'; row: T } | { kind: 'separator'; separator: GanttSeparator })[] = []
  for (const row of rows) {
    const before = byAnchor.get(`${row.task.id}:before`), after = byAnchor.get(`${row.task.id}:after`)
    if (before) result.push({ kind: 'separator', separator: before })
    result.push({ kind: 'task', row })
    if (after) result.push({ kind: 'separator', separator: after })
  }
  return result
}
