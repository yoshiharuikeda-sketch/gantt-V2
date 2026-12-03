import { readCollapsedPhaseIds } from './collapsedPreferences.ts'
import { readTodayLineAppearance, type TodayLineAppearance } from './todayLineAppearance.ts'
import { readGanttSeparators, type GanttSeparator } from './ganttSeparators.ts'
import { readFoldedRanges, type FoldedDateRange } from './timelineAxis.ts'

export const BAR_STYLES = {
  standard: '標準', rounded: '角丸', striped: 'ストライプ', line: '線',
} as const
export const LABEL_ALIGNMENTS = { left: '左', center: '中央', right: '右' } as const
export type LabelAlignment = keyof typeof LABEL_ALIGNMENTS
export type BarStyle = keyof typeof BAR_STYLES
export type BarAppearance = { color: string | null; style: BarStyle; hidden?: boolean; labelColor?: string | null; labelAlign?: LabelAlignment }
export type BarPreferences = { defaults: BarAppearance; groupDefaults?: Partial<BarAppearance>; tasks: Record<string, Partial<BarAppearance>>; todayLine?: TodayLineAppearance; separators?: GanttSeparator[]; foldedRanges?: FoldedDateRange[]; collapsedPhaseIds?: string[] }
export const DEFAULT_BAR_PREFERENCES: BarPreferences = { defaults: { color: null, style: 'standard' }, groupDefaults: { color: null, style: 'standard' }, tasks: {} }
export const DEFAULT_BAR_COLORS = { task: '#6366f1', phase: '#4338ca', milestone: '#f59e0b' } as const

export function validBarColor(value: unknown): value is string | null {
  return value === null || (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value))
}
export function validBarStyle(value: unknown): value is BarStyle {
  return typeof value === 'string' && Object.hasOwn(BAR_STYLES, value)
}
function readAppearance(value: unknown): Partial<BarAppearance> {
  if (!value || typeof value !== 'object') return {}
  const result: Partial<BarAppearance> = {}
  if ('color' in value && validBarColor(value.color)) result.color = value.color
  if ('style' in value) {
    if (validBarStyle(value.style)) result.style = value.style
    else if (value.style === 'square' || value.style === 'outline') result.style = 'standard'
  }
  if ('labelColor' in value && validBarColor(value.labelColor)) result.labelColor = value.labelColor
  if ('labelAlign' in value && validLabelAlignment(value.labelAlign)) result.labelAlign = value.labelAlign
  if ('hidden' in value && typeof value.hidden === 'boolean') result.hidden = value.hidden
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
  return { defaults, groupDefaults: { color: defaults.color, style: 'standard',
    ...('groupDefaults' in value ? readAppearance(value.groupDefaults) : {}) }, tasks,
    ...('todayLine' in value ? { todayLine: readTodayLineAppearance(value.todayLine) } : {}),
    ...('separators' in value ? { separators: readGanttSeparators(value.separators) } : {}),
    ...('collapsedPhaseIds' in value ? { collapsedPhaseIds: readCollapsedPhaseIds(value.collapsedPhaseIds) } : {}),
    ...('foldedRanges' in value ? { foldedRanges: readFoldedRanges(value.foldedRanges) } : {}) }
}
export function resolveBarAppearance(preferences: BarPreferences, task: { id: string; status: string }, kind: 'task' | 'phase' | 'milestone' = 'task') {
  const appearance = { ...(kind === 'phase' ? { color: null, style: 'standard' as const, ...preferences.groupDefaults } : preferences.defaults), ...(Object.hasOwn(preferences.tasks, task.id) ? preferences.tasks[task.id] : {}) }
  return { ...appearance, color: appearance.color ?? DEFAULT_BAR_COLORS[kind] }
}
export function barLineColor(color: string) {
  return color
}
export function barSurface(color: string, style: BarStyle) {
  if (style === 'line') return {
    borderRadius: 0,
    backgroundColor: 'transparent',
    backgroundImage: `linear-gradient(to bottom, transparent calc(50% - 1px), ${barLineColor(color)} calc(50% - 1px), ${barLineColor(color)} calc(50% + 1px), transparent calc(50% + 1px))`,
    border: 'none',
  }
  return {
    borderRadius: style === 'rounded' ? 999 : 4,
    backgroundColor: color + '33',
    backgroundImage: style === 'striped' ? `repeating-linear-gradient(135deg, ${color}33 0px, ${color}33 5px, ${color}66 5px, ${color}66 10px)` : undefined,
    border: `1.5px solid ${color}`,
  }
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
