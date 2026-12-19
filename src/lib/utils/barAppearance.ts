import { readOverviews, type Overview } from './overviewTimeline.ts'
import { readCellTextStyles, type CellTextStyles } from './cellTextStyle.ts'
import { validMilestoneShape, validMilestoneSize, type MilestoneAppearance } from './milestoneAppearance.ts'
import { readCollapsedPhaseIds } from './collapsedPreferences.ts'
import { readCalendarStyleSettings, type CalendarStyleSettings } from './calendarStyle.ts'
import { readElapsedTimeSettings, type ElapsedTimeSettings } from './elapsedTime.ts'
import { readTodayLineAppearance, type TodayLineAppearance } from './todayLineAppearance.ts'
import { readGanttSeparators, type GanttSeparator } from './ganttSeparators.ts'
import { readFoldedRanges, type FoldedDateRange } from './timelineAxis.ts'
import { readCustomColumns, type CustomColumnDefinition } from './customColumns.ts'

export const BAR_STYLES = {
  standard: 'バー', rounded: '角丸', striped: 'ストライプ', line: '線',
} as const
export const BAR_PATTERNS = { light: '薄塗り', outline: '枠線のみ', striped: '斜線入り' } as const
export type BarPattern = keyof typeof BAR_PATTERNS
export function resolvedBarPattern(appearance: { style?: BarStyle; barPattern?: BarPattern }): BarPattern {
  return appearance.barPattern ?? (appearance.style === 'striped' ? 'striped' : 'light')
}
export const LINE_PATTERNS = {
  solid: '実線', wavy: '波線', dotted: '点線', dashed: '破線',
} as const
export const LINE_END_CAPS = {
  none: 'なし', arrow: '矢印', dot: '黒丸', bar: '縦線',
} as const
export const LABEL_ALIGNMENTS = { left: '左', center: '中央', right: '右' } as const
export type LabelAlignment = keyof typeof LABEL_ALIGNMENTS
export type BarStyle = keyof typeof BAR_STYLES
export type LinePattern = keyof typeof LINE_PATTERNS
export type LineEndCap = keyof typeof LINE_END_CAPS
export type BarAppearance = MilestoneAppearance & { color: string | null; style: BarStyle; barPattern?: BarPattern; linePattern?: LinePattern; lineEndCap?: LineEndCap; showDates?: boolean; hidden?: boolean; labelColor?: string | null; labelAlign?: LabelAlignment }
export type BarPreferences = { timelines?: Overview[]; scheduleAnchorTaskId?: string | null; cellTextStyles?: CellTextStyles; customColumns?: CustomColumnDefinition[]; defaults: BarAppearance; groupDefaults?: Partial<BarAppearance>; milestoneDefaults?: Partial<BarAppearance>; tasks: Record<string, Partial<BarAppearance>>; todayLine?: TodayLineAppearance; separators?: GanttSeparator[]; foldedRanges?: FoldedDateRange[]; collapsedPhaseIds?: string[]; elapsedTime?: ElapsedTimeSettings; calendarStyle?: CalendarStyleSettings }
export const DEFAULT_BAR_PREFERENCES: BarPreferences = { defaults: { color: null, style: 'standard' }, groupDefaults: { color: null, style: 'standard' }, tasks: {} }
export const DEFAULT_BAR_COLORS = { task: '#6366f1', phase: '#4338ca', milestone: '#f59e0b' } as const

