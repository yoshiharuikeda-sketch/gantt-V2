import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { PDFDocument, LineCapStyle, rgb, degrees, type Color, type PDFPage, type PDFFont } from 'pdf-lib'
import fontkit from '@pdf-lib/fontkit'
import { PDF_COLUMNS, pdfHeaderTexts, pdfTodayLineOffset, selectedPdfRows, clippedTaskRange, dateDay, type PdfExportSettings, type PdfTask } from './exportSettings.ts'
import { taskProgressOffset } from '../utils/progressLine.ts'
import { collapsedLineCapPlacement, intervalLanes } from '../utils/collapsedTasks.ts'
import { interleaveGanttSeparators } from '../utils/ganttSeparators.ts'
import { lineBarSpan, resolveBarAppearance, wavyLinePath, type BarPreferences, type LineCapPlacement, type LineEndCap, type LinePattern } from '../utils/barAppearance.ts'
import { elapsedPdfSpans, isElapsedTimeActive } from '../utils/elapsedTime.ts'

type ProjectHeader = { name: string; client_name: string | null; project_number: string | null }
let fontBytes: Promise<Buffer> | undefined
const colors = { ink: rgb(.13, .17, .24), muted: rgb(.34, .39, .46), grid: rgb(.85, .88, .92), surface: rgb(.96, .97, .99), group: rgb(.93, .94, .98), white: rgb(1, 1, 1) }
const statuses: Record<string, string> = { not_started: '未着手', in_progress: '進行中', completed: '完了', blocked: '保留' }
function hex(value: string) { return rgb(parseInt(value.slice(1, 3), 16) / 255, parseInt(value.slice(3, 5), 16) / 255, parseInt(value.slice(5, 7), 16) / 255) }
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
    else if (pattern === 'double') {
      const gap = compact ? 0.8 : 1.2, sub = Math.max(0.5, thickness * 0.65)
      page.drawLine({ start: { x: startX, y: lineY + gap }, end: { x: endX, y: lineY + gap }, thickness: sub, color })
      page.drawLine({ start: { x: startX, y: lineY - gap }, end: { x: endX, y: lineY - gap }, thickness: sub, color })
    } else if (pattern === 'wavy') {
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
  const header = pdfHeaderTexts(project, settings)
  const title = settings.title?.trim() || ''
  const hasTitle = !!settings.title?.trim()
  doc.setTitle(`${hasTitle ? `${title} - ` : ''}${project.name} - ${versionName}`)
  doc.setSubject(`${settings.startDate} - ${settings.endDate}`)
  doc.setCreator('GanttV2')
  const resolvedElapsed = settings.elapsedTime ?? appearance.elapsedTime
  const activeElapsed = isElapsedTimeActive(resolvedElapsed) ? resolvedElapsed : undefined
  const size: [number, number] = settings.paper === 'A3' ? [1190.55, 841.89] : [841.89, 595.28]
  if (settings.orientation === 'portrait') size.reverse()
  const [width, height] = size, margin = 28, available = width - margin * 2, rowHeight = 26, dateHeaderHeight = 34, elapsedRowHeight = activeElapsed ? 16 : 0, headerHeight = dateHeaderHeight + elapsedRowHeight
  const tableTop = height - 82, bodyHeight = tableTop - headerHeight - 36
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
  const baseWidths = { wbs: 38, name: 160, start_date: 66, end_date: 66, progress: 38, status: 46 }
  const sum = settings.columns.reduce((total, c) => total + baseWidths[c], 0)
  const scale = Math.min(1, available * .60 / sum)
  const tableWidth = sum * scale, chartX = margin + tableWidth, chartWidth = available - tableWidth
  const totalDays = dateDay(settings.endDate) - dateDay(settings.startDate) + 1
  const dayWidth = chartWidth / totalDays
  const elapsedSpans = activeElapsed ? elapsedPdfSpans(settings.startDate, settings.endDate, dayWidth, activeElapsed) : []
  const todayOffset = pdfTodayLineOffset(settings)
  let logo
  if (settings.logo) {
    try { logo = settings.logo.startsWith('data:image/png;') ? await doc.embedPng(settings.logo) : await doc.embedJpg(settings.logo) }
    catch { throw new Error('会社ロゴを読み込めませんでした。画像を選び直してください。') }
  }
  for (let index = 0; index < pages; index++) {
    const page = doc.addPage(size), currentRows = pageRows[index]
    const sideWidth = available * .27, centerWidth = available * .42
    drawText(page, font, header.projectName, margin, height - 32, sideWidth, 9)
    const heading = shortened(font, title, 17, centerWidth)
    if (hasTitle) page.drawText(heading, { x: (width - font.widthOfTextAtSize(heading, 17)) / 2, y: height - 32, size: 17, font, color: colors.ink })
    const version = shortened(font, versionName, 9, sideWidth)
    page.drawText(version, { x: width - margin - font.widthOfTextAtSize(version, 9), y: height - 62, size: 9, font, color: colors.ink })
    const detailsWidth = available - (logo ? 130 : 0)
    drawText(page, font, header.clientName, margin, height - 48, detailsWidth, 9)
    drawText(page, font, header.projectNumber, margin, height - 62, detailsWidth, 9)
    if (logo) {
      const factor = Math.min(110 / logo.width, 30 / logo.height)
      page.drawImage(logo, { x: width - margin - logo.width * factor, y: height - 18 - logo.height * factor, width: logo.width * factor, height: logo.height * factor })
    }
    const bodyTop = tableTop - headerHeight, dateHeaderBottom = tableTop - dateHeaderHeight, bottom = bodyTop - currentRows.reduce((total, row) => total + row.height, 0)
    page.drawRectangle({ x: margin, y: bodyTop, width: available, height: headerHeight, color: rgb(.90, .93, .97) })
    let columnX = margin
    const columnLabelY = bodyTop + Math.round((headerHeight - 8) / 2)
    for (const column of settings.columns) {
      const cellWidth = baseWidths[column] * scale
      drawText(page, font, PDF_COLUMNS[column], columnX + 5, columnLabelY, cellWidth - 10, 8)
      page.drawLine({ start: { x: columnX, y: tableTop }, end: { x: columnX, y: bottom }, thickness: .4, color: colors.grid })
      columnX += cellWidth
    }
    const tickStep = Math.max(1, Math.ceil(totalDays / Math.max(2, Math.floor(chartWidth / 52))))
    for (let day = 0; day < totalDays; day += tickStep) {
      const x = chartX + day * dayWidth
      const date = new Date((dateDay(settings.startDate) + day) * 86400000).toISOString().slice(0, 10)
      drawText(page, font, totalDays > 366 ? date.slice(2).replaceAll('-', '/') : date.slice(5).replace('-', '/'), x + 3, dateHeaderBottom + 13, tickStep * dayWidth - 5, 7)
      page.drawLine({ start: { x, y: bodyTop }, end: { x, y: bottom }, thickness: .35, color: colors.grid })
    }
    if (activeElapsed) {
      page.drawRectangle({ x: chartX, y: bodyTop, width: chartWidth, height: elapsedRowHeight, color: rgb(.95, .97, .99) })
      page.drawLine({ start: { x: chartX, y: dateHeaderBottom }, end: { x: width - margin, y: dateHeaderBottom }, thickness: .5, color: colors.grid })
      for (const span of elapsedSpans) {
        const spanX = chartX + span.offset * dayWidth, spanW = span.days * dayWidth
        if (span.isOrigin) page.drawRectangle({ x: spanX, y: bodyTop, width: spanW, height: elapsedRowHeight, color: rgb(.92, .93, .99) })
        if (spanX > chartX + .5) page.drawLine({ start: { x: spanX, y: dateHeaderBottom }, end: { x: spanX, y: bodyTop }, thickness: .35, color: colors.grid })
        if (!span.label) continue
        const labelSize = 6.5
        const fullW = font.widthOfTextAtSize(span.label, labelSize)
        const text = fullW <= spanW - 2 ? span.label
          : font.widthOfTextAtSize(span.compactLabel, labelSize) <= spanW - 2 ? span.compactLabel
            : shortened(font, span.compactLabel, labelSize, Math.max(0, spanW - 2))
        if (!text) continue
        const textW = font.widthOfTextAtSize(text, labelSize)
        const textX = span.step === 1 ? spanX + Math.max(1, (spanW - textW) / 2) : spanX + 2
        page.drawText(text, { x: textX, y: bodyTop + 5, size: labelSize, font, color: span.isOrigin ? colors.ink : colors.muted })
      }
    }
    currentRows.forEach(({ entry, height, offset, shaded }) => {
      const y = bodyTop - offset - height
      if (entry.kind === 'separator') return
      const task = entry.row.task
      if ((settings.alternatingRowColors ?? true) && shaded) page.drawRectangle({ x: margin, y, width: available, height: rowHeight, color: colors.surface, opacity: .65 })
      let x = margin
      for (const column of settings.columns) {
        const w = baseWidths[column] * scale
        const text = column === 'wbs' ? task.wbs : column === 'name' ? task.name || '名称未設定' : column === 'progress' ? task.isGroup ? '—' : `${task.progress}%` : column === 'status' ? statuses[task.status] ?? task.status : task[column]?.replaceAll('-', '/') ?? '-'
        const indent = column === 'name' ? Math.min(task.depth, 5) * 7 : 0
        drawText(page, font, text, x + 5 + indent, y + 9, w - 10 - indent, 8)
        x += w
      }
      if (task.collapsed) {
        const { bars, laneCount } = intervalLanes(task.collapsedLeaves)
        const laneHeight = (rowHeight - 8) / Math.max(1, laneCount)
        const singleLane = laneCount <= 1
        const items = bars.flatMap(({ task: leaf, lane }) => {
          const range = clippedTaskRange(leaf, settings)
          if (!range) return []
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
            const side = Math.min(5, barHeight / Math.SQRT2)
            const center = Math.max(chartX + side, Math.min(chartX + chartWidth - side, left + dayWidth / 2))
            page.drawRectangle({ x: center, y: barY, width: side, height: side, rotate: degrees(45), color })
          } else {
            if (style.style === 'line') {
              const { leftCap, rightCap } = collapsedLineCapPlacement(items.map(entry => ({
                startDate: entry.startDate, endDate: entry.endDate, lane: entry.lane,
                style: entry.style.style, endCap: entry.endCap, x: entry.x, width: entry.width,
              })), index)
              drawStyledLine(page, left, barWidth, singleLane ? y + 8 : barY, color, style.linePattern, style.lineEndCap, singleLane ? 1.1 : 1, !singleLane, leftCap, rightCap)
            } else {
              page.drawRectangle({ x: left, y: barY, width: barWidth, height: barHeight, color, opacity: .2, borderColor: color, borderWidth: .7 })
              if (leaf.progress > 0) page.drawRectangle({ x: left, y: barY, width: barWidth * Math.min(100, Math.max(0, leaf.progress)) / 100, height: barHeight, color, opacity: .3 })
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
        if (milestone) {
          const center = Math.max(chartX + 4, Math.min(chartX + chartWidth - 4, left + dayWidth / 2)), midY = alignment === 'center' ? y + 9 : y + 13
          page.drawRectangle({ x: center, y: midY - 3, width: 4.25, height: 4.25, rotate: degrees(45), color })
          const maxWidth = alignment === 'center' ? Math.min(110, chartWidth) : alignment === 'left' ? Math.min(110, Math.max(0, center - chartX - 7)) : Math.min(110, Math.max(0, chartX + chartWidth - center - 7))
          const label = shortened(font, task.name, 7, maxWidth), labelWidth = font.widthOfTextAtSize(label, 7)
          const labelX = alignment === 'left' ? center - 7 - labelWidth : alignment === 'right' ? center + 7 : Math.max(chartX, Math.min(center - labelWidth / 2, chartX + chartWidth - labelWidth))
          page.drawText(label, { x: labelX, y: alignment === 'center' ? y + 17 : midY - 2.5, size: 7, font, color: labelColor })
        } else {
          const line = style.style === 'line' || task.isGroup && style.style === 'standard'
          if (style.style === 'line') drawStyledLine(page, left, barWidth, y + 8, color, style.linePattern, style.lineEndCap, task.isGroup ? 1.8 : 1.1)
          else if (line) page.drawLine({ start: { x: left, y: y + 8 }, end: { x: left + barWidth, y: y + 8 }, thickness: 2.5, color })
          else {
            page.drawRectangle({ x: left, y: y + 5, width: barWidth, height: 16, color, opacity: .2, borderColor: color, borderWidth: .7 })
            if (!task.isGroup && task.progress > 0) page.drawRectangle({ x: left, y: y + 5, width: barWidth * Math.min(100, Math.max(0, task.progress)) / 100, height: 16, color, opacity: .3 })
          }
          const label = shortened(font, task.name, 7, Math.max(0, barWidth - 4)), textWidth = font.widthOfTextAtSize(label, 7)
          const labelX = alignment === 'center' ? left + (barWidth - textWidth) / 2 : alignment === 'right' ? left + barWidth - textWidth - 2 : left + 2
          page.drawText(label, { x: labelX, y: line ? y + 12 : y + 10, size: 7, font, color: labelColor })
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
      const x = chartX + Math.max(0, Math.min(totalDays, todayDay)) * dayWidth, color = rgb(.86, .15, .15)
      const label = today.slice(5).replace('-', '/')
      const labelWidth = font.widthOfTextAtSize(label, 7)
      if (settings.referenceLine === 'progress') {
        const points = [{ x, y: bodyTop }, ...currentRows.flatMap(({ entry, height, offset }) => {
          if (entry.kind === 'task' && entry.row.task.isGroup) return []
          const task = entry.kind === 'task' ? entry.row.task : null
          const progressOffset = task ? taskProgressOffset(task, today) : null
          if (progressOffset === null) return [{ x, y: bodyTop - offset }, { x, y: bodyTop - offset - height }]
          const day = task?.start_date && progressOffset !== null ? dateDay(task.start_date) - dateDay(settings.startDate) + progressOffset : todayDay
          return [{ x: chartX + Math.max(0, Math.min(totalDays, day)) * dayWidth, y: bodyTop - offset - height / 2 }]
        }), { x, y: bottom }]
        for (let i = 1; i < points.length; i++) page.drawLine({ start: points[i - 1], end: points[i], thickness: 1.2, color })
      } else page.drawLine({ start: { x, y: bodyTop }, end: { x, y: bottom }, thickness: 1.2, color })
      drawText(page, font, label, Math.max(chartX, Math.min(x - labelWidth / 2, width - margin - labelWidth)), dateHeaderBottom + 3, labelWidth + 1, 7, color)
    }
    drawText(page, font, `${index + 1} / ${pages}`, width - margin - 60, 18, 60, 8, colors.muted)
  }
  return doc.save()
}
