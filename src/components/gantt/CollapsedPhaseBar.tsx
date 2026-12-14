'use client'

import type { TimelineAxis } from '@/lib/utils/timelineAxis'
import { collapsedBarDateLabels } from '@/lib/utils/collapsedBarDates'
import { FoldedBarMarks } from './FoldedBarMarks'
import { collapsedLineCapPlacement, intervalLanes } from '@/lib/utils/collapsedTasks'
import type { TaskWithBaseline } from '@/types'

import { CollapsedDateLabels, type CollapsedDateLabel } from './CollapsedDateLabels'
import { MilestoneGraphic } from './MilestoneGraphic'
import { milestoneExtent } from '@/lib/utils/milestoneAppearance'
import { BarDates } from './BarDates'
import { TaskBarLabel } from './TaskBarLabel'
import { MilestoneLabel } from './MilestoneLabel'
import { LineBarGraphic } from './LineBarGraphic'

import { barLineColor, barSurface, resolveBarAppearance, type BarPreferences } from '@/lib/utils/barAppearance'
import { useT } from '@/components/i18n/LocaleController'

export function CollapsedPhaseBar({ preferences, onBarContextMenu, onMove, tasks, axis, rowHeight, selectedIds = [] }: {
  onBarContextMenu: (e: React.MouseEvent<HTMLDivElement>, taskId: string) => void
  onMove?: (e: React.MouseEvent, task: TaskWithBaseline) => void
  selectedIds?: string[]
  preferences: BarPreferences; tasks: TaskWithBaseline[]; axis: TimelineAxis; rowHeight: number
}) {
  const t = useT()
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

  const dateLabels = collapsedBarDateLabels(items.map(item => ({ ...item, showDates: !!item.appearance.showDates && !item.isMilestone })))
  const positionedDates: CollapsedDateLabel[] = items.flatMap((item, index) => {
    if (!item.appearance.showDates || item.isMilestone || (!singleLane && laneHeight < 14)) return []
    const top = singleLane ? rowHeight * 0.7 + 1 : 4 + item.lane * laneHeight + Math.max(1, laneHeight - 12) + 1
    const dates = dateLabels[index]
    const labels: CollapsedDateLabel[] = []
    if (dates.start) labels.push({ text: dates.start, x: item.x, top, lane: item.lane, align: item.width < 64 ? 'right' : 'left' })
    if (dates.end) labels.push({ text: dates.end, x: item.x + item.width, top, lane: item.lane, align: item.width < 64 ? 'left' : 'right' })
    if (dates.join) labels.push({ text: dates.join, x: item.x + item.width, top, lane: item.lane, align: 'center' })
    return labels
  })
  return <>{items.map((item, index) => {
    const { task, lane, geometry, isMilestone, appearance } = item
    if (isMilestone) {
      const centerX = axis.xAtDay(axis.offset(task.start_date)) + dayWidth / 2
      const centered = appearance.labelAlign === 'center'
      const size = milestoneExtent(appearance, singleLane ? rowHeight - (appearance.showDates ? 12 : 4) : Math.max(3, laneHeight - (centered ? 14 : 2)))
      const halfDiagonal = size / 2
      const centerY = singleLane
        ? (centered ? Math.min(rowHeight * 0.65, rowHeight - halfDiagonal - (appearance.showDates ? 10 : 2)) : rowHeight / 2)
        : 4 + lane * laneHeight + (centered ? Math.max(0, laneHeight - halfDiagonal - 2) : (laneHeight - 2) / 2)
      const next = items.slice(index + 1).find(bar => bar.lane === lane)
      const previous = items.slice(0, index).reverse().find(bar => bar.lane === lane)
      const maximumWidth = appearance.labelAlign === 'right'
        ? Math.min(160, next ? Math.max(0, next.x - centerX - halfDiagonal - 8) : 160)
        : !centered ? Math.min(160, Math.max(0, centerX - halfDiagonal - 8 - (previous ? previous.x + previous.width : 0)))
          : 160
      const description = t(`${task.name}：${task.start_date}（マイルストーン・展開して編集）`, `${task.name}: ${task.start_date} (Milestone — expand to edit)`)
      return <div key={task.id} onContextMenu={e => onBarContextMenu(e, task.id)} title={description} aria-label={description}>
        <div data-gantt-bar={task.id} onMouseDown={e => { if (e.button === 0) onMove?.(e, task) }} role="button" aria-pressed={selectedIds.includes(task.id)} tabIndex={0} aria-label={t(`${task.name}のバー`, `${task.name} bar`)} className="absolute cursor-default"
          style={{ outline: selectedIds.includes(task.id) ? '2px solid #2563eb' : undefined, outlineOffset: 2, left: centerX - size / 2, top: centerY - size / 2,
            width: size, height: size, zIndex: 2 }}><MilestoneGraphic shape={appearance.milestoneShape} size={size} color={appearance.color} /></div>
        {appearance.showDates && (singleLane || laneHeight >= 14) && <BarDates singleDate start={task.start_date} end={task.end_date} width={size} left={centerX - size / 2} top={singleLane ? rowHeight - 10 : centerY + halfDiagonal} />}
        {laneHeight >= (centered ? 18 : 12) && <MilestoneLabel sideTask={task.is_side_task} name={`${preferences.scheduleAnchorTaskId === task.id ? '⚑ ' : ''}${task.name}`} appearance={appearance}
          centerX={centerX} centerY={centerY} halfDiagonal={halfDiagonal} maximumWidth={maximumWidth} />}
      </div>
    }

    const isLine = appearance.style === 'line'
    const showDates = appearance.showDates && (singleLane || laneHeight >= 14)
    const barTop = singleLane ? rowHeight * 0.2 : 4 + lane * laneHeight
    const barHeight = singleLane ? rowHeight * (showDates ? 0.5 : 0.6) : Math.max(1, laneHeight - (showDates ? 12 : 2))
    const { leftCap, rightCap } = collapsedLineCapPlacement(items, index)
    const progressWidth = !isLine
      ? Math.max(0, Math.min(geometry.width, axis.xAtDay(axis.offset(task.start_date) + (axis.offset(task.end_date) - axis.offset(task.start_date) + 1) * task.progress / 100) - geometry.x))
      : 0

    return (
      <div key={task.id} data-gantt-bar={task.id} onMouseDown={e => { if (e.button === 0) onMove?.(e, task) }} role="button" aria-pressed={selectedIds.includes(task.id)} tabIndex={0} onContextMenu={e => onBarContextMenu(e, task.id)}
        title={t(`${task.name}：${task.start_date} → ${task.end_date}（展開して編集）`, `${task.name}: ${task.start_date} → ${task.end_date} (expand to edit)`)}
        aria-label={t(`${task.name}：${task.start_date} → ${task.end_date}`, `${task.name}: ${task.start_date} → ${task.end_date}`)}
        className={`absolute whitespace-nowrap cursor-default overflow-visible`}
        style={{
          outline: selectedIds.includes(task.id) ? '2px solid #2563eb' : undefined,
          outlineOffset: 2,
          left: geometry.x,
          width: geometry.width,
          top: barTop,
          height: barHeight,
          ...(isLine
            ? { borderRadius: 0, backgroundColor: 'transparent', border: 'none', color: barLineColor(appearance.color) }
            : barSurface(appearance.color, appearance.style, appearance.barPattern)),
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
        {laneHeight >= 14 && <TaskBarLabel sideTask={task.is_side_task} name={task.name} appearance={appearance}
          width={isLine ? geometry.width : Math.max(0, geometry.width - 3)}
          originX={isLine ? geometry.x : geometry.x + 1.5}
          above={isLine} top={0} minimumWidth={0} />}
      </div>
    )
  })}<CollapsedDateLabels labels={positionedDates} /></>
}
