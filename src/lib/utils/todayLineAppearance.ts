export const TODAY_LINE_STYLES = { solid: '実線', dotted: '点線', dashdot: '鎖線' } as const
export type TodayLineStyle = keyof typeof TODAY_LINE_STYLES
export type TodayLineAppearance = { color: string; style: TodayLineStyle; mode?: 'today' | 'progress' }
export const DEFAULT_TODAY_LINE: TodayLineAppearance = { color: '#60a5fa', style: 'solid' }

export function validTodayLineStyle(value: unknown): value is TodayLineStyle {
  return typeof value === 'string' && Object.hasOwn(TODAY_LINE_STYLES, value)
}
export function readTodayLineAppearance(value: unknown): TodayLineAppearance {
  if (!value || typeof value !== 'object') return { ...DEFAULT_TODAY_LINE }
  const v = value as Record<string, unknown>
  return {
    ...(v.mode === 'progress' ? { mode: 'progress' as const } : {}),
    color: typeof v.color === 'string' && /^#[0-9a-f]{6}$/i.test(v.color) ? v.color : DEFAULT_TODAY_LINE.color,
    style: validTodayLineStyle(v.style) ? v.style : DEFAULT_TODAY_LINE.style,
  }
}
export function todayLineDashArray(style: TodayLineStyle) {
  return style === 'dotted' ? '1 5' : style === 'dashdot' ? '10 4 1 4' : undefined
}
