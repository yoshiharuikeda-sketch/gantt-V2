'use client'

import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip'
import type { TimelineAxis } from '@/lib/utils/timelineAxis'
import { FoldedBarMarks } from './FoldedBarMarks'
import { format, parseISO } from '@/lib/utils/dateUtils'
import { useProjectStore } from '@/store/projectStore'
import { canEditAssignedTask } from '@/lib/utils/taskResponsibility'
import { useTaskStore } from '@/store/taskStore'
import type { TaskWithBaseline, UserPermissions } from '@/types'
import type { Task } from '@/types'
import { BarDates } from './BarDates'
import { MilestoneGraphic } from './MilestoneGraphic'
import { milestoneExtent } from '@/lib/utils/milestoneAppearance'
import { TaskBarLabel } from './TaskBarLabel'
import { MilestoneLabel } from './MilestoneLabel'
import { LineBarGraphic } from './LineBarGraphic'

import { barSurface, groupBarSurface, resolveBarAppearance, type BarPreferences } from '@/lib/utils/barAppearance'
import { useT } from '@/components/i18n/LocaleController'

interface GanttBarProps {
  onBarContextMenu: (e: React.MouseEvent<HTMLDivElement>, taskId: string) => void
  selected?: boolean
  preferences: BarPreferences
  task: TaskWithBaseline
  axis: TimelineAxis
  rowHeight: number
  displayStart: string
  displayEnd: string
  isDragging: boolean
  permissions: UserPermissions | null
  onDragStart: (e: React.MouseEvent, task: Task, mode: 'move' | 'resize-left' | 'resize-right') => void
}

