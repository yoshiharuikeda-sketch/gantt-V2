import type { TimelineAxis } from '@/lib/utils/timelineAxis'
import { FoldedBarMarks } from './FoldedBarMarks'
import { intervalLanes } from '@/lib/utils/collapsedTasks'
import type { TaskWithBaseline } from '@/types'

import { TaskBarLabel } from './TaskBarLabel'
import { MilestoneLabel } from './MilestoneLabel'

import { barLineColor, barSurface, resolveBarAppearance, type BarPreferences } from '@/lib/utils/barAppearance'

export function CollapsedPhaseBar({ preferences, onBarContextMenu, tasks, axis, rowHeight, selectedIds = [] }: {
  onBarContextMenu: (e: React.MouseEvent<HTMLDivElement>, taskId: string) => void
  selectedIds?: string[]
  preferences: BarPreferences; tasks: TaskWithBaseline[]; axis: TimelineAxis; rowHeight: number
}) {
  const { dayWidth } = axis
  const getX = (date: string) => axis.xAtDay(axis.offset(date))
  const getWidth = (start: string, end: string) => axis.bar(start, end)?.width ?? 0
  const { bars, laneCount } = intervalLanes(tasks)
  const laneHeight = (rowHeight - 8) / Math.max(1, laneCount)
  return <>{bars.map(({ task, lane }, index) => {
    const geometry = axis.bar(task.start_date, task.end_date)
    if (!geometry) return null
    const appearance = resolveBarAppearance(preferences, task, task.start_date === task.end_date ? 'milestone' : 'task')
    if (task.start_date === task.end_date) {
      const centerX = getX(task.start_date) + dayWidth / 2
      const centered = appearance.labelAlign === 'center'
      const size = Math.min(14, Math.max(3, (laneHeight - (centered ? 14 : 2)) / Math.SQRT2))
      const halfDiagonal = size / Math.SQRT2
      const centerY = 4 + lane * laneHeight + (centered ? Math.max(0, laneHeight - halfDiagonal - 2) : (laneHeight - 2) / 2)
      const next = bars.slice(index + 1).find(bar => bar.lane === lane)
      const previous = bars.slice(0, index).reverse().find(bar => bar.lane === lane)
      const maximumWidth = appearance.labelAlign === 'right'
        ? Math.min(160, next ? Math.max(0, getX(next.task.start_date) - centerX - halfDiagonal - 8) : 160)
        : !centered ? Math.min(160, Math.max(0, centerX - halfDiagonal - 8 - (previous
          ? getX(previous.task.start_date) + getWidth(previous.task.start_date, previous.task.end_date) : 0)))
          : 160
      const description = `${task.name}：${task.start_date}（マイルストーン・展開して編集）`
      return <div key={task.id} onContextMenu={e => onBarContextMenu(e, task.id)} title={description} aria-label={description}>
        <div data-gantt-bar={task.id} role="button" aria-pressed={selectedIds.includes(task.id)} tabIndex={0} aria-label={`${task.name}のバー`} className="absolute cursor-default"
          style={{ outline: selectedIds.includes(task.id) ? '2px solid #2563eb' : undefined, outlineOffset: 2, backgroundColor: appearance.color, left: centerX - size / 2, top: centerY - size / 2,
            width: size, height: size, transform: 'rotate(45deg)', zIndex: 2 }} />
        {laneHeight >= (centered ? 18 : 12) && <MilestoneLabel compact name={task.name} appearance={appearance}
          centerX={centerX} centerY={centerY} halfDiagonal={halfDiagonal} maximumWidth={maximumWidth} />}
      </div>
    }
    return (
    <div key={task.id} data-gantt-bar={task.id} role="button" aria-pressed={selectedIds.includes(task.id)} tabIndex={0} onContextMenu={e => onBarContextMenu(e, task.id)}
      title={`${task.name}：${task.start_date} → ${task.end_date}（展開して編集）`}
      aria-label={`${task.name}：${task.start_date} → ${task.end_date}`}
      className="absolute rounded-sm overflow-hidden whitespace-nowrap text-white text-[10px] px-1 cursor-default"
      style={{ outline: selectedIds.includes(task.id) ? '2px solid #2563eb' : undefined, outlineOffset: 2, left: getX(task.start_date),
        width: getWidth(task.start_date, task.end_date),
        top: 4 + lane * laneHeight, height: Math.max(1, laneHeight - 2),
        lineHeight: `${Math.max(1, laneHeight - 2)}px`, ...(appearance.style === 'standard'
          ? { backgroundColor: appearance.color }
          : { ...barSurface(appearance.color, appearance.style), color: appearance.style === 'line' ? barLineColor(appearance.color) : appearance.color,
            ...(appearance.style === 'line' ? { backgroundImage: `linear-gradient(to bottom, transparent calc(100% - 2px), ${barLineColor(appearance.color)} calc(100% - 2px))` } : {}) }) }}>
      <FoldedBarMarks axis={axis} x={geometry.x} width={geometry.width} />
      {laneHeight >= 14 && <TaskBarLabel compact name={task.name} appearance={appearance}
        width={Math.max(0, getWidth(task.start_date, task.end_date) - (appearance.style === 'line' || appearance.style === 'standard' ? 0 : 3))} originX={getX(task.start_date)}
        above={appearance.style === 'line'} top={0} minimumWidth={0} />}
    </div>
    )
  })}</>
}
