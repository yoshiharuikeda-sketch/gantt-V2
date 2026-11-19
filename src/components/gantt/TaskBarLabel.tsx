'use client'

import { barLabelColor, barLabelLayout, type BarAppearance } from '@/lib/utils/barAppearance'
import { useTimelineViewport } from './TimelineViewport'

export function TaskBarLabel({ name, appearance, width, above = false, minimumWidth, originX, top, compact = false }: {
  name: string
  appearance: Partial<BarAppearance>
  width: number
  above?: boolean
  minimumWidth?: number
  originX?: number
  compact?: boolean
  top?: number
}) {
  const viewport = useTimelineViewport()
  return <span data-bar-label className={`pointer-events-none absolute z-[2] flex items-center font-medium ${compact ? 'text-[10px]' : 'text-xs'}`}
    style={{ ...barLabelLayout(width, appearance.labelAlign, minimumWidth ?? (above ? 120 : 0), originX, viewport),
      top: top ?? (above ? -6 : 0), height: above ? (compact ? 10 : 14) : '100%',
      paddingInline: above ? 0 : 6, color: barLabelColor({ ...appearance, style: above ? 'line' : appearance.style }) }}>
    <span className="block w-full truncate">{name}</span>
  </span>
}