export function validBarColor(value: unknown): value is string | null {
  return value === null || (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value))
}
export function validBarStyle(value: unknown): value is BarStyle {
  return typeof value === 'string' && Object.hasOwn(BAR_STYLES, value)
}
export function validLinePattern(value: unknown): value is LinePattern {
  return typeof value === 'string' && Object.hasOwn(LINE_PATTERNS, value)
}
export function validLineEndCap(value: unknown): value is LineEndCap {
  return typeof value === 'string' && Object.hasOwn(LINE_END_CAPS, value)
}
function readAppearance(value: unknown): Partial<BarAppearance> {
  if (!value || typeof value !== 'object') return {}
  const result: Partial<BarAppearance> = {}
  if ('color' in value && validBarColor(value.color)) result.color = value.color
  if ('style' in value) {
    if (validBarStyle(value.style)) result.style = value.style
    else if (value.style === 'square' || value.style === 'outline') result.style = 'standard'
  }
  if ('barPattern' in value && typeof value.barPattern === 'string' && Object.hasOwn(BAR_PATTERNS, value.barPattern)) result.barPattern = value.barPattern as BarPattern
  if ('linePattern' in value) {
    if (validLinePattern(value.linePattern)) result.linePattern = value.linePattern
    else if (value.linePattern === 'double') result.linePattern = 'solid'
  }
  if ('lineEndCap' in value && validLineEndCap(value.lineEndCap)) result.lineEndCap = value.lineEndCap
  if ('labelColor' in value && validBarColor(value.labelColor)) result.labelColor = value.labelColor
  if ('labelAlign' in value && validLabelAlignment(value.labelAlign)) result.labelAlign = value.labelAlign
  if ('showDates' in value && typeof value.showDates === 'boolean') result.showDates = value.showDates
  if ('hidden' in value && typeof value.hidden === 'boolean') result.hidden = value.hidden
  if ('milestoneShape' in value && validMilestoneShape(value.milestoneShape)) result.milestoneShape = value.milestoneShape
  if ('milestoneSize' in value && validMilestoneSize(value.milestoneSize)) result.milestoneSize = value.milestoneSize
  return result
}
export function readBarPreferences(value: unknown): BarPreferences {
  if (!value || typeof value !== 'object') return DEFAULT_BAR_PREFERENCES
  const tasks: BarPreferences['tasks'] = {}
  if ('tasks' in value && value.tasks && typeof value.tasks === 'object') {
    for (const [id, appearance] of Object.entries(value.tasks)) {
      Object.defineProperty(tasks, id, { value: readAppearance(appearance), enumerable: true, writable: true, configurable: true })
    }
  }
  const defaults = { ...DEFAULT_BAR_PREFERENCES.defaults, ...readAppearance('defaults' in value ? value.defaults : null) }
  return { ...('scheduleAnchorTaskId' in value && (value.scheduleAnchorTaskId === null || (typeof value.scheduleAnchorTaskId === 'string' && value.scheduleAnchorTaskId.length > 0 && value.scheduleAnchorTaskId.length <= 100)) ? { scheduleAnchorTaskId: value.scheduleAnchorTaskId } : {}), ...('cellTextStyles' in value ? { cellTextStyles: readCellTextStyles(value.cellTextStyles) } : {}), ...('customColumns' in value ? { customColumns: readCustomColumns(value.customColumns) } : {}), defaults, groupDefaults: { color: defaults.color, style: 'standard',
    ...('groupDefaults' in value ? readAppearance(value.groupDefaults) : {}) }, tasks,
    ...('milestoneDefaults' in value ? { milestoneDefaults: readAppearance(value.milestoneDefaults) } : {}),
    ...('todayLine' in value ? { todayLine: readTodayLineAppearance(value.todayLine) } : {}),
    ...('timelines' in value ? { timelines: readOverviews(value.timelines) } : {}),
    ...('separators' in value ? { separators: readGanttSeparators(value.separators) } : {}),
    ...('collapsedPhaseIds' in value ? { collapsedPhaseIds: readCollapsedPhaseIds(value.collapsedPhaseIds) } : {}),
    ...('elapsedTime' in value ? { elapsedTime: readElapsedTimeSettings(value.elapsedTime) } : {}),
    ...('calendarStyle' in value ? { calendarStyle: readCalendarStyleSettings(value.calendarStyle) } : {}),
    ...('foldedRanges' in value ? { foldedRanges: readFoldedRanges(value.foldedRanges) } : {}) }
}
export function resolveBarAppearance(preferences: BarPreferences, task: { id: string; status: string }, kind: 'task' | 'phase' | 'milestone' = 'task') {
  const appearance = { ...(kind === 'phase' ? { color: null, style: 'standard' as const, ...preferences.groupDefaults } : kind === 'milestone' ? { ...preferences.defaults, ...preferences.milestoneDefaults } : preferences.defaults), ...(Object.hasOwn(preferences.tasks, task.id) ? preferences.tasks[task.id] : {}) }
  return { ...appearance, color: appearance.color ?? DEFAULT_BAR_COLORS[kind] }
}
export function barLineColor(color: string) {
  return color
}
export function barSurface(color: string, style: BarStyle, barPattern?: BarPattern) {
  if (style === 'line') return {
    borderRadius: 0,
    backgroundColor: 'transparent',
    // Position the 2px line near the bottom of the centered bar box so text + line sit centered in the row.
    backgroundImage: `linear-gradient(to bottom, transparent calc(100% - 3px), ${barLineColor(color)} calc(100% - 3px), ${barLineColor(color)} calc(100% - 1px), transparent calc(100% - 1px))`,
    border: 'none',
  }
  const pattern = resolvedBarPattern({ style, barPattern })
  return {
    borderRadius: style === 'rounded' ? 999 : 4,
    backgroundColor: pattern === 'outline' ? 'transparent' : color + '33',
    backgroundImage: pattern === 'striped' ? `repeating-linear-gradient(135deg, ${color}33 0px, ${color}33 5px, ${color}66 5px, ${color}66 10px)` : undefined,
    border: `1.5px solid ${color}`,
  }
}