export function GanttBar({
  preferences,
  selected = false,
  onBarContextMenu,
  task,
  axis,
  rowHeight,
  displayStart,
  displayEnd,
  isDragging,
  permissions,
  onDragStart,
}: GanttBarProps) {
  const t = useT()
  const currentUserId = useProjectStore((s) => s.currentUserId)
  const tasks = useTaskStore(s => s.tasks)
  const isPhase = task.children.length > 0
  const canEdit = !isPhase && (permissions !== null && currentUserId !== null
    ? canEditAssignedTask(permissions.role, currentUserId, task, tasks)
    : (permissions?.canEdit ?? false))
  const appearance = resolveBarAppearance(preferences, task, isPhase ? 'phase' : displayStart === displayEnd ? 'milestone' : 'task')
  const barColor = appearance.color

  const { dayWidth } = axis
  const geometry = axis.bar(displayStart, displayEnd)
  const x = geometry?.x ?? 0
  const width = geometry?.width ?? 0
  const top = rowHeight * 0.2
  const height = rowHeight * (appearance.showDates ? 0.5 : 0.6)

  const fmtDate = (d: string | null) => d ? format(parseISO(d), 'yyyy/MM/dd') : '-'

  const isMilestone = displayStart === displayEnd

  const hasBaseline = Boolean(task.baseline?.start_date && task.baseline?.end_date)
  const baseline = hasBaseline ? axis.bar(task.baseline!.start_date!, task.baseline!.end_date!) : null
  const baselineX = baseline?.x ?? 0
  const baselineWidth = baseline?.width ?? 0
  if (!geometry) return null

  if (isPhase) {
    if (appearance.hidden) return null
    const standard = appearance.style === 'standard'
    const isLine = appearance.style === 'line'
    return <div data-gantt-bar={task.id} role="button" aria-pressed={selected} tabIndex={0} aria-label={t(`${task.name}のバー`, `${task.name} bar`)} onContextMenu={e => onBarContextMenu(e, task.id)} className="absolute"
      title={t(`${task.name}（グループ） ${fmtDate(displayStart)} → ${fmtDate(displayEnd)}`, `${task.name} (Group) ${fmtDate(displayStart)} → ${fmtDate(displayEnd)}`)}
      style={{ outline: selected ? '2px solid #2563eb' : undefined, outlineOffset: 3, left: x, top: standard ? rowHeight * 0.35 : top, width, height: standard ? rowHeight * 0.3 : height }}>
      {isLine ? <LineBarGraphic width={width} color={barColor} pattern={appearance.linePattern} endCap={appearance.lineEndCap} />
        : <div className="absolute inset-0" style={groupBarSurface(barColor, appearance.style, appearance.barPattern)} />}
      <FoldedBarMarks axis={axis} x={x} width={width} />
      <TaskBarLabel sideTask={task.is_side_task} name={task.name} appearance={appearance} width={width} originX={x}
        above={standard || isLine} top={standard ? -14 : undefined} />
      {appearance.showDates && <BarDates start={displayStart} end={displayEnd} width={width} top={standard ? rowHeight * 0.3 + 1 : height + 1} />}
    </div>
  }

  if (isMilestone) {
    const extent = milestoneExtent(appearance, rowHeight - (appearance.showDates ? 12 : 4))
    const centerX = x + dayWidth / 2
    const desiredCenterY = appearance.labelAlign === 'center' ? rowHeight * 0.65 : rowHeight / 2
    const milestoneCenterY = Math.min(desiredCenterY, rowHeight - extent / 2 - (appearance.showDates ? 10 : 2))
    const anchorWidth = Math.max(24, extent)
    const anchorX = centerX - anchorWidth / 2
    return <Tooltip>
      <TooltipTrigger render={<div data-gantt-bar={task.id} role="button" aria-pressed={selected} tabIndex={0} aria-label={t(`${task.name}のバー`, `${task.name} bar`)}
        onContextMenu={e => onBarContextMenu(e, task.id)}
        className={`absolute ${canEdit ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'} hover:brightness-110 ${isDragging ? 'opacity-80 z-20' : ''}`}
        style={{ outline: selected ? '2px solid #2563eb' : undefined, outlineOffset: 2, left: anchorX, top: 0, width: anchorWidth, height: rowHeight, zIndex: 2 }}
        onMouseDown={canEdit ? e => { if (e.button === 0) onDragStart(e, task, 'move') } : undefined} />}>
        <div className="absolute" style={{ left: (anchorWidth - extent) / 2, top: milestoneCenterY - extent / 2 }}>
          <MilestoneGraphic shape={appearance.milestoneShape} size={extent} color={barColor} />
        </div>
        <MilestoneLabel sideTask={task.is_side_task} name={`${preferences.scheduleAnchorTaskId === task.id ? '⚑ ' : ''}${task.name}`} appearance={appearance} centerX={centerX} centerY={milestoneCenterY}
          halfDiagonal={extent / 2} originX={anchorX} />
        {appearance.showDates && <BarDates singleDate start={displayStart} end={displayEnd} width={anchorWidth} top={rowHeight - 10} />}
      </TooltipTrigger>
      <TooltipContent side="top"><div className="space-y-0.5 text-xs"><p className="font-semibold">{task.name}</p><p>{fmtDate(displayStart)}</p>{!isPhase && <p>{t(`進捗: ${task.progress}%`, `Progress: ${task.progress}%`)}</p>}</div></TooltipContent>
    </Tooltip>
  }

  return (
    <>
      {/* Baseline ghost bar — rendered behind the main bar */}
      {hasBaseline && baseline && (
        <div
          className="absolute rounded pointer-events-none"
          style={{
            left: baselineX,
            top,
            width: baselineWidth,
            height,
            backgroundColor: barColor,
            opacity: 0.4,
            border: `1px dashed ${barColor}`,
            zIndex: 1,
          }}
        />
      )}

      {/* Main bar */}
      <Tooltip>
        <TooltipTrigger
            render={
              <div
                data-gantt-bar={task.id} role="button" aria-pressed={selected} tabIndex={0}
                aria-label={t(`${task.name}のバー`, `${task.name} bar`)}
                onContextMenu={e => onBarContextMenu(e, task.id)}
                className={`absolute ${appearance.style === 'line' ? 'overflow-visible' : 'overflow-hidden'} group ${
                  canEdit ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
                } hover:brightness-110 ${isDragging ? 'opacity-80 z-20' : ''}`}
                style={{
                  outline: selected ? '2px solid #2563eb' : undefined,
                  outlineOffset: 3,
                  left: x,
                  top,
                  width,
                  height,
                  ...(appearance.style === 'line'
                    ? { borderRadius: 0, backgroundColor: 'transparent', border: 'none' }
                    : barSurface(barColor, appearance.style, appearance.barPattern)),
                  transition: isDragging ? 'none' : undefined,
                  zIndex: 2,
                }}
                onMouseDown={canEdit ? (e) => { if (e.button === 0) onDragStart(e, task, 'move') } : undefined}
              />
            }
          >
            {appearance.style === 'line' && (
              <LineBarGraphic width={width} color={barColor} pattern={appearance.linePattern} endCap={appearance.lineEndCap} />
            )}
            {/* Resize handle left */}
            {canEdit && (
              <div
                className="absolute left-0 top-0 bottom-0 w-2 cursor-ew-resize opacity-0 group-hover:opacity-100"
                onMouseDown={(e) => { if (e.button !== 0) return; e.stopPropagation(); onDragStart(e, task, 'resize-left') }}
              />
            )}

            {/* Progress fill */}
            {!isPhase && appearance.style !== 'line' && <div
              className="absolute left-0 top-0 bottom-0 rounded-sm pointer-events-none"
              style={{ width: Math.max(0, Math.min(width, axis.xAtDay(axis.offset(displayStart) + (axis.offset(displayEnd) - axis.offset(displayStart) + 1) * task.progress / 100) - x)), backgroundColor: barColor + '88', borderRadius: appearance.style === 'rounded' ? 999 : 2 }}
            />}

            <FoldedBarMarks axis={axis} x={x} width={width} />
            <TaskBarLabel sideTask={task.is_side_task} name={task.name}
              appearance={appearance} width={appearance.style === 'line' ? width : Math.max(0, width - 3)}
              originX={appearance.style === 'line' ? x : x + 1.5} above={appearance.style === 'line'} />

            {/* Resize handle right */}
            {canEdit && (
              <div
                className="absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize opacity-0 group-hover:opacity-100"
                onMouseDown={(e) => { if (e.button !== 0) return; e.stopPropagation(); onDragStart(e, task, 'resize-right') }}
              />
            )}
        </TooltipTrigger>
        <TooltipContent side="top">
          <div className="text-xs space-y-0.5">
            <p className="font-semibold">{task.name}</p>
            <p>{fmtDate(displayStart)} → {fmtDate(displayEnd)}</p>
            {!isPhase && <p>{t(`進捗: ${task.progress}%`, `Progress: ${task.progress}%`)}</p>}
            {hasBaseline && (
              <p className="text-muted-foreground">
                {t('基準', 'Baseline')}: {fmtDate(task.baseline!.start_date)} → {fmtDate(task.baseline!.end_date)}
              </p>
            )}
          </div>
        </TooltipContent>
      </Tooltip>
      {appearance.showDates && <BarDates start={displayStart} end={displayEnd} width={width} left={x} top={Math.min(rowHeight - 10, top + height + 1)} />}
    </>
  )
}
