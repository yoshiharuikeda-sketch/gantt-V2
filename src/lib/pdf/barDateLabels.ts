import { collapsedBarDateLabels, placeJoinedDates } from '../utils/collapsedBarDates.ts'

export const PDF_BAR_DATE_SIZE = 5
const SCREEN_TO_PDF = PDF_BAR_DATE_SIZE / 9

export type PdfDateBar = {
  startDate: string; endDate: string; x: number; width: number; y: number
  lane: number; showDates: boolean; singleDate?: boolean
}

export function pdfBarDateLabels(bars: PdfDateBar[], measure: (text: string) => number, bounds: { left: number; right: number }, collapsed = false) {
  const dates = collapsed ? collapsedBarDateLabels(bars) : bars.map(bar => bar.showDates
    ? { start: bar.startDate.slice(5).replace('-', '/'), end: bar.endDate.slice(5).replace('-', '/'), join: undefined } : {})
  const labels = bars.flatMap((bar, index) => {
    const date = dates[index]
    const narrow = bar.width < 64 * SCREEN_TO_PDF
    const result: { text: string; x: number; y: number; width: number; lane: number; joined: boolean }[] = []
    const add = (text: string, anchor: number, align: 'left' | 'right' | 'center') => {
      const width = measure(text)
      result.push({ text, x: anchor - (align === 'right' ? width : 0), y: bar.y, width, lane: bar.lane, joined: align === 'center' })
    }
    if (bar.singleDate) {
      if (bar.showDates) add(bar.startDate.slice(5).replace('-', '/'), bar.x + bar.width / 2, 'center')
      return result
    }
    if (date.start) add(date.start, bar.x, narrow ? 'right' : 'left')
    if (date.end) add(date.end, bar.x + bar.width, narrow ? 'left' : 'right')
    if (date.join) add(date.join, bar.x + bar.width, 'center')
    return result
  })
  const positions = placeJoinedDates(labels.map(label => ({ ...label, x: label.x - bounds.left })), 4 * SCREEN_TO_PDF)
  return labels.map((label, index) => ({ text: label.text, y: label.y,
    x: Math.max(bounds.left, Math.min(bounds.right - label.width, positions[index] + bounds.left)) }))
}