export type TimelineBarPattern = BarPattern | 'vertical'
export function timelineBarSurface(color: string, pattern?: TimelineBarPattern) {
  if (pattern === 'vertical') return {
    ...barSurface(color, 'standard', 'light'), height: 10, borderRadius: 3,
    backgroundColor: `${color}08`,
    backgroundImage: `repeating-linear-gradient(90deg, transparent 0px, transparent 4px, ${color}99 4px, ${color}99 8px)`,
  }
  if (!pattern) return { height: 7, backgroundColor: color, borderRadius: 3 }
  return { ...barSurface(color, 'standard', pattern), height: 10, borderRadius: 3 }
}

export function groupBarSurface(color: string, style: BarStyle, barPattern?: BarPattern) {
  return style === 'standard' ? {
    backgroundColor: color,
    clipPath: 'polygon(0 0,100% 0,100% 100%,calc(100% - 6px) 50%,6px 50%,0 100%)',
  } : barSurface(color, style, barPattern)
}

export function setGroupVisibility(preferences: BarPreferences, groupIds: readonly string[], hidden: boolean): BarPreferences {
  const tasks = { ...preferences.tasks }
  for (const id of groupIds) {
    if (!Object.hasOwn(tasks, id)) continue
    const next = { ...tasks[id] }
    delete next.hidden
    if (Object.keys(next).length) tasks[id] = next
    else delete tasks[id]
  }
  return { ...preferences, groupDefaults: { ...preferences.groupDefaults, hidden }, tasks }
}

export function validLabelAlignment(value: unknown): value is LabelAlignment {
  return typeof value === 'string' && Object.hasOwn(LABEL_ALIGNMENTS, value)
}
export function barLabelLayout(anchorWidth: number, alignment: LabelAlignment = 'center', minimumWidth = 0, originX = Infinity, viewport?: { left: number; right: number; gaps?: { left: number; right: number }[] }) {
  if (viewport && Number.isFinite(originX)) {
    let start = Math.max(originX, viewport.left), end = Math.min(originX + anchorWidth, viewport.right)
    let chunks = [{ left: start, right: end }]
    for (const gap of viewport.gaps ?? []) chunks = chunks.flatMap(chunk => gap.right <= chunk.left || gap.left >= chunk.right ? [chunk]
      : [{ left: chunk.left, right: Math.min(chunk.right, gap.left) }, { left: Math.max(chunk.left, gap.right), right: chunk.right }].filter(part => part.right > part.left))
    if (!chunks.length) return { width: 0, left: 0, textAlign: alignment }
    const chunk = alignment === 'right' ? chunks.at(-1)! : alignment === 'left' ? chunks[0] : [...chunks].sort((a, b) => (b.right - b.left) - (a.right - a.left))[0]
    start = chunk.left; end = chunk.right
    if (end <= start) return { width: 0, left: 0, textAlign: alignment }
    const width = Math.min(Math.max(end - start, minimumWidth), viewport.right - viewport.left)
    const offset = alignment === 'center' ? (start + end - width) / 2 : alignment === 'right' ? end - width : start
    const left = Math.max(viewport.left, Math.min(offset, viewport.right - width))
    return { width, left: left - originX, textAlign: alignment }
  }
  const width = Math.max(anchorWidth, minimumWidth)
  const offset = alignment === 'center' ? (anchorWidth - width) / 2 : alignment === 'right' ? anchorWidth - width : 0
  return { width, left: Math.max(-originX, offset), textAlign: alignment }
}
export function barLabelColor(appearance: Partial<Pick<BarAppearance, 'labelColor' | 'style'>>) {
  return appearance.labelColor ?? 'var(--workspace-ink, var(--foreground))'
}

