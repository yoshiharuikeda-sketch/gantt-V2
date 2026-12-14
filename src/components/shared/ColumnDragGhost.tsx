'use client'

import { createPortal } from 'react-dom'
import { useT } from '@/components/i18n/LocaleController'
import { COLUMN_LABELS } from '@/lib/utils/columnPreferences'
import type { ColumnDragGhostState } from '@/hooks/useColumnReorder'

export function ColumnDragGhost({ ghost }: { ghost: ColumnDragGhostState | null }) {
  const t = useT()
  if (!ghost) return null
  return createPortal(
    <div className="pointer-events-none fixed inset-0 z-[100]" aria-hidden="true" data-column-drag-ghost>
      <div
        className="absolute flex items-center gap-2 rounded border-2 border-indigo-500 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-900 shadow-lg"
        style={{ left: ghost.x, top: ghost.y }}
      >
        <span>↔</span>
        {t(COLUMN_LABELS[ghost.col].ja, COLUMN_LABELS[ghost.col].en)}
      </div>
      {ghost.line && (
        <div
          className="absolute w-1 rounded bg-indigo-500 shadow-sm"
          data-column-drop-indicator
          style={{ left: ghost.line.x - 2, top: ghost.line.y, height: ghost.line.height }}
        />
      )}
    </div>,
    document.body,
  )
}
