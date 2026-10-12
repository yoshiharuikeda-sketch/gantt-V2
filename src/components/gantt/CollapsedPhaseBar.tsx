import { getBarWidth, getBarX } from '@/lib/ganttUtils'
import { intervalLanes } from '@/lib/utils/collapsedTasks'
import type { TaskWithBaseline } from '@/types'

const colors: Record<string, string> = {
  not_started: '#94a3b8', in_progress: '#6366f1', completed: '#22c55e', blocked: '#ef4444',
}

export function CollapsedPhaseBar({ tasks, timelineStart, dayWidth, rowHeight }: {
  tasks: TaskWithBaseline[]; timelineStart: Date; dayWidth: number; rowHeight: number
}) {
  const { bars, laneCount } = intervalLanes(tasks)
  const laneHeight = (rowHeight - 8) / Math.max(1, laneCount)
  return <>{bars.map(({ task, lane }, index) => {
    if (task.start_date === task.end_date) {
      const centerX = getBarX(task.start_date, timelineStart, dayWidth) + dayWidth / 2
      const size = Math.min(14, Math.max(3, (laneHeight - 2) / Math.SQRT2))
      const halfDiagonal = size / Math.SQRT2
      const centerY = 4 + lane * laneHeight + (laneHeight - 2) / 2
      const next = bars.slice(index + 1).find(bar => bar.lane === lane)
      const previous = bars.slice(0, index).reverse().find(bar => bar.lane === lane)
      const rightSpace = next
        ? getBarX(next.task.start_date, timelineStart, dayWidth) - centerX - halfDiagonal - 8
        : 160
      const previousEnd = previous
        ? getBarX(previous.task.start_date, timelineStart, dayWidth) + getBarWidth(previous.task.start_date, previous.task.end_date, dayWidth)
        : 0
      const leftSpace = centerX - halfDiagonal - previousEnd - 8
      const labelOnLeft = rightSpace < 80 && leftSpace > rightSpace
      const labelWidth = Math.max(0, Math.min(160, labelOnLeft ? leftSpace : rightSpace))
      const description = `${task.name}：${task.start_date}（マイルストーン・展開して編集）`
      return <div key={task.id} title={description} aria-label={description}>
        <div className="absolute bg-amber-500 cursor-default"
          style={{ left: centerX - size / 2, top: centerY - size / 2,
            width: size, height: size, transform: 'rotate(45deg)', zIndex: 2 }} />
        <span className="absolute truncate text-[10px] text-amber-800 cursor-default"
          style={{ left: labelOnLeft ? centerX - halfDiagonal - 4 - labelWidth : centerX + halfDiagonal + 4,
            top: centerY - Math.min(14, laneHeight) / 2, width: labelWidth,
            lineHeight: `${Math.min(14, laneHeight)}px`,
            textAlign: labelOnLeft ? 'right' : 'left' }}>
          {task.name}
        </span>
      </div>
    }
    return (
    <div key={task.id}
      title={`${task.name}：${task.start_date} → ${task.end_date}（展開して編集）`}
      aria-label={`${task.name}：${task.start_date} → ${task.end_date}`}
      className="absolute rounded-sm overflow-hidden whitespace-nowrap text-white text-[10px] px-1 cursor-default"
      style={{ left: getBarX(task.start_date, timelineStart, dayWidth),
        width: getBarWidth(task.start_date, task.end_date, dayWidth),
        top: 4 + lane * laneHeight, height: Math.max(1, laneHeight - 2),
        lineHeight: `${Math.max(1, laneHeight - 2)}px`, backgroundColor: colors[task.status] ?? colors.not_started }}>
      {laneHeight >= 14 ? task.name : ''}
    </div>
    )
  })}</>
}
