import { validIsoDate } from './elapsedTime.ts'
import type { TimelineBarPattern } from './barAppearance.ts'
import type { TimelineAxis } from './timelineAxis.ts'

export const shapes = ['diamond', 'event', 'bar', 'bracket', 'band', 'line', 'text'] as const
export type OverviewItem = {
  id: string
  taskId?: string
  start?: string
  end?: string
  label: string
  shape: (typeof shapes)[number]
  color: string
  labelColor?: string
  barPattern?: TimelineBarPattern
  size: number
  memo: string
  placement?: { y: number; dx: number; dy: number }
}
export type Overview = { id: string; name?: string; items: OverviewItem[] }
export type Source = { is_side_task?: boolean; id: string; name: string; start_date: string | null; end_date: string | null }
export type Resolved = OverviewItem & { start: string; end: string }

function record(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}
function identifier(v: unknown): v is string {
  return typeof v === 'string' && /^[\w-]{1,100}$/.test(v)
}
function bounded(v: unknown, min: number, max: number, fallback = 0) {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : fallback
}

export function readOverviews(value: unknown): Overview[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((v) => {
    if (!record(v) || !identifier(v.id) || !Array.isArray(v.items)) return []
    const items: OverviewItem[] = []
    const seen = new Set<string>()
    for (const raw of v.items) {
      if (!record(raw) || !identifier(raw.id) || seen.has(raw.id)) continue
      const shape = shapes.find((s) => s === raw.shape)
      if (!shape || typeof raw.label !== 'string') continue
      const item: OverviewItem = {
        id: raw.id,
        shape,
        label: raw.label.trim().slice(0, 100),
        color: typeof raw.color === 'string' && /^#[0-9a-f]{6}$/i.test(raw.color) ? raw.color : '#2563eb',
        ...(typeof raw.labelColor === 'string' && /^#[0-9a-f]{6}$/i.test(raw.labelColor)
          ? { labelColor: raw.labelColor }
          : {}),
        size: bounded(raw.size, 10, 20, 12),
        memo: typeof raw.memo === 'string' ? raw.memo.slice(0, 500) : '',
      }
      if (raw.barPattern === 'light' || raw.barPattern === 'outline' || raw.barPattern === 'striped' || raw.barPattern === 'vertical') {
        item.barPattern = raw.barPattern
      }
      if (identifier(raw.taskId)) item.taskId = raw.taskId
      else if (item.label && validIsoDate(raw.start) && validIsoDate(raw.end) && raw.start <= raw.end) {
        item.start = raw.start
        item.end = raw.end
      } else continue
      const p = raw.placement
      if (record(p))
        item.placement = {
          y: bounded(p.y, 0, 10000),
          dx: bounded(p.dx, -10000, 10000),
          dy: bounded(p.dy, -10000, 10000),
        }
      seen.add(item.id)
      items.push(item)
    }
    const name = typeof v.name === 'string' ? v.name.trim().slice(0, 100) : ''
    return [{ id: v.id, ...(name ? { name } : {}), items }]
  })
}

export function isPeriodShape(shape: OverviewItem['shape']) {
  return shape === 'bar' || shape === 'bracket' || shape === 'band'
}

export function linkedShape(shape: OverviewItem['shape'], task?: Source): OverviewItem['shape'] {
  return task?.start_date && task.end_date && task.start_date < task.end_date && !isPeriodShape(shape) ? 'bar' : shape
}

export function resolveOverview(items: OverviewItem[], tasks: Source[]): Resolved[] {
  const byId = new Map(tasks.map((t) => [t.id, t]))
  return items.flatMap((item) => {
    const task = item.taskId ? byId.get(item.taskId) : undefined
    if (task?.is_side_task) return []
    const start = item.taskId ? task?.start_date : item.start
    const end = item.taskId ? task?.end_date : item.end
    if (!validIsoDate(start) || !validIsoDate(end) || start > end) return []
    return [{ ...item, shape: linkedShape(item.shape, task), label: item.label || task?.name || '', start, end }]
  })
}

export function overviewLeader(
  anchor: number,
  y: number,
  left: number,
  top: number,
  width: number,
  span: number,
  size: number,
  textWidth = width - 4,
) {
  const marker = y + 28
  const nearest = Math.max(left, Math.min(left + width, anchor))
  const gap = Math.abs(nearest - anchor) - span / 2
  if (gap <= 16 && Math.abs(marker - (top + 11)) <= 23) return null
  const centerX = left + width / 2
  const centerY = top + 11
  const dx = anchor - centerX
  const dy = marker - centerY
  // Intersect the line toward the text center with the glyph bounds, excluding button padding.
  const scale = Math.min((Math.min(width, textWidth) / 2 + 1) / Math.abs(dx), (size / 2 + 1) / Math.abs(dy))
  return { x: centerX + dx * scale, y: centerY + dy * scale }
}

export function layoutOverview(items: Resolved[], axis: TimelineAxis) {
  const occupied: { left: number; right: number; top: number; bottom: number }[] = []
  let height = 0
  const boxes = [...items]
    .sort((a, b) => Number(!!b.placement) - Number(!!a.placement))
    .flatMap((item) => {
      const range = axis.bar(item.start, item.end)
      if (!range || range.x >= axis.width || range.x + range.width <= 0) return []
      const period = isPeriodShape(item.shape)
      const x = Math.max(0, range.x)
      const width = Math.min(axis.width, range.x + range.width) - x
      const anchor = period ? x + width / 2 : range.x + (axis.xAtDay(axis.offset(item.start) + 1) - range.x) / 2
      if (anchor < 0 || anchor > axis.width) return []
      const labelWidth = Math.min(axis.width, Array.from(item.label).length * item.size + 4)
      const center = anchor - labelWidth / 2
      const span = period ? width : 12
      const start = anchor - span / 2,
        end = anchor + span / 2
      const clamp = (left: number) => Math.max(0, Math.min(axis.width - labelWidth, left))
      let y = item.placement?.y ?? 6
      let left = clamp(center + (item.placement?.dx ?? 0))
      let top = Math.max(0, y + (item.placement?.dy ?? 0))
      if (!item.placement) {
        for (const o of occupied) {
          if (o.top >= y + 36) break
          if (start < o.right + 4 && end + 4 > o.left && y + 22 < o.bottom) y = Math.max(y + 36, o.bottom)
        }
        const candidates = [
          { left: center, top: y },
          { left: end + 4, top: y + 17 },
          { left: start - 4 - labelWidth, top: y + 17 },
        ]
        const free = (l: number, t: number) =>
          !occupied.some((o) => l < o.right + 4 && l + labelWidth + 4 > o.left && t < o.bottom && t + 22 > o.top)
        const fit = candidates.find((c) => c.left >= 0 && c.left + labelWidth <= axis.width && free(c.left, c.top))
        if (fit) {
          left = fit.left
          top = fit.top
        } else {
          top = y + 44
          for (const o of occupied) {
            if (o.top >= top + 22) break
            if (left < o.right + 4 && left + labelWidth + 4 > o.left && top < o.bottom) top = o.bottom + 2
          }
        }
      }
      const bottom = Math.max(top + 24, y + 36)
      const blocks = [
        { left, right: left + labelWidth, top, bottom: top + 22 },
        { left: start, right: end, top: y + 22, bottom: y + 36 },
      ]
      for (const block of blocks) {
        const index = occupied.findIndex((o) => o.top > block.top)
        occupied.splice(index < 0 ? occupied.length : index, 0, block)
      }
      height = Math.max(height, bottom + 6)
      return [{ item, x, width, anchor, left, labelWidth, top, y, span }]
    })
  return { boxes, height }
}
