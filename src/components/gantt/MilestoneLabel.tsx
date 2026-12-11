import { SIDE_TASK_TEXT_STYLE } from '@/lib/utils/sideTasks'
import { barLabelColor, milestoneLabelLayout, type BarAppearance } from '@/lib/utils/barAppearance'

export function MilestoneLabel({ sideTask = false, name, appearance, centerX, centerY, halfDiagonal, originX = 0, maximumWidth = 160, compact = false }: {
  sideTask?: boolean
  name: string
  appearance: Partial<BarAppearance>
  centerX: number
  centerY: number
  halfDiagonal: number
  originX?: number
  maximumWidth?: number
  compact?: boolean
}) {
  const alignment = appearance.labelAlign ?? 'center'
  const layout = milestoneLabelLayout(centerX, halfDiagonal, alignment, maximumWidth)
  const height = compact ? 10 : 14
  return <span data-bar-label data-compact={compact} className={`pointer-events-none absolute truncate font-medium ${compact ? 'text-[10px]' : 'text-xs'}`}
    style={{ ...layout, left: layout.left - originX, height, lineHeight: `${height}px`, color: barLabelColor({ labelColor: appearance.labelColor }),
      ...(sideTask ? SIDE_TASK_TEXT_STYLE : {}),
      top: alignment === 'center' ? Math.max(0, centerY - halfDiagonal - height - 2) : centerY - height / 2 }}>
    {name}
  </span>
}
