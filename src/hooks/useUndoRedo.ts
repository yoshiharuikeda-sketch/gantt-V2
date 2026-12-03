'use client'

import { taskRequest } from '@/lib/taskMutationClient'
import { useRef, useEffect, useCallback, useState } from 'react'
import { useBarAppearanceStore } from '@/store/barAppearanceStore'
import { DEFAULT_BAR_PREFERENCES } from '@/lib/utils/barAppearance'
import { restoreAppearance, type BarAppearanceSnapshot } from '@/lib/utils/bulkBarAppearance'
import { useTaskStore } from '@/store/taskStore'
import { saveHierarchy } from '@/lib/taskHierarchyClient'
import type { HierarchyPosition } from '@/lib/utils/taskHierarchy'
import type { Task, TaskStatus } from '@/types'

export type UndoCommand =
  | { type: 'bar_appearance'; key: string; before: BarAppearanceSnapshot; after: BarAppearanceSnapshot }
  | { type: 'hierarchy'; projectId: string; before: HierarchyPosition[]; after: HierarchyPosition[] }
  | {
      type?: never
      taskId: string
      field: string
      before: string | number | null
      after: string | number | null
    }
  | {
      type: 'delete_task'
      task: Task
    }

type ApplyPatchFn = (taskId: string, field: string, value: string | number | null) => Promise<void>

/**
 * Provides undo/redo stacks and Cmd+Z / Cmd+Shift+Z keyboard handling.
 *
 * Callers must:
 *   1. Call `pushCommand(cmd)` right after a successful commitCell / commitEdit.
 *   2. Pass `isEditing` = true while any cell input is active so Cmd+Z is
 *      delegated to the browser's native undo rather than our custom stack.
 */
export function useUndoRedo(isEditing: () => boolean) {
  const upsertTask = useTaskStore((s) => s.upsertTask)
  const removeTask = useTaskStore((s) => s.removeTask)
  const undoStack = useRef<UndoCommand[]>([])
  const redoStack = useRef<UndoCommand[]>([])
  // Reactive counters so callers can derive canUndo / canRedo for button disabled state
  const [undoCount, setUndoCount] = useState(0)
  const [redoCount, setRedoCount] = useState(0)

  // Build a typed PATCH payload from a single field + value and apply it
  // optimistically + via API — mirrors the logic in commitCell / commitEditWithValues.
  const applyPatch: ApplyPatchFn = useCallback(async (taskId, field, value) => {
    const tasks = useTaskStore.getState().tasks
    const task = tasks.find((t) => t.id === taskId)
    if (!task) return

    type PatchPayload = {
      id: string
      version: number
      name?: string
      status?: TaskStatus
      start_date?: string | null
      end_date?: string | null
      progress?: number
    }

    const patch: PatchPayload = { id: task.id, version: task.version }

    switch (field) {
      case 'name':
        if (typeof value !== 'string') return
        patch.name = value  // Allow empty string
        break
      case 'status':
        if (typeof value !== 'string') return
        patch.status = value as TaskStatus
        break
      case 'start_date':
        patch.start_date = typeof value === 'string' ? value || null : null
        break
      case 'end_date':
        patch.end_date = typeof value === 'string' ? value || null : null
        break
      case 'progress':
        if (typeof value !== 'number') return
        patch.progress = Math.min(100, Math.max(0, value))
        break
      default:
        return
    }

    // Optimistic update
    upsertTask({ ...task, ...patch })

    try {
      const res = await taskRequest('/api/tasks', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      })
      if (res.ok) {
        const json = await res.json() as { data: Task }
        upsertTask(json.data)
      } else {
        // Roll back optimistic update on failure
        upsertTask(task)
      }
    } catch {
      upsertTask(task)
    }
  }, [upsertTask])

  // Apply a delete_task command in the undo direction (restore task) or redo direction (re-delete)
  const applyDeleteTask = useCallback(async (task: Task, direction: 'undo' | 'redo') => {
    if (direction === 'undo') {
      upsertTask(task)
      try {
        const res = await taskRequest('/api/tasks', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(task),
        })
        if (!res.ok) throw new Error('タスクを復元できませんでした。')
        const json = await res.json() as { data: Task }
        upsertTask(json.data)
      } catch (error) { removeTask(task.id); throw error }
    } else {
      const before = useTaskStore.getState().tasks
      removeTask(task.id)
      const removed = before.filter(row => !useTaskStore.getState().tasks.some(current => current.id === row.id))
      try {
        const res = await taskRequest(`/api/tasks?id=${encodeURIComponent(task.id)}`, { method: 'DELETE' })
        if (!res.ok) throw new Error('タスクを削除できませんでした。')
      } catch (error) { useTaskStore.getState().upsertTasks(removed); throw error }
    }
  }, [upsertTask, removeTask])

  /** Push a new command onto the undo stack and clear the redo stack. */
  const pushCommand = useCallback((cmd: UndoCommand) => {
    undoStack.current = [...undoStack.current.slice(-19), cmd] // keep ≤20
    redoStack.current = []
    setUndoCount(undoStack.current.length)
    setRedoCount(0)
  }, [])

  const busyRef = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const moveHistory = useCallback(async (direction: 'undo' | 'redo') => {
    if (isEditing() || busyRef.current) return
    const source = direction === 'undo' ? undoStack : redoStack
    const destination = direction === 'undo' ? redoStack : undoStack
    const cmd = source.current.at(-1)
    if (!cmd) return
    busyRef.current = true
    setBusy(true)
    setError(null)
    try {
      if (cmd.type === 'bar_appearance') {
        const store = useBarAppearanceStore.getState()
        const saved = await store.save(cmd.key, restoreAppearance(store.preferences[cmd.key] ?? DEFAULT_BAR_PREFERENCES,
          direction === 'undo' ? cmd.before : cmd.after))
        if (!saved) throw new Error('表示設定を保存できませんでした。再読み込みしてください。')
      } else if (cmd.type === 'hierarchy') {
        await saveHierarchy(cmd.projectId, direction === 'undo' ? cmd.before : cmd.after,
          direction === 'undo' ? cmd.after : cmd.before)
      } else if (cmd.type === 'delete_task') {
        await applyDeleteTask(cmd.task, direction)
      } else {
        await applyPatch(cmd.taskId, cmd.field, direction === 'undo' ? cmd.before : cmd.after)
      }
      source.current = source.current.filter(entry => entry !== cmd)
      destination.current = [...destination.current.slice(-19), cmd]
      setUndoCount(undoStack.current.length)
      setRedoCount(redoStack.current.length)
    } catch (err) {
      setError(err instanceof Error ? err.message : '変更を戻せませんでした。')
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }, [applyPatch, applyDeleteTask, isEditing])
  const undo = useCallback(() => { void moveHistory('undo') }, [moveHistory])
  const redo = useCallback(() => { void moveHistory('redo') }, [moveHistory])

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (isEditing() || !(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z') return
      e.preventDefault()
      if (e.shiftKey) redo()
      else undo()
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [isEditing, undo, redo])

  return {
    pushCommand,
    undo,
    redo,
    canUndo: !busy && undoCount > 0,
    canRedo: !busy && redoCount > 0,
    error,
  }
}
