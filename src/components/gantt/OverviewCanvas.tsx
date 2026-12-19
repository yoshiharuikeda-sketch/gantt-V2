'use client'

import { useRef, useState, useLayoutEffect } from 'react'
import { addDays, format, parseISO } from 'date-fns'
import {
  isPeriodShape,
  layoutOverview,
  overviewLeader,
  type OverviewItem,
  type Resolved,
} from '@/lib/utils/overviewTimeline'
import { timelineBarSurface } from '@/lib/utils/barAppearance'
import { toLayoutPixels } from '@/lib/utils/appZoom'
import { createDragDateRange, axisDateAtX, axisDragDelta, type TimelineAxis } from '@/lib/utils/timelineAxis'

type Draft = { id: string; start?: string; end?: string; placement: NonNullable<OverviewItem['placement']> }

function TimelineLabel({
  anchor,
  y,
  left,
  top,
  width,
  span,
  item,
  ...events
}: {
  anchor: number
  y: number
  left: number
  top: number
  width: number
  span: number
  item: Resolved
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const text = useRef<HTMLSpanElement>(null)
  const [measured, setMeasured] = useState<number>()
  const leader = item.shape === 'text' ? null : overviewLeader(anchor, y, left, top, width, span, item.size, measured)
  const connected = !!leader
  useLayoutEffect(() => {
    const node = text.current
    if (!node || !connected) return
    const observer = new ResizeObserver(([entry]) => setMeasured(entry.contentRect.width))
    observer.observe(node)
    return () => observer.disconnect()
  }, [connected])
  return (
    <>
      {leader && (
        <svg className="pointer-events-none absolute inset-0 h-full w-full">
          <line x1={anchor} y1={y + 28} x2={leader.x} y2={leader.y} stroke={item.color} />
        </svg>
      )}
      <button
        {...events}
        className="absolute flex touch-none items-center justify-center bg-transparent text-center font-medium enabled:cursor-move"
        style={{ left, top, width, height: 22, fontSize: item.size, color: item.labelColor ?? item.color }}
      >
        <span ref={text} className="truncate">
          {item.label}
        </span>
      </button>
    </>
  )
}

export function OverviewCanvas({
  axis,
  items,
  onEdit,
  onMove,
  onAdd,
}: {
  axis: TimelineAxis
  items: Resolved[]
  onEdit?: (id: string, anchor: DOMRect) => void
  onMove?: (draft: Draft) => void
  onAdd?: (date: string, end?: string, anchor?: DOMRect) => void
}) {
  const [drag, setDrag] = useState<Draft | null>(null)
  const moved = useRef(false)
  const preview =
    drag?.start && drag.end
      ? items.map((i) => (i.id === drag.id ? { ...i, start: drag.start ?? i.start, end: drag.end ?? i.end } : i))
      : items
  const { boxes, height } = layoutOverview(preview, axis)
  function add(e: React.MouseEvent<HTMLDivElement>) {
    if (!onAdd || e.target !== e.currentTarget) return
    e.preventDefault()
    const date = axisDateAtX(axis, toLayoutPixels(e.clientX - e.currentTarget.getBoundingClientRect().left))
    onAdd(date, undefined, new DOMRect(e.clientX, e.clientY, 1, 1))
  }
  return (
    <div
      className="relative min-h-full"
      style={{ height }}
      onContextMenu={add}
      onPointerDown={(e) => {
        if (!onAdd || e.target !== e.currentTarget || e.button !== 0 || e.pointerType === 'touch') return
        const target = e.currentTarget
        const left = target.getBoundingClientRect().left
        const date = (clientX: number) =>
          axisDateAtX(axis, Math.max(0, Math.min(axis.width - 0.001, toLayoutPixels(clientX - left))))
        const origin = e.clientX
        target.setPointerCapture(e.pointerId)
        target.onpointerup = (up) => {
          if (Math.abs(up.clientX - origin) < 5) return
          const { start, end } = createDragDateRange(date(origin), date(up.clientX))
          onAdd(start, end)
        }
        target.onlostpointercapture = () => {
          target.onpointerup = null
          target.onlostpointercapture = null
        }
      }}
    >
      {boxes.map(({ item, x, width, anchor, y, left, labelWidth, top, span }) => {
        const { id, color, shape } = item
        const base = item.placement ?? { y, dx: left + labelWidth / 2 - anchor, dy: top - y }
        const current = drag?.id === id ? drag.placement : base
        const marker = current.y + 28
        const tx = Math.max(0, Math.min(axis.width - labelWidth, left + current.dx - base.dx))
        const ty = Math.max(0, top + current.dy - base.dy + current.y - y)
        const period = isPeriodShape(shape)
        function events(label: boolean) {
          return {
            disabled: !onMove,
            onPointerDown(e: React.PointerEvent<HTMLButtonElement>) {
              if (e.button !== 0 || !onMove) return
              e.currentTarget.setPointerCapture(e.pointerId)
              const target = e.currentTarget,
                a = e.clientX,
                b = e.clientY
              const bounds = target.getBoundingClientRect()
              const edge =
                !label && period && width >= 20
                  ? toLayoutPixels(a - bounds.left) < 6
                    ? 'left'
                    : toLayoutPixels(bounds.right - a) < 6
                      ? 'right'
                      : null
                  : null
              moved.current = false
              let next: Draft | undefined
              target.onpointermove = (event) => {
                const dx = toLayoutPixels(event.clientX - a),
                  dy = toLayoutPixels(event.clientY - b)
                if (Math.hypot(dx, dy) < 3 && !moved.current) return
                moved.current = true
                next = {
                  id,
                  placement: label
                    ? { ...base, dx: Math.round(base.dx + dx), dy: Math.max(-y, Math.round(base.dy + dy)) }
                    : { ...base, y: Math.max(0, Math.round(y + dy)) },
                }
                if (!label && !item.taskId && (edge || Math.abs(dx) > Math.abs(dy))) {
                  const origin = edge === 'left' ? x : edge === 'right' ? x + width : anchor
                  const delta = axisDragDelta(axis, origin, origin + dx)
                  const shift = (date: string) => format(addDays(parseISO(date), delta), 'yyyy-MM-dd')
                  const start = edge === 'right' ? item.start : shift(item.start)
                  const end = edge === 'left' ? item.end : shift(item.end)
                  if (start <= end && axis.offset(start) >= 0 && axis.offset(end) < axis.days) {
                    next = { id, placement: base, start, end }
                  } else next = { id, placement: base }
                }
                setDrag(next)
              }
              target.onlostpointercapture = () => {
                target.onpointermove = null
                target.onlostpointercapture = null
                setDrag(null)
                if (next) onMove(next)
              }
            },
            onContextMenu(e: React.MouseEvent<HTMLButtonElement>) {
              if (!onEdit) return
              e.preventDefault()
              e.stopPropagation()
              onEdit(id, e.currentTarget.getBoundingClientRect())
            },
            onClick(e: React.MouseEvent<HTMLButtonElement>) {
              if (e.detail === 0) onEdit?.(id, e.currentTarget.getBoundingClientRect())
            },
            onKeyDown(e: React.KeyboardEvent) {
              if (!e.key.startsWith('Arrow')) return
              e.preventDefault()
              e.stopPropagation()
              const dx = e.key === 'ArrowLeft' ? -4 : e.key === 'ArrowRight' ? 4 : 0
              const dy = e.key === 'ArrowUp' ? -4 : e.key === 'ArrowDown' ? 4 : 0
              onMove?.({
                id,
                placement: label
                  ? { ...base, dx: base.dx + dx, dy: Math.max(-y, base.dy + dy) }
                  : { ...base, y: Math.max(0, y + dy) },
              })
            },
          }
        }
        const title = [item.label, item.start, item.end !== item.start ? item.end : '', item.memo]
          .filter(Boolean)
          .join(' · ')
        return (
          <div key={id} style={{ color }}>
            {shape === 'band' && (
              <div
                className="pointer-events-none absolute inset-y-0 opacity-10"
                style={{ left: x, width, background: color }}
              />
            )}
            {shape === 'line' && (
              <div
                className="pointer-events-none absolute inset-y-0 border-l border-dashed"
                style={{ left: anchor, borderColor: color }}
              />
            )}
            {shape !== 'text' && (
              <button
                {...events(false)}
                title={title}
                aria-label={title}
                className="absolute flex touch-none items-center justify-center text-sm enabled:cursor-ns-resize"
                style={{
                  left: period ? x : anchor - 8,
                  width: period ? width : 16,
                  top: marker - 7,
                  height: 14,
                  cursor: onMove && !item.taskId ? 'move' : undefined,
                  color,
                }}
              >
                {period && width >= 20 && onMove && !item.taskId && (
                  <>
                    <span className="absolute inset-y-0 left-0 w-1.5 cursor-ew-resize" />
                    <span className="absolute inset-y-0 right-0 w-1.5 cursor-ew-resize" />
                  </>
                )}
                {period ? (
                  <span
                    className="w-full"
                    style={
                      shape === 'bracket'
                        ? { height: 7, border: '1px solid', borderBottom: 0 }
                        : timelineBarSurface(color, shape === 'bar' ? item.barPattern : undefined)
                    }
                  />
                ) : shape === 'diamond' ? (
                  '◆'
                ) : (
                  '▼'
                )}
              </button>
            )}
            <TimelineLabel
              {...events(true)}
              title={title}
              anchor={anchor}
              y={current.y}
              left={tx}
              top={ty}
              width={labelWidth}
              span={span}
              item={item}
            />
          </div>
        )
      })}
    </div>
  )
}
