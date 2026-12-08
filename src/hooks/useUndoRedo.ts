'use client'

import { useCallback, useEffect, useSyncExternalStore } from 'react'
import { projectHistory } from '@/lib/utils/editHistory'
import { useProjectStore } from '@/store/projectStore'
import type { BarAppearanceSnapshot } from '@/lib/utils/bulkBarAppearance'
import type { HierarchyPosition } from '@/lib/utils/taskHierarchy'
import type { Task } from '@/types'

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


// Legacy callbacks remain accepted while all mutations are now recorded by the
// shared editing clients, including operations outside the table cells.
const pushCommand = (_command: UndoCommand) => { void _command }

export function useUndoRedo(isEditing: () => boolean) {
  const projectId = useProjectStore(state => state.currentProject?.id ?? '')
  const history = projectHistory(projectId)
  useSyncExternalStore(history.subscribe, history.snapshot, history.snapshot)
  const undo = useCallback(() => { if (!isEditing()) history.undo() }, [history, isEditing])
  const redo = useCallback(() => { if (!isEditing()) history.redo() }, [history, isEditing])
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const target = event.target
      if (event.defaultPrevented || isEditing() || (target instanceof Element &&
        target.closest('input,textarea,select,[contenteditable="true"]') && !target.matches('[data-grid-clipboard]'))) return
      if (!(event.metaKey || event.ctrlKey)) return
      const key = event.key.toLowerCase()
      if (key !== 'z' && !(key === 'y' && event.ctrlKey)) return
      event.preventDefault()
      if (event.shiftKey || key === 'y') redo()
      else undo()
    }
    document.addEventListener('keydown', handler)
    return () => document.removeEventListener('keydown', handler)
  }, [isEditing, undo, redo])
  useEffect(() => {
    document.addEventListener('pointerdown', history.beginGesture, true)
    document.addEventListener('pointerup', history.endGesture)
    document.addEventListener('pointercancel', history.endGesture)
    return () => {
      document.removeEventListener('pointerdown', history.beginGesture, true)
      document.removeEventListener('pointerup', history.endGesture)
      document.removeEventListener('pointercancel', history.endGesture)
      history.endGesture()
    }
  }, [history])
  return { pushCommand, undo, redo, canUndo: history.canUndo, canRedo: history.canRedo, error: null }
}
