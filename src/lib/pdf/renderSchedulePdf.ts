import { aggregateTaskDates } from '../utils/taskDates.ts'
import { parseISO } from 'date-fns'
import { createTimelineAxis } from '../utils/timelineAxis.ts'
import { layoutOverview, overviewLeader, resolveOverview } from '../utils/overviewTimeline.ts'
import { formatTaskPanelDate } from '../utils/ganttTextSettings.ts'
import { cellTextStyle, validCellColumn } from '../utils/cellTextStyle.ts'
import { pdfBarDateLabels, PDF_BAR_DATE_SIZE, type PdfDateBar } from './barDateLabels.ts'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { PDFDocument, LineCapStyle, rgb, type Color, type PDFPage, type PDFFont } from 'pdf-lib'
import fontkit from '@pdf-lib/fontkit'
import { pdfHeaderTexts, pdfTodayLineOffset, selectedPdfRows, clippedTaskRange, dateDay, type PdfExportSettings, type PdfTask } from './exportSettings.ts'
import { formatDelayDays } from '../utils/delayDays.ts'
import { buildProgressLineVertices, ganttRowProgressTarget } from '../utils/progressLine.ts'
import { collapsedLineCapPlacement, intervalLanes } from '../utils/collapsedTasks.ts'
import { interleaveGanttSeparators } from '../utils/ganttSeparators.ts'
import { resolvedBarPattern, type TimelineBarPattern, lineBarSpan, resolveBarAppearance, wavyLinePath, type BarPreferences, type LineCapPlacement, type LineEndCap, type LinePattern } from '../utils/barAppearance.ts'
import { elapsedPdfSpans, isElapsedTimeActive } from '../utils/elapsedTime.ts'
import { readTodayLineAppearance, resolvePdfTodayLine, todayLinePdfDash } from '../utils/todayLineAppearance.ts'
import { DEFAULT_CALENDAR_STYLE, calendarShadingEnabled, dayShadeKind, shadeColorForKind, weekdayShortLabel, type CalendarShadePattern } from '../utils/calendarStyle.ts'
import type { Locale } from '../i18n/locale.ts'
import { pdfColumnLabel, statusLabel } from '../i18n/messages.ts'
import { pdfCalendarTicks, pdfMonthTicks, pdfYearSpans } from './calendarTicks.ts'
import { milestoneExtent, type MilestoneAppearance } from '../utils/milestoneAppearance.ts'

type ProjectHeader = { name: string; client_name: string | null; project_number: string | null }
let fontBytes: Promise<Buffer> | undefined
const colors = { ink: rgb(.13, .17, .24), muted: rgb(.34, .39, .46), grid: rgb(.85, .88, .92), surface: rgb(.96, .97, .99), group: rgb(.93, .94, .98), white: rgb(1, 1, 1) }
function drawPatternBar(page: PDFPage, x: number, y: number, width: number, height: number, color: Color, pattern: TimelineBarPattern, progress: number) {
  if (width <= 0 || height <= 0) return
  if (pattern !== 'outline') page.drawRectangle({ x, y, width, height, color, opacity: pattern === 'vertical' ? .03 : .2 })
  if (pattern === 'vertical') {
    for (let offset = 2; offset < width; offset += 4) {
      page.drawRectangle({ x: x + offset, y, width: Math.min(2, width - offset), height, color, opacity: .6 })
    }
  }
  if (pattern === 'striped') {
    for (let offset = -height; offset < width; offset += 6) {
      const from = Math.max(0, -offset), to = Math.min(height, width - offset)
      if (to > from) page.drawLine({ start: { x: x + offset + from, y: y + from }, end: { x: x + offset + to, y: y + to }, thickness: .7, color, opacity: .35 })
    }
  }
  if (progress > 0) page.drawRectangle({ x, y, width: width * Math.min(100, Math.max(0, progress)) / 100, height, color, opacity: .55 })
  page.drawRectangle({ x, y, width, height, borderColor: color, borderWidth: .7 })
}

