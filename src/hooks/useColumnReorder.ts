'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { toLayoutPixels } from '@/lib/utils/appZoom'
import { reorderVisibleColumns } from '@/lib/utils/columnPreferences'
import type { GanttColKey } from '@/types'

export interface ColumnDragGhostState {
  col: GanttColKey
  x: number
  y: number
  line: { x: number; y: number; height: number } | null
}

interface UseColumnReorderOptions {
  columns: readonly GanttColKey[]
  disabled?: boolean
  headerDataAttr: string
  headerDatasetKey: string
  onReorder: (nextColumns: GanttColKey[]) => void
}

/** Handles horizontal drag-and-drop column reordering matching the Gantt panel UX. */
export function useColumnReorder({
  columns,
  disabled = false,
  headerDataAttr,
  headerDatasetKey,
  onReorder,
}: UseColumnReorderOptions) {
  const columnDrag = useRef<{ col: GanttColKey; startX: number; moved: boolean; target: GanttColKey | null } | null>(null)
  const suppressColumnClick = useRef(false)
  const [columnGhost, setColumnGhost] = useState<ColumnDragGhostState | null>(null)

  useEffect(() => {
    const move = (event: MouseEvent) => {
      const drag = columnDrag.current
      if (!drag) return
      if (Math.abs(event.clientX - drag.startX) < 5 && !drag.moved) return
      drag.moved = true
      const header = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>(`[${headerDataAttr}]`)
      const hoveredKey = header?.dataset[headerDatasetKey]
      const target = columns.find(key => key === hoveredKey)
      drag.target = target && target !== 'name' && target !== drag.col ? target : null
      const rect = drag.target ? header?.getBoundingClientRect() : null
      setColumnGhost({
        col: drag.col,
        x: toLayoutPixels(event.clientX + 14),
        y: toLayoutPixels(event.clientY + 14),
        line: rect
          ? {
              x: toLayoutPixels(columns.indexOf(drag.col) < columns.indexOf(drag.target!) ? rect.right : rect.left),
              y: toLayoutPixels(rect.top),
              height: toLayoutPixels(rect.height),
            }
          : null,
      })
    }

    const finish = () => {
      const drag = columnDrag.current
      columnDrag.current = null
      setColumnGhost(null)
      if (!drag?.moved) return
      suppressColumnClick.current = true
      if (!drag.target || disabled) return
      const next = reorderVisibleColumns(columns, drag.col, drag.target)
      if (next.length !== columns.length || next.some((key, idx) => key !== columns[idx])) {
        onReorder(next)
      }
    }

    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', finish)
    return () => {
      window.removeEventListener('mousemove', move)
      window.removeEventListener('mouseup', finish)
    }
  }, [columns, disabled, headerDataAttr, headerDatasetKey, onReorder])

  const startColumnDrag = useCallback((col: GanttColKey, clientX: number) => {
    suppressColumnClick.current = false
    if (col === 'name' || disabled) return
    columnDrag.current = { col, startX: clientX, moved: false, target: null }
  }, [disabled])

  const consumeSuppressClick = useCallback(() => {
    if (!suppressColumnClick.current) return false
    suppressColumnClick.current = false
    return true
  }, [])

  return { columnGhost, startColumnDrag, consumeSuppressClick }
}
