import type { Task } from '../../types/database.ts'

export type CellClear = { task: Task; changes: Partial<Pick<Task, 'name' | 'status' | 'start_date' | 'end_date' | 'progress' | 'delay_days' | 'custom_fields'>> }

export function settleCellClear(current: Task, patch: CellClear, saved?: Task): Task {
  if (current.version > (saved?.version ?? patch.task.version)) return current
  const source = saved ?? patch.task
  return {
    ...current,
    ...('name' in patch.changes && current.name === patch.changes.name ? { name: source.name } : {}),
    ...('status' in patch.changes && current.status === patch.changes.status ? { status: source.status } : {}),
    ...('start_date' in patch.changes && current.start_date === patch.changes.start_date ? { start_date: source.start_date } : {}),
    ...('end_date' in patch.changes && current.end_date === patch.changes.end_date ? { end_date: source.end_date } : {}),
    ...('delay_days' in patch.changes && current.delay_days === patch.changes.delay_days ? { delay_days: source.delay_days } : {}),
    ...('progress' in patch.changes && current.progress === patch.changes.progress ? { progress: source.progress } : {}),
    ...('custom_fields' in patch.changes && JSON.stringify(current.custom_fields ?? {}) === JSON.stringify(patch.changes.custom_fields ?? {}) ? { custom_fields: source.custom_fields } : {}),
    ...(saved && saved.version >= current.version ? { version: saved.version, updated_at: saved.updated_at, updated_by: saved.updated_by } : {}),
  }
}

export async function clearCellsOptimistically(patches: CellClear[], actions: {
  apply: (tasks: Task[]) => void
  save: (patch: CellClear) => Promise<Task>
  settle: (patch: CellClear, saved?: Task) => void
}) {
  actions.apply(patches.map(({ task, changes }) => ({ ...task, ...changes })))
  let failures = 0
  for (const patch of patches) {
    try { actions.settle(patch, await actions.save(patch)) }
    catch { failures++; actions.settle(patch) }
  }
  return failures
}