export function milestoneLabelLayout(centerX: number, halfDiagonal: number, alignment: LabelAlignment = 'center', maximumWidth = 160) {
  const gap = 4
  if (alignment === 'left') {
    const right = Math.max(0, centerX - halfDiagonal - gap)
    const width = Math.min(Math.max(0, maximumWidth), right)
    return { left: right - width, width, textAlign: 'right' as const }
  }
  const width = Math.max(0, maximumWidth)
  return { left: alignment === 'right' ? centerX + halfDiagonal + gap : Math.max(0, centerX - width / 2), width,
    textAlign: alignment === 'right' ? 'left' as const : 'center' as const }
}

export type LineCapPlacement = 'inset' | 'seam' | 'none'

export function lineBarSpan(
  width: number,
  endCap: LineEndCap,
  compact = false,
  leftCap: LineCapPlacement = 'inset',
  rightCap: LineCapPlacement = 'inset',
) {
  const safeWidth = Math.max(0, width)
  if (endCap === 'none') return { x1: 0, x2: safeWidth, capSize: 0 }
  if (endCap === 'arrow') {
    const maxCap = compact ? 5 : 7
    const capSize = Math.min(maxCap, safeWidth / 2.2)
    const inset = capSize * 0.8
    const x1 = leftCap === 'inset' ? inset : 0
    const x2 = rightCap === 'inset' ? Math.max(x1, safeWidth - inset) : safeWidth
    return { x1, x2, capSize }
  }
  if (endCap === 'dot') {
    const maxR = compact ? 2.4 : 3.5
    const capSize = Math.min(maxR, safeWidth / 3.2)
    const x1 = leftCap === 'inset' ? capSize : 0
    const x2 = rightCap === 'inset' ? Math.max(x1, safeWidth - capSize) : safeWidth
    return { x1, x2, capSize }
  }
  const strokeHalf = compact ? 0.75 : 1
  const capSize = compact ? 5 : 8
  const inset = Math.min(strokeHalf, safeWidth / 2)
  const x1 = leftCap === 'inset' ? inset : 0
  const x2 = rightCap === 'inset' ? Math.max(x1, safeWidth - inset) : safeWidth
  return { x1, x2, capSize }
}

export function wavyLinePath(x1: number, x2: number, cy: number, amplitude = 2.2, halfWave = 5) {
  if (x2 <= x1 + 0.01) return ''
  const fmt = (n: number) => Number(n.toFixed(2))
  let path = `M ${fmt(x1)} ${fmt(cy)}`
  let x = x1
  let sign = -1
  while (x < x2 - 0.01) {
    const step = Math.min(halfWave, x2 - x)
    const nx = x + step
    const ctrlY = cy + sign * amplitude * 0.7 * 2 * (step / halfWave)
    path += ` Q ${fmt((x + nx) / 2)} ${fmt(ctrlY)} ${fmt(nx)} ${fmt(cy)}`
    x = nx
    sign = -sign
  }
  return path
}

/**
 * Vertically centers a group (phase) bar together with its label (and optional dates) within a Gantt row.
 * Line-style graphics extend slightly below their container via `bottom: -3`, so `line` reserves 8px tail height.
 */
export function groupBarVerticalLayout(rowHeight: number, style: BarStyle, showDates: boolean): {
  barTop: number
  barHeight: number
  labelAbove: boolean
  labelTop: number | undefined
  datesTop: number
} {
  const datesHeight = 10
  if (style === 'standard' || style === 'line') {
    const labelHeight = 14
    const isLine = style === 'line'
    const barHeight = isLine
      ? 6
      : showDates
        ? Math.max(6, Math.min(Math.round(rowHeight * 0.3), rowHeight - labelHeight - datesHeight))
        : Math.round(rowHeight * 0.3)
    const tailHeight = isLine ? 8 : barHeight
    const totalHeight = labelHeight + tailHeight + (showDates ? datesHeight : 0)
    const blockTop = Math.max(0, (rowHeight - totalHeight) / 2)
    return {
      barTop: blockTop + labelHeight,
      barHeight,
      labelAbove: true,
      labelTop: -labelHeight,
      datesTop: tailHeight,
    }
  }
  if (showDates) {
    const datesGap = 1
    const barHeight = rowHeight * 0.5
    const barTop = Math.max(0, (rowHeight - (barHeight + datesGap + datesHeight)) / 2)
    return {
      barTop,
      barHeight,
      labelAbove: false,
      labelTop: undefined,
      datesTop: barHeight + datesGap,
    }
  }
  const barHeight = rowHeight * 0.6
  return {
    barTop: (rowHeight - barHeight) / 2,
    barHeight,
    labelAbove: false,
    labelTop: undefined,
    datesTop: barHeight + 1,
  }
}
