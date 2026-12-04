import type { TimelineAxis } from '@/lib/utils/timelineAxis'
import { FoldedBarMarks } from './FoldedBarMarks'
import { collapsedLineCapPlacement, intervalLanes } from '@/lib/utils/collapsedTasks'
import type { TaskWithBaseline } from '@/types'

import { TaskBarLabel } from './TaskBarLabel'
import { MilestoneLabel } from './MilestoneLabel'
import { LineBarGraphic } from './LineBarGraphic'

import { barLineColor, barSurface, resolveBarAppearance, type BarPreferences } from '@/lib/utils/barAppearance'

export function CollapsedPhaseBar({ preferences, onBarContextMenu, tasks, axis, rowHeight, selectedIds = [] }: {
  onBarContextMenu: (e: React.MouseEvent<HTMLDivElement>, taskId: string) => void
  selectedIds?: string[]
  preferences: BarPreferences; tasks: TaskWithBaseline[]; axis: TimelineAxis; rowHeight: number
}) {
  const { dayWidth } = axis
  const { bars, laneCount } = intervalLanes(tasks)
  const laneHeight = (rowHeight - 8) / Math.max(1, laneCount)
  const singleLane = laneCount <= 1

  const items = bars.flatMap(({ task, lane }) => {
    const geometry = axis.bar(task.start_date, task.end_date)
    if (!geometry) return []
    const isMilestone = task.start_date === task.end_date
    const appearance = resolveBarAppearance(preferences, task, isMilestone ? 'milestone' : 'task')
    return [{
      task,
      lane,
      geometry,
      isMilestone,
      appearance,
      startDate: task.start_date,
      endDate: task.end_date,
      style: appearance.style,
      endCap: appearance.lineEndCap ?? 'none',
      x: geometry.x,
      width: geometry.width,
    }]
  })

  return <>{items.map((item, index) => {
    const { task, lane, geometry, isMilestone, appearance } = item
    if (isMilestone) {
      const centerX = axis.xAtDay(axis.offset(task.start_date)) + dayWidth / 2
      const centered = appearance.labelAlign === 'center'
      const size = singleLane ? 14 : Math.min(14, Math.max(3, (laneHeight - (centered ? 14 : 2)) / Math.SQRT2))
      const halfDiagonal = size / Math.SQRT2
      const centerY = singleLane
        ? (centered ? rowHeight * 0.65 : rowHeight / 2)
        : 4 + lane * laneHeight + (centered ? Math.max(0, laneHeight - halfDiagonal - 2) : (laneHeight - 2) / 2)
      const next = items.slice(index + 1).find(bar => bar.lane === lane)
      const previous = items.slice(0, index).reverse().find(bar => bar.lane === lane)
      const maximumWidth = appearance.labelAlign === 'right'
        ? Math.min(160, next ? Math.max(0, next.x - centerX - halfDiagonal - 8) : 160)
        : !centered ? Math.min(160, Math.max(0, centerX - halfDiagonal - 8 - (previous ? previous.x + previous.width : 0)))
          : 160
      const description = `${task.name}：${task.start_date}（マイルストーン・展開して編集）`
      return <div key={task.id} onContextMenu={e => onBarContextMenu(e, task.id)} title={description} aria-label={description}>
        <div data-gantt-bar={task.id} role="button" aria-pressed={selectedIds.includes(task.id)} tabIndex={0} aria-label={`${task.name}のバー`} className="absolute cursor-default"
          style={{ outline: selectedIds.includes(task.id) ? '2px solid #2563eb' : undefined, outlineOffset: 2, backgroundColor: appearance.color, left: centerX - size / 2, top: centerY - size / 2,
            width: size, height: size, transform: 'rotate(45deg)', zIndex: 2 }} />
        {laneHeight >= (centered ? 18 : 12) && <MilestoneLabel name={task.name} appearance={appearance}
          centerX={centerX} centerY={centerY} halfDiagonal={halfDiagonal} maximumWidth={maximumWidth} />}
      </div>
    }

    const isLine = appearance.style === 'line'
    const barTop = singleLane ? rowHeight * 0.2 : 4 + lane * laneHeight
    const barHeight = singleLane ? rowHeight * 0.6 : Math.max(1, laneHeight - 2)
    const { leftCap, rightCap } = collapsedLineCapPlacement(items, index)
    const progressWidth = !isLine
      ? Math.max(0, Math.min(geometry.width, axis.xAtDay(axis.offset(task.start_date) + (axis.offset(task.end_date) - axis.offset(task.start_date) + 1) * task.progress / 100) - geometry.x))
      : 0

    return (
      <div key={task.id} data-gantt-bar={task.id} role="button" aria-pressed={selectedIds.includes(task.id)} tabIndex={0} onContextMenu={e => onBarContextMenu(e, task.id)}
        title={`${task.name}：${task.start_date} → ${task.end_date}（展開して編集）`}
        aria-label={`${task.name}：${task.start_date} → ${task.end_date}`}
        className={`absolute whitespace-nowrap cursor-default ${isLine ? 'overflow-visible' : 'overflow-hidden'}`}
        style={{
          outline: selectedIds.includes(task.id) ? '2px solid #2563eb' : undefined,
          outlineOffset: 2,
          left: geometry.x,
          width: geometry.width,
          top: barTop,
          height: barHeight,
          ...(isLine
            ? { borderRadius: 0, backgroundColor: 'transparent', border: 'none', color: barLineColor(appearance.color) }
            : barSurface(appearance.color, appearance.style)),
        }}>
        {!isLine && progressWidth > 0 && (
          <div
            className="pointer-events-none absolute left-0 top-0 bottom-0 rounded-sm"
            style={{ width: progressWidth, backgroundColor: appearance.color + '88', borderRadius: appearance.style === 'rounded' ? 999 : 2 }}
          />
        )}
        {isLine && (
          <LineBarGraphic width={geometry.width} color={appearance.color}
            pattern={appearance.linePattern} endCap={appearance.lineEndCap}
            leftCap={leftCap} rightCap={rightCap} compact={!singleLane} />
        )}
        <FoldedBarMarks axis={axis} x={geometry.x} width={geometry.width} />
        {laneHeight >= 14 && <TaskBarLabel name={task.name} appearance={appearance}
          width={isLine ? geometry.width : Math.max(0, geometry.width - 3)}
          originX={isLine ? geometry.x : geometry.x + 1.5}
          above={isLine} top={0} minimumWidth={0} />}
      </div>
    )
  })}</>
}