function hex(value: string) { return rgb(parseInt(value.slice(1, 3), 16) / 255, parseInt(value.slice(3, 5), 16) / 255, parseInt(value.slice(5, 7), 16) / 255) }
function drawMilestone(page: PDFPage, centerX: number, centerY: number, appearance: MilestoneAppearance, color: Color, maximum = Infinity) {
  const extent = Math.min(milestoneExtent(appearance) / 3.3, maximum), half = extent / 2
  const shape = appearance.milestoneShape ?? 'diamond'
  if (shape === 'circle') page.drawCircle({ x: centerX, y: centerY, size: half, color })
  else if (shape === 'square') page.drawRectangle({ x: centerX - half, y: centerY - half, width: extent, height: extent, color })
  else page.drawSvgPath(shape === 'triangle'
    ? `M ${half} 0 L ${extent} ${extent} L 0 ${extent} Z`
    : `M ${half} 0 L ${extent} ${half} L ${half} ${extent} L 0 ${half} Z`,
  { x: centerX - half, y: centerY + half, color })
}
function mixWhite(value: string, amount: number) {
  const r = parseInt(value.slice(1, 3), 16) / 255
  const g = parseInt(value.slice(3, 5), 16) / 255
  const b = parseInt(value.slice(5, 7), 16) / 255
  return rgb(1 - (1 - r) * amount, 1 - (1 - g) * amount, 1 - (1 - b) * amount)
}
function drawCalendarShade(page: PDFPage, x: number, y: number, w: number, h: number, hexColor: string, pattern: CalendarShadePattern, drawPattern: boolean) {
  page.drawRectangle({ x, y, width: w, height: h, color: mixWhite(hexColor, 0.28) })
  if (!drawPattern || pattern === 'solid' || w < 3 || h < 3) return
  const strokeColor = mixWhite(hexColor, 0.55)
  if (pattern === 'diagonal' || pattern === 'cross') {
    const step = pattern === 'cross' ? Math.max(5.5, Math.min(7, w)) : Math.max(4.5, Math.min(6, w))
    for (let d = -w; d < h; d += step) {
      const x1 = Math.max(0, -d), x2 = Math.min(w, h - d)
      if (x2 > x1 + 0.1) {
        page.drawLine({ start: { x: x + x1, y: y + x1 + d }, end: { x: x + x2, y: y + x2 + d }, thickness: 0.45, color: strokeColor })
      }
    }
    if (pattern === 'cross') {
      for (let d = 0; d < w + h; d += step) {
        const x1 = Math.max(0, d - h), x2 = Math.min(w, d)
        if (x2 > x1 + 0.1) {
          page.drawLine({ start: { x: x + x1, y: y + d - x1 }, end: { x: x + x2, y: y + d - x2 }, thickness: 0.45, color: strokeColor })
        }
      }
    }
  } else if (pattern === 'dots') {
    const step = Math.max(4.5, Math.min(6, w))
    for (let dy = step / 2; dy < h; dy += step) {
      for (let dx = step / 2; dx < w; dx += step) {
        page.drawCircle({ x: x + dx, y: y + dy, size: 0.55, color: strokeColor })
      }
    }
  }
}
function printable(value: string) { return value.replace(/[\u0000-\u001f\u007f]/g, ' ') }
function shortened(font: PDFFont, value: string, size: number, width: number) {
  const text = printable(value)
  if (font.widthOfTextAtSize(text, size) <= width) return text
  let result = ''
  for (const char of text) {
    if (font.widthOfTextAtSize(result + char + '…', size) > width) break
    result += char
  }
  return result ? result + '…' : ''
}
function drawText(page: PDFPage, font: PDFFont, value: string, x: number, y: number, width: number, size = 8, color = colors.ink) {
  page.drawText(shortened(font, value, size, Math.max(0, width)), { x, y, size, font, color })
}
function drawStyledLine(page: PDFPage, left: number, barWidth: number, lineY: number, color: Color, pattern: LinePattern = 'solid', endCap: LineEndCap = 'none', thickness = 1.1, compact = false, leftCap: LineCapPlacement = 'inset', rightCap: LineCapPlacement = 'inset') {
  const { x1, x2, capSize } = lineBarSpan(barWidth, endCap, compact, leftCap, rightCap)
  const startX = left + x1, endX = left + x2, span = endX - startX
  if (span > 0.01) {
    if (pattern === 'solid') page.drawLine({ start: { x: startX, y: lineY }, end: { x: endX, y: lineY }, thickness, color })
    else if (pattern === 'dotted') page.drawLine({ start: { x: startX, y: lineY }, end: { x: endX, y: lineY }, thickness, color, dashArray: [0.4, compact ? 2.2 : 2.8], lineCap: LineCapStyle.Round })
    else if (pattern === 'dashed') page.drawLine({ start: { x: startX, y: lineY }, end: { x: endX, y: lineY }, thickness, color, dashArray: compact ? [2.8, 1.8] : [4, 2.6] })
    else if (pattern === 'wavy') {
      const path = wavyLinePath(0, span, 0, compact ? 1.0 : 1.5, compact ? 2.8 : 3.8)
      if (path) page.drawSvgPath(path, { x: startX, y: lineY, borderColor: color, borderWidth: Math.max(0.7, thickness * 0.85) })
    }
  }
  if (endCap === 'arrow' && capSize > 0) {
    const cap = capSize * 0.72, halfH = cap * 0.55
    if (leftCap !== 'none') page.drawSvgPath(`M 0 0 L ${cap.toFixed(2)} ${(-halfH).toFixed(2)} L ${cap.toFixed(2)} ${halfH.toFixed(2)} Z`, { x: left, y: lineY, color })
    if (rightCap !== 'none') page.drawSvgPath(`M 0 0 L ${(-cap).toFixed(2)} ${(-halfH).toFixed(2)} L ${(-cap).toFixed(2)} ${halfH.toFixed(2)} Z`, { x: left + barWidth, y: lineY, color })
  } else if (endCap === 'dot' && capSize > 0) {
    const r = capSize * 0.68
    if (leftCap !== 'none') page.drawCircle({ x: leftCap === 'seam' ? left : left + r, y: lineY, size: r, color })
    if (rightCap !== 'none') page.drawCircle({ x: rightCap === 'seam' ? left + barWidth : left + barWidth - r, y: lineY, size: r, color })
  } else if (endCap === 'bar' && capSize > 0) {
    const halfBar = capSize * 0.36
    if (leftCap !== 'none') page.drawLine({ start: { x: leftCap === 'seam' ? left : startX, y: lineY - halfBar }, end: { x: leftCap === 'seam' ? left : startX, y: lineY + halfBar }, thickness, color })
    if (rightCap !== 'none') page.drawLine({ start: { x: rightCap === 'seam' ? left + barWidth : endX, y: lineY - halfBar }, end: { x: rightCap === 'seam' ? left + barWidth : endX, y: lineY + halfBar }, thickness, color })
  }
}
export async function renderSchedulePdf({ project, versionName, tasks, settings, appearance }: {
  project: ProjectHeader; versionName: string; tasks: PdfTask[]; settings: PdfExportSettings; appearance: BarPreferences
}) {
  const rows = interleaveGanttSeparators(selectedPdfRows(tasks, settings).map(task => ({ task })), appearance.separators ?? [])
  const doc = await PDFDocument.create()
  doc.registerFontkit(fontkit)
  fontBytes ??= readFile(path.join(process.cwd(), 'assets/fonts/NotoSansJP-Regular.ttf'))
  // Keep the full Japanese font: fontkit subsetting can omit glyphs from Noto Sans JP.
  // Localized Latin digits have no width entries in pdf-lib's full-font embedding.
  const font = await doc.embedFont(await fontBytes, { subset: false, features: { locl: false } })
  const locale: Locale = settings.locale ?? 'ja'
  const headingLocale: Locale = settings.headingLocale ?? locale
  const panelFontSize = 8 * (settings.textSettings?.panel ?? 12) / 12
  const chartFontSize = 7 * (settings.textSettings?.chart ?? 12) / 12
  const header = pdfHeaderTexts(project, settings)
  const title = settings.title?.trim() || ''
  const hasTitle = !!settings.title?.trim()
  doc.setTitle(`${hasTitle ? `${title} - ` : ''}${project.name} - ${versionName}`)
  doc.setSubject(`${settings.startDate} - ${settings.endDate}`)
  doc.setCreator('GanttV2')
  const resolvedElapsed = settings.elapsedTime ?? appearance.elapsedTime
  const activeElapsed = isElapsedTimeActive(resolvedElapsed) ? resolvedElapsed : undefined
  const calendarStyle = appearance.calendarStyle ?? DEFAULT_CALENDAR_STYLE
  const size: [number, number] = settings.paper === 'A3' ? [1190.55, 841.89] : [841.89, 595.28]
  if (settings.orientation === 'portrait') size.reverse()
  const [width, height] = size, margin = 28, available = width - margin * 2, rowHeight = 26, dateHeaderHeight = 34, elapsedRowHeight = activeElapsed ? 16 : 0, headerHeight = dateHeaderHeight + elapsedRowHeight
  const baseWidths = headingLocale === 'en'
    ? { wbs: 38, name: 160, start_date: 66, end_date: 66, delay_days: 64, progress: 46, status: 56 }
    : { wbs: 38, name: 160, start_date: 66, end_date: 66, delay_days: 64, progress: 38, status: 46 }
  const sum = settings.columns.reduce((total, c) => total + baseWidths[c], 0)
  const scale = Math.min(1, available * .60 / sum)
  const tableWidth = sum * scale, chartX = margin + tableWidth, chartWidth = available - tableWidth
  const totalDays = dateDay(settings.endDate) - dateDay(settings.startDate) + 1
  const dayWidth = chartWidth / totalDays
  const overview = layoutOverview(settings.showTimeline ? resolveOverview(appearance.timelines?.[0]?.items ?? [], aggregateTaskDates(tasks)) : [],
    createTimelineAxis(parseISO(settings.startDate), totalDays, dayWidth * 2, []))
  const overviewHeight = Math.min(overview.height / 2, height * .3)
  const tableTop = height - 82, bodyHeight = tableTop - headerHeight - overviewHeight - 36
  const separatorHeight = settings.separatorHeight ?? 26
  const pageRows: { entry: (typeof rows)[number]; height: number; offset: number; shaded: boolean }[][] = [[]]
  let usedHeight = 0, taskIndex = 0
  for (const entry of rows) {
    const height = entry.kind === 'separator' ? separatorHeight : rowHeight
    if (usedHeight + height > bodyHeight && pageRows[pageRows.length - 1].length) {
      pageRows.push([])
      usedHeight = 0
    }
    const shaded = entry.kind === 'task' && taskIndex++ % 2 === 1
    pageRows[pageRows.length - 1].push({ entry, height, offset: usedHeight, shaded })
    usedHeight += height
  }
  const pages = pageRows.length
  const drawDateLabels = (page: PDFPage, bars: PdfDateBar[], collapsed = false) => {
    const labels = pdfBarDateLabels(bars, text => font.widthOfTextAtSize(text, PDF_BAR_DATE_SIZE), { left: chartX, right: chartX + chartWidth }, collapsed)
    for (const label of labels) page.drawText(label.text, { x: label.x, y: label.y, size: PDF_BAR_DATE_SIZE, font, color: colors.ink })
  }
  const drawBarDates = (page: PDFPage, start: string | null, end: string | null, left: number, barWidth: number, y: number, singleDate = false) => {
    if (start && end) drawDateLabels(page, [{ startDate: start, endDate: end, x: left, width: barWidth, y, lane: 0, showDates: true, singleDate }])
  }
  const elapsedSpans = activeElapsed ? elapsedPdfSpans(settings.startDate, settings.endDate, dayWidth, activeElapsed, headingLocale) : []
  const todayOffset = pdfTodayLineOffset(settings)
  let logo
  if (settings.logo) {
    try { logo = settings.logo.startsWith('data:image/png;') ? await doc.embedPng(settings.logo) : await doc.embedJpg(settings.logo) }
    catch { throw new Error(locale === 'en' ? 'Failed to load company logo. Please select another image.' : '会社ロゴを読み込めませんでした。画像を選び直してください。') }
  }
  for (let index = 0; index < pages; index++) {
    const page = doc.addPage(size), currentRows = pageRows[index]
    const sideWidth = available * .27, centerWidth = available * .42
    const detailsWidth = available - (logo ? 130 : 0)
    drawText(page, font, [header.projectNumber, header.clientName].filter(Boolean).join('　'), margin, height - 32, detailsWidth, 9)
    const heading = shortened(font, title, 17, centerWidth)
    const headingX = (width - font.widthOfTextAtSize(heading, 17)) / 2
    if (hasTitle) page.drawText(heading, { x: headingX, y: height - 48, size: 17, font, color: colors.ink })
    const version = shortened(font, versionName, 9, sideWidth)
    page.drawText(version, { x: width - margin - font.widthOfTextAtSize(version, 9), y: height - 62, size: 9, font, color: colors.ink })
    const projectNameWidth = hasTitle ? Math.min(detailsWidth, headingX - margin - 12) : detailsWidth
    drawText(page, font, header.projectName, margin, height - 50, projectNameWidth, 13.5)
    if (logo) {
      const factor = Math.min(110 / logo.width, 30 / logo.height)
      page.drawImage(logo, { x: width - margin - logo.width * factor, y: height - 18 - logo.height * factor, width: logo.width * factor, height: logo.height * factor })
    }
    const headerBottom = tableTop - headerHeight, bodyTop = headerBottom - overviewHeight, dateHeaderBottom = tableTop - dateHeaderHeight, bottom = bodyTop - currentRows.reduce((total, row) => total + row.height, 0)
    page.drawRectangle({ x: margin, y: headerBottom, width: available, height: headerHeight, color: rgb(.90, .93, .97) })
    const startDayNum = dateDay(settings.startDate)
    const pdfDayScale = dayWidth >= 14
    const pdfWeekScale = dayWidth >= 3.5 && dayWidth < 14
    const shouldShadeCalendar = calendarShadingEnabled(pdfDayScale ? 'day' : pdfWeekScale ? 'week' : 'month', calendarStyle)
    if (shouldShadeCalendar && (calendarStyle.shadedWeekdays.length || calendarStyle.shadeHolidays || calendarStyle.customHolidays.length)) {
      for (let day = 0; day < totalDays; day++) {
        const dt = new Date((startDayNum + day) * 86_400_000)
        const kind = dayShadeKind(dt.toISOString().slice(0, 10), dt.getUTCDay(), calendarStyle)
        if (!kind) continue
        const shadeHex = shadeColorForKind(kind, calendarStyle)
        const shadeX = chartX + day * dayWidth
        drawCalendarShade(page, shadeX, bottom, dayWidth, bodyTop - bottom, shadeHex, calendarStyle.shadePattern, true)
        if (pdfDayScale) {
          page.drawRectangle({ x: shadeX, y: dateHeaderBottom, width: dayWidth, height: dateHeaderHeight - 16, color: mixWhite(shadeHex, 0.22), opacity: .7 })
        }
      }
    }
    for (const { entry, offset, shaded } of currentRows) {
      if (entry.kind === 'task' && (settings.alternatingRowColors ?? true) && shaded) {
        page.drawRectangle({ x: margin, y: bodyTop - offset - rowHeight, width: available, height: rowHeight, color: colors.surface, opacity: .45 })
      }
    }
    function drawColumnRule(x: number, top: number, thickness: number, color: Color) {
      const split = overviewHeight > 0 && x < chartX
      page.drawLine({ start: { x, y: top }, end: { x, y: split ? headerBottom : bottom }, thickness, color })
      if (split) page.drawLine({ start: { x, y: bodyTop }, end: { x, y: bottom }, thickness, color })
    }
    let columnX = margin
    const columnLabelY = headerBottom + Math.round((headerHeight - 8) / 2)
    for (const column of settings.columns) {
      const cellWidth = baseWidths[column] * scale
      drawText(page, font, pdfColumnLabel(column, headingLocale), columnX + 5, columnLabelY, cellWidth - 10, panelFontSize)
      drawColumnRule(columnX, tableTop, .4, colors.grid)
      columnX += cellWidth
    }
    const yearRowBottom = tableTop - 16
    page.drawLine({ start: { x: chartX, y: yearRowBottom }, end: { x: width - margin, y: yearRowBottom }, thickness: .4, color: colors.grid })
    for (const span of pdfYearSpans(settings.startDate, settings.endDate)) {
      const x = chartX + span.offset * dayWidth, spanWidth = span.days * dayWidth
      const label = headingLocale === 'ja' ? `${span.year}年` : String(span.year)
      const labelWidth = font.widthOfTextAtSize(label, 8)
      if (labelWidth <= spanWidth - 6) {
        page.drawText(label, { x: x + (spanWidth - labelWidth) / 2, y: yearRowBottom + 5, size: 8, font, color: colors.ink })
      }
      page.drawLine({ start: { x, y: tableTop }, end: { x, y: yearRowBottom }, thickness: .4, color: colors.grid })
    }
    const dateLabelY = pdfDayScale && calendarStyle.showWeekdays ? dateHeaderBottom + 10 : dateHeaderBottom + 6
    const monthlyColumns = dayWidth < 3.5 ? pdfMonthTicks(settings.startDate, settings.endDate, chartWidth, headingLocale, 1) : []
    for (const tick of pdfCalendarTicks(settings.startDate, settings.endDate, chartWidth, headingLocale, calendarStyle.weekStartsOn, settings.monthLabelInterval)) {
      const x = chartX + tick.offset * dayWidth
      const monthColumn = monthlyColumns.find(month => month.offset === tick.offset)
      const labelWidth = font.widthOfTextAtSize(tick.label, chartFontSize)
      const cellWidth = (monthColumn?.days ?? tick.days) * dayWidth
      if (labelWidth <= cellWidth - 5) {
        const labelX = monthColumn ? x + (cellWidth - labelWidth) / 2 : x + 3
        drawText(page, font, tick.label, labelX, dateLabelY, cellWidth - 5, chartFontSize)
      }
      page.drawLine({ start: { x, y: headerBottom }, end: { x, y: bottom }, thickness: .35, color: colors.grid })
    }
    if (dayWidth < 3.5) {
      for (const month of monthlyColumns) {
        const x = chartX + month.offset * dayWidth
        drawColumnRule(x, yearRowBottom, .35, colors.grid)
      }
    }
    if (pdfDayScale && calendarStyle.showWeekdays) {
      for (let day = 0; day < totalDays; day++) {
        const dt = new Date((startDayNum + day) * 86_400_000)
        const isoDate = dt.toISOString().slice(0, 10)
        const dow = dt.getUTCDay()
        const kind = dayShadeKind(isoDate, dow, calendarStyle)
        const wdColor = kind === 'sun' ? rgb(.82, .18, .18) : kind === 'sat' ? rgb(.15, .39, .92) : colors.muted
        const wdLabel = weekdayShortLabel(dow, headingLocale)
        const wdText = headingLocale === 'en' && dayWidth < 20 ? wdLabel.slice(0, 2) : wdLabel
        const wdWidth = font.widthOfTextAtSize(wdText, 6)
        const cellX = chartX + day * dayWidth
        page.drawText(wdText, { x: cellX + Math.max(1, (dayWidth - wdWidth) / 2), y: dateHeaderBottom + 2, size: 6, font, color: wdColor })
      }
    }
    if (calendarStyle.emphasizeBoundaries) {
      for (let day = 1; day < totalDays; day++) {
        const dt = new Date((startDayNum + day) * 86_400_000)
        const isYear = dt.getUTCMonth() === 0 && dt.getUTCDate() === 1
        const isMonth = dt.getUTCDate() === 1
        const isWeek = dt.getUTCDay() === (calendarStyle.weekStartsOn ?? 1)
        const x = chartX + day * dayWidth
        if (isYear) {
          drawColumnRule(x, tableTop, 1.1, rgb(.45, .52, .62))
        } else if (isMonth && dayWidth >= 2) {
          drawColumnRule(x, yearRowBottom, .85, rgb(.58, .64, .72))
        } else if (isWeek && pdfDayScale) {
          drawColumnRule(x, yearRowBottom, .6, rgb(.72, .77, .84))
        }
      }
    }
    if (activeElapsed) {
      page.drawRectangle({ x: chartX, y: headerBottom, width: chartWidth, height: elapsedRowHeight, color: rgb(.95, .97, .99) })
      page.drawLine({ start: { x: chartX, y: dateHeaderBottom }, end: { x: width - margin, y: dateHeaderBottom }, thickness: .5, color: colors.grid })
      for (const span of elapsedSpans) {
        const spanX = chartX + span.offset * dayWidth, spanW = span.days * dayWidth
        if (span.isOrigin) page.drawRectangle({ x: spanX, y: headerBottom, width: spanW, height: elapsedRowHeight, color: rgb(.92, .93, .99) })
        if (spanX > chartX + .5) page.drawLine({ start: { x: spanX, y: dateHeaderBottom }, end: { x: spanX, y: headerBottom }, thickness: .35, color: colors.grid })
        if (!span.label) continue
        const labelSize = 6.5
        const fullW = font.widthOfTextAtSize(span.label, labelSize)
        const text = fullW <= spanW - 2 ? span.label
          : font.widthOfTextAtSize(span.compactLabel, labelSize) <= spanW - 2 ? span.compactLabel
            : shortened(font, span.compactLabel, labelSize, Math.max(0, spanW - 2))
        if (!text) continue
        const textW = font.widthOfTextAtSize(text, labelSize)
        const textX = span.step === 1 ? spanX + Math.max(1, (spanW - textW) / 2) : spanX + 2
        page.drawText(text, { x: textX, y: headerBottom + 5, size: labelSize, font, color: span.isOrigin ? colors.ink : colors.muted })
      }
    }
    if (overviewHeight) {
      const ratio = overviewHeight / overview.height
      const name = appearance.timelines?.[0]?.name || (headingLocale === 'en' ? 'Timeline' : 'タイムライン')
      const size = Math.min(12, Math.max(10, panelFontSize + 2))
      const title = shortened(font, name, size, tableWidth - 12)
      const titleWidth = font.widthOfTextAtSize(title, size)
      page.drawLine({ start: { x: margin, y: headerBottom }, end: { x: width - margin, y: headerBottom }, thickness: .6, color: colors.grid })
      page.drawText(title, { x: margin + (tableWidth - titleWidth) / 2, y: bodyTop + overviewHeight / 2 - size * .35, size, font, color: colors.ink })
      for (const {item,x,width: span,anchor,left,labelWidth,top,y,span: markerWidth} of overview.boxes) {
        const color = hex(item.color), markX = chartX + anchor / 2, markY = headerBottom - (y + 28) * ratio
        const labelSize = item.size * ratio
        const label = shortened(font, item.label, labelSize, labelWidth / 2)
        const textWidth = font.widthOfTextAtSize(label, labelSize)
        const labelX = chartX + (left + labelWidth / 2 - textWidth) / 2
        const labelY = headerBottom - (top + 11 + item.size * .35) * ratio
        const startX = chartX + x / 2
        if (item.shape === 'band') page.drawRectangle({x:startX,y:bottom,width:span/2,height:headerBottom-bottom,color,opacity:.1})
        if (item.shape === 'line') page.drawLine({start:{x:markX,y:headerBottom},end:{x:markX,y:bottom},color,dashArray:[2,2],thickness:.6})
        if (item.shape === 'bar' && item.barPattern) {
          const barHeight = 10 * ratio
          drawPatternBar(page, startX, markY - barHeight / 2, span / 2, barHeight, color, item.barPattern, 0)
        } else if (item.shape === 'bar' || item.shape === 'band' || item.shape === 'bracket') {
          page.drawRectangle({x:startX,y:markY,width:span/2,height:item.shape==='bracket'? .7 : 5*ratio,color})
          if (item.shape === 'bracket') for (const edge of [startX,startX+span/2]) {
            page.drawLine({start:{x:edge,y:markY},end:{x:edge,y:markY-5*ratio},thickness:.7,color})
          }
        } else if (item.shape !== 'text') {
          page.drawSvgPath(item.shape === 'diamond' ? 'M0 -5 L5 0 L0 5 L-5 0 Z' : 'M-5 -4 L5 -4 L0 5 Z', {x:markX,y:markY,scale:ratio,color})
        }
        const leader = overviewLeader(anchor, y, left, top, labelWidth, markerWidth, item.size, textWidth * 2)
        if (item.shape !== 'text' && leader) {
          page.drawLine({start:{x:markX,y:markY},end:{x:chartX + leader.x / 2,y:headerBottom - leader.y * ratio},thickness:.4,color})
        }
        page.drawText(label, {x:labelX, y:labelY, size:labelSize, font, color: item.labelColor ? hex(item.labelColor) : color})
      }
      page.drawLine({start:{x:margin,y:bodyTop},end:{x:width-margin,y:bodyTop},color:colors.grid,thickness:.7})
    }
    currentRows.forEach(({ entry, height, offset }) => {
      const y = bodyTop - offset - height
      if (entry.kind === 'separator') return
      const task = entry.row.task
      let x = margin
      for (const column of settings.columns) {
        const w = baseWidths[column] * scale
        const text = column === 'wbs' ? task.wbs : column === 'name' ? task.name || (locale === 'en' ? 'Untitled' : '名称未設定') : column === 'delay_days' ? task.isGroup ? '—' : formatDelayDays(task.delay_days) : column === 'progress' ? task.isGroup ? '—' : `${task.progress}%` : column === 'status' ? statusLabel(task.status, locale) : (column === 'start_date' || column === 'end_date') && settings.textSettings?.panelDateStyle ? formatTaskPanelDate(task[column], settings.textSettings.panelDateStyle) : task[column]?.replaceAll('-', '/') ?? '-'
        const indent = column === 'name' ? Math.min(task.depth, 5) * 7 : 0
        const style = validCellColumn(column) ? cellTextStyle(appearance.cellTextStyles, { taskId: task.id, col: column }) : {}
        const color = style.color ? hex(style.color) : colors.ink
        const label = shortened(font, text, panelFontSize, Math.max(0, w - 10 - indent))
        const textX = x + 5 + indent
        page.drawText(label, { x: textX, y: y + 9, size: panelFontSize, font, color })
        if (style.bold) page.drawText(label, { x: textX + .2, y: y + 9, size: panelFontSize, font, color })
        if (style.strike && label) page.drawLine({ start: { x: textX, y: y + 9 + panelFontSize * .35 },
          end: { x: textX + font.widthOfTextAtSize(label, panelFontSize), y: y + 9 + panelFontSize * .35 }, thickness: .5, color })
        x += w
      }
      if (task.collapsed) {
        const { bars, laneCount } = intervalLanes(task.collapsedLeaves)
        const laneHeight = (rowHeight - 8) / Math.max(1, laneCount)
        const singleLane = laneCount <= 1
        const items = bars.flatMap(({ task: leaf, lane }) => {
          const range = clippedTaskRange(leaf, settings)
          if (!range || !leaf.start_date || !leaf.end_date) return []
          const style = resolveBarAppearance(appearance, leaf, range.milestone ? 'milestone' : 'task')
          const left = chartX + range.offset * dayWidth, barWidth = range.days * dayWidth
          return [{
            leaf, lane, range, style, left, barWidth,
            startDate: leaf.start_date, endDate: leaf.end_date,
            endCap: style.lineEndCap ?? 'none', x: left, width: barWidth,
          }]
        })
        items.forEach((item, index) => {
          const { leaf, lane, range, style, left, barWidth } = item
          const barHeight = singleLane ? 16 : Math.max(.5, laneHeight - 2)
          const barY = singleLane ? y + 5 : y + rowHeight - 4 - lane * laneHeight - barHeight
          const color = hex(style.color)
          if (range.milestone) {
            const extent = Math.min(milestoneExtent(style) / 3.3, barHeight)
            const center = Math.max(chartX + extent / 2, Math.min(chartX + chartWidth - extent / 2, left + dayWidth / 2))
            drawMilestone(page, center, barY + extent / 2, style, color, barHeight)
            if (style.showDates && (singleLane || laneHeight >= 14)) drawBarDates(page, leaf.start_date, leaf.end_date, center - extent / 2, extent, singleLane ? y + 1 : barY - 5, true)
          } else {
            if (style.style === 'line') {
              const { leftCap, rightCap } = collapsedLineCapPlacement(items.map(entry => ({
                startDate: entry.startDate, endDate: entry.endDate, lane: entry.lane,
                style: entry.style.style, endCap: entry.endCap, x: entry.x, width: entry.width,
              })), index)
              drawStyledLine(page, left, barWidth, singleLane ? y + 8 : barY, color, style.linePattern, style.lineEndCap, singleLane ? 1.1 : 1, !singleLane, leftCap, rightCap)
            } else {
              drawPatternBar(page, left, barY, barWidth, barHeight, color, resolvedBarPattern(style), leaf.progress)
            }
            if (laneHeight >= 12) {
              const label = shortened(font, leaf.name, 7, Math.max(0, barWidth - 4))
              const textWidth = font.widthOfTextAtSize(label, 7)
              const labelX = (style.labelAlign ?? 'center') === 'center' ? left + (barWidth - textWidth) / 2 : style.labelAlign === 'right' ? left + barWidth - textWidth - 2 : left + 2
              const labelY = singleLane ? (style.style === 'line' ? y + 12 : y + 10) : barY + 2
              page.drawText(label, { x: labelX, y: labelY, size: 7, font, color: style.labelColor ? hex(style.labelColor) : colors.ink })
            }
          }
        })
        drawDateLabels(page, items.map(item => {
          const barHeight = singleLane ? 16 : Math.max(.5, laneHeight - 2)
          const barY = singleLane ? y + 5 : y + rowHeight - 4 - item.lane * laneHeight - barHeight
          return { startDate: item.startDate, endDate: item.endDate, x: item.left, width: item.barWidth, lane: item.lane,
            y: singleLane ? y + 1 : barY - 5, showDates: !!item.style.showDates && !item.range.milestone && (singleLane || laneHeight >= 14) }
        }), true)
        page.drawLine({ start: { x: margin, y }, end: { x: width - margin, y }, thickness: .4, color: colors.grid })
        return
      }
      const range = clippedTaskRange(task, settings)
      const style = resolveBarAppearance(appearance, task, task.isGroup ? 'phase' : range?.milestone ? 'milestone' : 'task')
      if (range && !(task.isGroup && style.hidden)) {
        const left = chartX + range.offset * dayWidth, barWidth = Math.max(1, range.days * dayWidth), color = hex(style.color)
        const labelColor = style.labelColor ? hex(style.labelColor) : colors.ink
        const alignment = style.labelAlign ?? 'center'
        const milestone = range.milestone && !task.isGroup
        if (style.showDates && !milestone) drawBarDates(page, task.start_date, task.end_date, left, barWidth, y + 1)
        if (milestone) {
          const half = milestoneExtent(style) / 6.6
          const center = Math.max(chartX + half, Math.min(chartX + chartWidth - half, left + dayWidth / 2)), midY = alignment === 'center' ? y + 9 : y + 13
          drawMilestone(page, center, midY, style, color)
          if (style.showDates) drawBarDates(page, task.start_date, task.end_date, center - half, half * 2, y + 1, true)
          const maxWidth = alignment === 'center' ? Math.min(110, chartWidth) : alignment === 'left' ? Math.min(110, Math.max(0, center - chartX - 7)) : Math.min(110, Math.max(0, chartX + chartWidth - center - 7))
          const label = shortened(font, task.name, chartFontSize, maxWidth), labelWidth = font.widthOfTextAtSize(label, chartFontSize)
          const labelX = alignment === 'left' ? center - 7 - labelWidth : alignment === 'right' ? center + 7 : Math.max(chartX, Math.min(center - labelWidth / 2, chartX + chartWidth - labelWidth))
          page.drawText(label, { x: labelX, y: alignment === 'center' ? y + 17 : midY - 2.5, size: chartFontSize, font, color: labelColor })
        } else {
          const line = style.style === 'line' || (task.isGroup && style.style === 'standard')
          if (style.style === 'line') drawStyledLine(page, left, barWidth, y + 8, color, style.linePattern, style.lineEndCap, task.isGroup ? 1.8 : 1.1)
          else if (line) page.drawLine({ start: { x: left, y: y + 8 }, end: { x: left + barWidth, y: y + 8 }, thickness: 2.5, color })
          else {
            drawPatternBar(page, left, y + 5, barWidth, 16, color, resolvedBarPattern(style), task.isGroup ? 0 : task.progress)
          }
          const label = shortened(font, task.name, chartFontSize, Math.max(0, barWidth - 4)), textWidth = font.widthOfTextAtSize(label, chartFontSize)
          const labelX = alignment === 'center' ? left + (barWidth - textWidth) / 2 : alignment === 'right' ? left + barWidth - textWidth - 2 : left + 2
          page.drawText(label, { x: labelX, y: line ? y + 12 : y + 10, size: chartFontSize, font, color: labelColor })
        }
      }
      page.drawLine({ start: { x: margin, y }, end: { x: width - margin, y }, thickness: .4, color: colors.grid })
    })
    page.drawRectangle({ x: margin, y: bottom, width: available, height: tableTop - bottom, borderColor: colors.grid, borderWidth: .6 })
    page.drawLine({ start: { x: chartX, y: tableTop }, end: { x: chartX, y: bottom }, thickness: .6, color: colors.grid })
    page.drawLine({ start: { x: margin, y: bodyTop }, end: { x: width - margin, y: bodyTop }, thickness: 1, color: colors.muted })
    for (const { entry, height, offset } of currentRows) {
      if (entry.kind !== 'separator') continue
      const top = bodyTop - offset, bottom = top - height
      if (settings.separatorTopLine ?? false) page.drawLine({ start: { x: margin, y: top }, end: { x: width - margin, y: top }, thickness: 1.5, color: colors.muted })
      if (settings.separatorBottomLine ?? true) page.drawLine({ start: { x: margin, y: bottom }, end: { x: width - margin, y: bottom }, thickness: 1.5, color: colors.muted })
    }
    if (settings.showTodayLine && (todayOffset !== null || settings.referenceLine === 'progress')) {
      const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Tokyo' })
      const todayDay = dateDay(today) - dateDay(settings.startDate) + .5
      const x = chartX + Math.max(0, Math.min(totalDays, todayDay)) * dayWidth
      const todayLineStyle = resolvePdfTodayLine(undefined, readTodayLineAppearance(appearance.todayLine))
      const color = hex(todayLineStyle.color)
      const { dashArray, roundCap } = todayLinePdfDash(todayLineStyle.style)
      const lineStyle = {
        thickness: 1.2,
        color,
        ...(dashArray ? { dashArray } : {}),
        ...(roundCap ? { lineCap: LineCapStyle.Round } : {}),
      }
      if (settings.referenceLine === 'progress') {
        const startDay = dateDay(settings.startDate)
        const points = buildProgressLineVertices(
          x,
          headerBottom,
          bottom,
          currentRows.map(({ entry, height, offset }) => {
            const target = entry.kind === 'task'
              ? ganttRowProgressTarget(entry.row.task, entry.row.task.collapsed, tasks, today)
              : null
            const pointX = target === null
              ? null
              : chartX + Math.max(0, Math.min(totalDays, dateDay(target.startDate) - startDay + target.offsetDays)) * dayWidth
            return {
              topY: bodyTop - offset,
              bottomY: bodyTop - offset - height,
              pointX,
            }
          }),
        )
        for (let i = 1; i < points.length; i++) page.drawLine({ start: points[i - 1], end: points[i], ...lineStyle })
      } else page.drawLine({ start: { x, y: headerBottom }, end: { x, y: bottom }, ...lineStyle })
      if (todayLineStyle.showDate) {
        const label = today.slice(5).replace('-', '/')
        const labelWidth = font.widthOfTextAtSize(label, 7)
        drawText(page, font, label, Math.max(chartX, Math.min(x - labelWidth / 2, width - margin - labelWidth)), dateHeaderBottom + 3, labelWidth + 1, 7, color)
      }
    }
    drawText(page, font, `${index + 1} / ${pages}`, width - margin - 60, 18, 60, 8, colors.muted)
  }
  return doc.save()
}
