'use client'

import { createPortal } from 'react-dom'
import { useLocale } from '@/components/i18n/LocaleController'
import { getColumnLabel, type CustomColumnDefinition } from '@/lib/utils/customColumns'
import { useBarAppearanceStore } from '@/store/barAppearanceStore'
import { useProjectStore } from '@/store/projectStore'
import type { ColumnDragGhostState } from '@/hooks/useColumnReorder'

const EMPTY_CUSTOM_COLUMNS: readonly CustomColumnDefinition[] = []

export function ColumnDragGhost({ ghost }: { ghost: ColumnDragGhostState | null }) {
  const locale = useLocale()
  const projectId = useProjectStore(s => s.currentProject?.id ?? null)
  const customColumns = useBarAppearanceStore(
    s => (projectId ? s.preferences[projectId]?.customColumns : undefined) ?? EMPTY_CUSTOM_COLUMNS,
  )
  if (!ghost) return null
  return createPortal(
    <div className="pointer-events-none fixed inset-0 z-[100]" aria-hidden="true" data-column-drag-ghost>
      <div
        className="absolute flex items-center gap-2 rounded border-2 border-indigo-500 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-900 shadow-lg"
        style={{ left: ghost.x, top: ghost.y }}
      >
        <span>↔</span>
        {getColumnLabel(ghost.col, locale, customColumns)}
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
