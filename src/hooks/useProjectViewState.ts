'use client'

import { useCallback, useMemo, useSyncExternalStore, type SetStateAction } from 'react'
import { useProjectStore } from '@/store/projectStore'
import { projectHistory } from '@/lib/utils/editHistory'

const values = new Map<string, string>()
const listeners = new Set<() => void>()
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } }
function publish(key: string, value: string) { values.set(key, value); for (const listener of listeners) listener() }

export function revealSideTasks(projectId: string) {
  publish(`${projectId}:show-side-tasks`, 'true')
}

export function useProjectViewState<T>(name: string, initial: T) {
  const projectId = useProjectStore(state => state.currentProject?.id ?? '')
  const key = `${projectId}:${name}`
  const fallback = JSON.stringify(initial)
  const snapshot = useCallback(() => values.get(key) ?? fallback, [key, fallback])
  const serialized = useSyncExternalStore(subscribe, snapshot, snapshot)
  const value = useMemo(() => JSON.parse(serialized) as T, [serialized])
  const record = useCallback((before: T, after: T) => {
    projectHistory(projectId).record({ key: `view:${name}`, before: JSON.stringify(before), after: JSON.stringify(after),
      apply: target => publish(key, target) })
  }, [projectId, name, key])
  const set = useCallback((next: SetStateAction<T>, remember = true) => {
    const before = JSON.parse(snapshot()) as T
    const after = typeof next === 'function' ? (next as (value: T) => T)(before) : next
    if (remember) record(before, after)
    publish(key, JSON.stringify(after))
  }, [key, record, snapshot])
  const initialize = useCallback((next: T) => {
    if (!values.has(key)) publish(key, JSON.stringify(next))
  }, [key])
  return [value, set, record, initialize] as const
}
