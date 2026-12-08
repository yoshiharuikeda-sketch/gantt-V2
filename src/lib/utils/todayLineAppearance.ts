export const TODAY_LINE_STYLES = {
  solid: '実線',
  dashed: '破線',
  dotted: '点線',
  dashdot: '鎖線',
} as const
export type TodayLineStyle = keyof typeof TODAY_LINE_STYLES
export type TodayLineAppearance = {
  color: string
  style: TodayLineStyle
  mode?: 'today' | 'progress'
  showDate?: boolean
}
export type PdfTodayLineSettings = {
  color: string
  style: TodayLineStyle
  showDate: boolean
}
export const DEFAULT_TODAY_LINE: TodayLineAppearance = { color: '#60a5fa', style: 'solid' }
export const DEFAULT_PDF_TODAY_LINE: PdfTodayLineSettings = {
  color: '#dc2626',
  style: 'solid',
  showDate: true,
}

export function validTodayLineColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
}

export function validTodayLineStyle(value: unknown): value is TodayLineStyle {
  return typeof value === 'string' && Object.hasOwn(TODAY_LINE_STYLES, value)
}

export function readTodayLineAppearance(value: unknown): TodayLineAppearance {
  if (!value || typeof value !== 'object') return { ...DEFAULT_TODAY_LINE }
  const v = value as Record<string, unknown>
  return {
    ...(v.mode === 'progress' ? { mode: 'progress' as const } : {}),
    color: validTodayLineColor(v.color) ? v.color : DEFAULT_TODAY_LINE.color,
    style: validTodayLineStyle(v.style) ? v.style : DEFAULT_TODAY_LINE.style,
    ...(typeof v.showDate === 'boolean' ? { showDate: v.showDate } : {}),
  }
}

export function resolvePdfTodayLine(
  pdfTodayLine?: Partial<PdfTodayLineSettings>,
  appearanceTodayLine?: TodayLineAppearance,
): PdfTodayLineSettings {
  return {
    color: validTodayLineColor(pdfTodayLine?.color)
      ? pdfTodayLine.color
      : validTodayLineColor(appearanceTodayLine?.color)
        ? appearanceTodayLine.color
        : DEFAULT_PDF_TODAY_LINE.color,
    style: validTodayLineStyle(pdfTodayLine?.style)
      ? pdfTodayLine.style
      : validTodayLineStyle(appearanceTodayLine?.style)
        ? appearanceTodayLine.style
        : DEFAULT_PDF_TODAY_LINE.style,
    showDate: typeof pdfTodayLine?.showDate === 'boolean'
      ? pdfTodayLine.showDate
      : typeof appearanceTodayLine?.showDate === 'boolean'
        ? appearanceTodayLine.showDate
        : DEFAULT_PDF_TODAY_LINE.showDate,
  }
}

export function todayLineDashArray(style: TodayLineStyle) {
  return style === 'dashed'
    ? '6 4'
    : style === 'dotted'
      ? '1 5'
      : style === 'dashdot'
        ? '10 4 1 4'
        : undefined
}

export function todayLinePdfDash(style: TodayLineStyle): { dashArray?: number[]; roundCap?: boolean } {
  if (style === 'dashed') return { dashArray: [5, 3] }
  if (style === 'dotted') return { dashArray: [0.6, 3], roundCap: true }
  if (style === 'dashdot') return { dashArray: [8, 3, 1.5, 3] }
  return {}
}

export function formatTodayLineDate(isoDate: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(isoDate) ? isoDate.slice(5).replace('-', '/') : isoDate
}

export function isDarkHexColor(color: string): boolean {
  if (!validTodayLineColor(color)) return false
  const value = parseInt(color.slice(1), 16)
  return ((value >> 16) * 299 + ((value >> 8) & 255) * 587 + (value & 255) * 114) < 150000
}
