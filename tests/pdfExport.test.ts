import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PDFDocument, PDFArray, PDFRawStream, decodePDFRawStream } from 'pdf-lib'
import { readFile } from 'node:fs/promises'
import fontkit from '@pdf-lib/fontkit'
import { parsePdfSettings, pdfPresetSettings, pdfHeaderTexts, pdfTodayLineOffset, dateDay, clippedTaskRange, selectedPdfRows, readPdfPresets, taskDateRange, defaultPdfTaskIds, toggleSideTaskSelection, defaultPdfDateRange, type PdfTask, type PdfExportSettings } from '../src/lib/pdf/exportSettings.ts'
import { renderSchedulePdf } from '../src/lib/pdf/renderSchedulePdf.ts'
import { DEFAULT_BAR_PREFERENCES } from '../src/lib/utils/barAppearance.ts'

const tasks: PdfTask[] = [
  { id: 'parent', name: '親工程', parent_task_id: null, display_order: 0, start_date: '2026-01-01', end_date: '2026-03-31', progress: 0, status: 'not_started' },
  { id: 'child', name: '子工程', parent_task_id: 'parent', display_order: 1, start_date: '2026-01-20', end_date: '2026-02-10', progress: 50, status: 'in_progress' },
  { id: 'point', name: '完了確認', parent_task_id: 'parent', display_order: 2, start_date: '2026-02-10', end_date: '2026-02-10', progress: 100, status: 'completed' },
]
const config: PdfExportSettings = { title: null, sourceId: 'current', startDate: '2026-02-01', endDate: '2026-02-28', columns: ['name', 'progress'], taskIds: ['child', 'point'], paper: 'A4', orientation: 'landscape', showTodayLine: false, alternatingRowColors: true, collapsedPhaseIds: [], separatorHeight: 26, separatorTopLine: false, separatorBottomLine: true, logo: null }

test('PDF applies cell text color, bold and strikethrough to the selected task column', async () => {
  const font = fontkit.create(await readFile(new URL('../assets/fonts/NotoSansJP-Regular.ttf', import.meta.url)))
  const encoded = [...tasks[1].name].map(char => font.glyphForCodePoint(char.codePointAt(0) ?? 0).id.toString(16).padStart(4, '0')).join('')
  const bytes = await renderSchedulePdf({ project: { name: '検証', client_name: null, project_number: null }, versionName: '検証', tasks,
    settings: { ...config, taskIds: ['child'], startDate: '2026-02-11', endDate: '2026-02-28' },
    appearance: { ...DEFAULT_BAR_PREFERENCES, cellTextStyles: { child: { name: { color: '#ff0000', bold: true, strike: true } } } } })
  const contents = (await PDFDocument.load(bytes)).getPage(0).node.Contents()
  assert.ok(contents instanceof PDFArray)
  const operators = Buffer.from(decodePDFRawStream(contents.lookup(0, PDFRawStream)).decode()).toString().toLowerCase()
  assert.equal(operators.split(`<${encoded}> tj`).length - 1, 2)
  assert.ok(operators.includes('1 0 0 rg'))
  assert.ok(operators.includes('1 0 0 rg\n0.5 w'))
})

test('normal and collapsed PDF milestones print only one date below the symbol', async () => {
  const milestoneTasks: PdfTask[] = [tasks[0], { ...tasks[2], start_date: '2026-02-18', end_date: '2026-02-18' }]
  const font = fontkit.create(await readFile(new URL('../assets/fonts/NotoSansJP-Regular.ttf', import.meta.url)))
  const encoded = [...'02/18'].map(char => font.glyphForCodePoint(char.codePointAt(0) ?? 0).id.toString(16).padStart(4, '0')).join('')
  for (const collapsedPhaseIds of [[], ['parent']]) {
    const bytes = await renderSchedulePdf({ project: { name: '検証', client_name: null, project_number: null }, versionName: '検証', tasks: milestoneTasks,
      settings: { ...config, columns: ['name'], taskIds: milestoneTasks.map(task => task.id), collapsedPhaseIds },
      appearance: { ...DEFAULT_BAR_PREFERENCES, milestoneDefaults: { ...DEFAULT_BAR_PREFERENCES.milestoneDefaults, showDates: true } } })
    const contents = (await PDFDocument.load(bytes)).getPage(0).node.Contents()
    assert.ok(contents instanceof PDFArray)
    const operators = Buffer.from(decodePDFRawStream(contents.lookup(0, PDFRawStream)).decode()).toString().toLowerCase()
    assert.equal(operators.split(`<${encoded}> tj`).length - 1, 1)
  }
})

test('PDF text sizes validate limits and independently scale panel and chart text', async () => {
  for (const textSettings of [null, [], { panel: 9, chart: 12 }, { panel: 12, chart: 15 }, { panel: '14', chart: 12 }]) {
    assert.throws(() => parsePdfSettings({ ...config, textSettings }))
  }
  const settings = parsePdfSettings({ ...config, textSettings: { panel: 14, chart: 10 } })
  assert.deepEqual(settings.textSettings, { panel: 14, chart: 10 })
  const bytes = await renderSchedulePdf({ project: { name: '工程表', client_name: null, project_number: null }, versionName: '検証', tasks, settings, appearance: DEFAULT_BAR_PREFERENCES })
  const doc = await PDFDocument.load(bytes)
  const contents = doc.getPage(0).node.Contents()
  assert.ok(contents instanceof PDFArray)
  const operators = Buffer.from(decodePDFRawStream(contents.lookup(0, PDFRawStream)).decode()).toString()
  const fontSizes = [...operators.matchAll(/\S+ ([\d.]+) Tf/g)].map(match => Number(match[1]))
  assert.ok(fontSizes.some(size => Math.abs(size - 8 * 14 / 12) < .0001))
  assert.ok(fontSizes.some(size => Math.abs(size - 7 * 10 / 12) < .0001))
})

test('PDF settings reject invalid dates, columns, empty selection and image input', () => {
  assert.equal(Number.isNaN(dateDay('2026-02-30')), true)
  for (const patch of [{ startDate: '2026-02-30' }, { endDate: '2025-12-31' }, { columns: ['__proto__'] }, { columns: ['status'] }, { taskIds: [] }, { taskIds: [42] }, { logo: 'https://example.com/logo.png' }, { logo: 'data:image/svg+xml;base64,YQ==' }, { paper: 'A0' }, { orientation: 'diagonal' }, { showTodayLine: 'true' }, { collapsedPhaseIds: [42] }]) {
    assert.throws(() => parsePdfSettings({ ...config, ...patch }))
  }
  assert.deepEqual(parsePdfSettings({ ...config, taskIds: ['child', 'child', 'point'] }).taskIds, config.taskIds)
})

test('PDF task panel dates honor the selected format and validate saved settings', async () => {
  const settings = parsePdfSettings({ ...config, columns: ['name', 'start_date', 'end_date'], textSettings: { panel: 12, chart: 12, panelDateStyle: 'M月d日' } })
  assert.equal(settings.textSettings?.panelDateStyle, 'M月d日')
  assert.throws(() => parsePdfSettings({ ...config, textSettings: { panel: 12, chart: 12, panelDateStyle: 'invalid' } }))
  const bytes = await renderSchedulePdf({ project: { name: '日付形式', client_name: null, project_number: null }, versionName: '検証', tasks, settings, appearance: DEFAULT_BAR_PREFERENCES })
  const contents = (await PDFDocument.load(bytes)).getPage(0).node.Contents()
  assert.ok(contents instanceof PDFArray)
  const operators = Buffer.from(decodePDFRawStream(contents.lookup(0, PDFRawStream)).decode()).toString().toLowerCase()
  const font = fontkit.create(await readFile(new URL('../assets/fonts/NotoSansJP-Regular.ttf', import.meta.url)))
  const encode = (text: string) => [...text].map(char => font.glyphForCodePoint(char.codePointAt(0) ?? 0).id.toString(16).padStart(4, '0')).join('')
  assert.ok(operators.includes(`<${encode('1月20日')}>`))
  assert.ok(operators.includes(`<${encode('2月10日')}>`))
})

test('selected rows preserve source order, original WBS and source dates without leaking other tasks', () => {
  const rows = selectedPdfRows(tasks, { ...config, taskIds: ['point', 'child'] })
  assert.deepEqual(rows.map(t => t.id), ['child', 'point'])
  assert.deepEqual(rows.map(t => t.wbs), ['1.1', '1.2'])
  assert.equal(rows[0].start_date, '2026-01-20')
  assert.equal(rows[0].depth, 1)
  assert.throws(() => selectedPdfRows(tasks, { ...config, taskIds: ['unavailable'] }), /閲覧範囲/)
  assert.deepEqual(taskDateRange(tasks), { startDate: '2026-01-01', endDate: '2026-03-31' })
})

test('preset task names survive storage and legacy or damaged names remain safe', () => {
  const preset = { id: 'saved', name: '出力設定', settings: config, taskNames: { child: '子工程', point: '完了確認' } }
  assert.deepEqual(readPdfPresets(JSON.parse(JSON.stringify([preset]))), [{ ...preset, settings: pdfPresetSettings(preset.settings) }])
  const [filtered] = readPdfPresets([{ ...preset, taskNames: { child: 42, point: '完了確認', other: '対象外' } }])
  assert.deepEqual(filtered.taskNames, { point: '完了確認' })
  assert.equal(readPdfPresets([{ ...preset, taskNames: null }])[0].taskNames, undefined)
  assert.equal(readPdfPresets([{ ...preset, taskNames: ['不正'] }])[0].taskNames, undefined)
  assert.deepEqual(readPdfPresets([{ ...preset, taskNames: { child: 'a'.repeat(1001) } }])[0].taskNames, {})
})

test('timeline clipping includes both endpoints and retains milestones only inside the selected range', () => {
  assert.deepEqual(clippedTaskRange(tasks[1], config), { offset: 0, days: 10, milestone: false })
  assert.deepEqual(clippedTaskRange(tasks[2], config), { offset: 9, days: 1, milestone: true })
  assert.equal(clippedTaskRange(tasks[2], { startDate: '2026-02-11', endDate: '2026-02-28' }), null)
  assert.equal(clippedTaskRange({ start_date: null, end_date: null }, config), null)
})

test('named presets preserve logo and task selections while damaged presets are ignored', () => {
  const preset = { id: 'saved', name: '月次報告', settings: { ...config, logo: 'data:image/png;base64,YQ==' } }
  assert.deepEqual(readPdfPresets(JSON.parse(JSON.stringify([preset]))), [{ ...preset, settings: pdfPresetSettings(preset.settings) }])
  assert.deepEqual(readPdfPresets([{ ...preset, settings: { ...config, taskIds: [] } }, null, { name: 'broken' }]), [])
})

test('actual Japanese PDFs paginate and preserve title and selected paper size', async () => {
  const many = Array.from({ length: 40 }, (_, i) => ({ ...tasks[1], id: `row-${i}`, parent_task_id: null, display_order: i, name: `日本語の工程 ${i + 1}` }))
  const bytes = await renderSchedulePdf({ project: { name: '設備工事', client_name: '会社名', project_number: 'ABC-001' }, versionName: '保存した第2版', tasks: many,
    settings: { ...config, taskIds: many.map(t => t.id) }, appearance: DEFAULT_BAR_PREFERENCES })
  const doc = await PDFDocument.load(bytes)
  assert.ok(doc.getPageCount() >= 2)
  assert.equal(doc.getTitle(), '設備工事 - 保存した第2版')
  assert.equal(Math.round(doc.getPage(0).getWidth()), 842)
  assert.equal(Math.round(doc.getPage(0).getHeight()), 595)
})

test('legacy presets default to landscape and portrait settings survive saving', () => {
  const { orientation, ...legacy } = config
  assert.equal(orientation, 'landscape')
  assert.equal(parsePdfSettings(legacy).orientation, 'landscape')
  const preset = { id: 'portrait', name: '縦向き', settings: { ...config, orientation: 'portrait' as const } }
  assert.deepEqual(readPdfPresets(JSON.parse(JSON.stringify([preset]))), [{ ...preset, settings: pdfPresetSettings(preset.settings) }])
})

test('A4 and A3 PDFs use the selected orientation on every page', async () => {
  const many = Array.from({ length: 40 }, (_, i) => ({ ...tasks[1], id: `row-${i}`, parent_task_id: null, display_order: i }))
  for (const paper of ['A4', 'A3'] as const) {
    for (const orientation of ['landscape', 'portrait'] as const) {
      const bytes = await renderSchedulePdf({ project: { name: '設備工事', client_name: null, project_number: null }, versionName: '現在', tasks: many,
        settings: { ...config, paper, orientation, taskIds: many.map(t => t.id) }, appearance: DEFAULT_BAR_PREFERENCES })
      const doc = await PDFDocument.load(bytes)
      const dimensions = paper === 'A4' ? [842, 595] : [1191, 842]
      if (orientation === 'portrait') dimensions.reverse()
      for (const page of doc.getPages()) {
        assert.deepEqual([Math.round(page.getWidth()), Math.round(page.getHeight())], dimensions)
      }
    }
  }
})

test('today line uses the Tokyo date, includes range endpoints and hides outside the range', () => {
  const settings = { ...config, showTodayLine: true }
  assert.equal(pdfTodayLineOffset(settings, new Date('2026-01-31T15:00:00Z')), 0.5)
  assert.equal(pdfTodayLineOffset(settings, new Date('2026-02-28T14:59:59Z')), 27.5)
  assert.equal(pdfTodayLineOffset(settings, new Date('2026-02-28T15:00:00Z')), null)
  assert.equal(pdfTodayLineOffset(settings, new Date('2026-01-31T14:59:59Z')), null)
  assert.equal(pdfTodayLineOffset(config, new Date('2026-02-10T00:00:00Z')), null)
  assert.equal(parsePdfSettings({ ...config, showTodayLine: undefined }).showTodayLine, false)
  const preset = { id: 'today', name: '今日線あり', settings }
  assert.deepEqual(readPdfPresets(JSON.parse(JSON.stringify([preset]))), [{ ...preset, settings: pdfPresetSettings(preset.settings) }])
})

test('collapsed PDF phases keep selected leaf bars on one row without exposing excluded tasks', () => {
  const nested: PdfTask[] = [...tasks, { ...tasks[0], id: 'nested', parent_task_id: 'parent', display_order: 3 }, { ...tasks[1], id: 'deep', parent_task_id: 'nested', display_order: 4 }]
  const settings = { ...config, taskIds: nested.map(t => t.id), collapsedPhaseIds: ['parent', 'nested'] }
  const rows = selectedPdfRows(nested, settings)
  assert.deepEqual(rows.map(t => t.id), ['parent'])
  assert.deepEqual(rows[0].collapsedLeaves.map(t => t.id), ['child', 'point', 'deep'])
  assert.equal(rows[0].wbs, '1')
  const limited = selectedPdfRows(nested, { ...settings, taskIds: ['parent', 'child'] })
  assert.deepEqual(limited[0].collapsedLeaves.map(t => t.id), ['child'])
  const parentExcluded = selectedPdfRows(nested, { ...settings, taskIds: ['child'] })
  assert.deepEqual(parentExcluded.map(t => t.id), ['child'])
  assert.deepEqual(selectedPdfRows(tasks, config).map(t => t.id), ['child', 'point'])
  assert.deepEqual(parsePdfSettings({ ...config, collapsedPhaseIds: undefined }).collapsedPhaseIds, [])
})

test('collapsed PDF bars use the Gantt joined date labels and respect individual date hiding', async () => {
  const consecutive: PdfTask[] = [
    { ...tasks[0], start_date: '2027-03-01', end_date: '2027-04-20' },
    { ...tasks[1], start_date: '2027-03-01', end_date: '2027-03-25' },
    { ...tasks[1], id: 'next', display_order: 2, start_date: '2027-03-26', end_date: '2027-04-20' },
  ]
  const font = fontkit.create(await readFile(new URL('../assets/fonts/NotoSansJP-Regular.ttf', import.meta.url)))
  const encode = (text: string) => [...text].map(char => font.glyphForCodePoint(char.codePointAt(0) ?? 0).id.toString(16).padStart(4, '0')).join('')
  for (const hidden of [false, true]) {
    const bytes = await renderSchedulePdf({ project: { name: '日付表示', client_name: null, project_number: null }, versionName: '検証', tasks: consecutive,
      settings: { ...config, startDate: '2027-03-01', endDate: '2027-04-20', taskIds: consecutive.map(task => task.id), collapsedPhaseIds: ['parent'] },
      appearance: { ...DEFAULT_BAR_PREFERENCES, defaults: { ...DEFAULT_BAR_PREFERENCES.defaults, showDates: true }, tasks: hidden ? { next: { showDates: false } } : {} } })
    const contents = (await PDFDocument.load(bytes)).getPage(0).node.Contents()
    assert.ok(contents instanceof PDFArray)
    const operators = Buffer.from(decodePDFRawStream(contents.lookup(0, PDFRawStream)).decode()).toString().toLowerCase()
    assert.equal(operators.includes(`<${encode('3/25-26')}>`), !hidden)
    assert.ok(operators.includes(`<${encode('3/1')}>`))
    assert.equal(operators.includes(`<${encode('4/20')}>`), !hidden)
  }
})

test('collapsed child tasks fit on one PDF page while expanded tasks paginate', async () => {
  const children = Array.from({ length: 40 }, (_, i) => ({ ...tasks[1], id: `child-${i}`, display_order: i }))
  const all = [tasks[0], ...children]
  const bytes = await renderSchedulePdf({ project: { name: '設備工事', client_name: null, project_number: null }, versionName: '現在', tasks: all,
    settings: { ...config, taskIds: all.map(t => t.id), collapsedPhaseIds: ['parent'] }, appearance: DEFAULT_BAR_PREFERENCES })
  assert.equal((await PDFDocument.load(bytes)).getPageCount(), 1)
})

test('PDF separator blanks take row space only for visible selected anchors', async () => {
  const many = Array.from({ length: 17 }, (_, i) => ({ ...tasks[1], id: `row-${i}`, parent_task_id: null, display_order: i }))
  const settings = { ...config, taskIds: many.map(t => t.id) }
  async function pageCount(taskId: string, showLine: boolean) {
    const bytes = await renderSchedulePdf({ project: { name: '設備工事', client_name: null, project_number: null }, versionName: '現在', tasks: many, settings,
      appearance: { ...DEFAULT_BAR_PREFERENCES, separators: [{ id: 'space', taskId, position: 'before', showLine }] } })
    return (await PDFDocument.load(bytes)).getPageCount()
  }
  assert.equal(await pageCount('row-1', true), 2)
  assert.equal(await pageCount('row-1', false), 2)
  assert.equal(await pageCount('unavailable', true), 1)
})

test('separator settings validate height and line switches and preserve presets', () => {
  const defaults = parsePdfSettings({ ...config, separatorHeight: undefined, separatorTopLine: undefined, separatorBottomLine: undefined })
  assert.equal(defaults.separatorHeight, 26)
  assert.equal(defaults.separatorTopLine, false)
  assert.equal(defaults.separatorBottomLine, true)
  for (const separatorHeight of [0, 3, 121, NaN, Infinity, '26']) assert.throws(() => parsePdfSettings({ ...config, separatorHeight }))
  for (const patch of [{ separatorTopLine: 'true' }, { separatorBottomLine: 1 }]) assert.throws(() => parsePdfSettings({ ...config, ...patch }))
  const preset = { id: 'spacers', name: '区切り', settings: { ...config, separatorHeight: 60, separatorTopLine: true, separatorBottomLine: false } }
  assert.deepEqual(readPdfPresets(JSON.parse(JSON.stringify([preset]))), [{ ...preset, settings: pdfPresetSettings(preset.settings) }])
})

test('PDF pagination accounts for custom separator heights', async () => {
  const many = Array.from({ length: 16 }, (_, i) => ({ ...tasks[1], id: `row-${i}`, parent_task_id: null, display_order: i }))
  for (const separatorHeight of [4, 26, 120]) {
    const bytes = await renderSchedulePdf({ project: { name: '設備工事', client_name: null, project_number: null }, versionName: '現在', tasks: many,
      settings: { ...config, taskIds: many.map(t => t.id), separatorHeight, separatorTopLine: true, separatorBottomLine: true },
      appearance: { ...DEFAULT_BAR_PREFERENCES, separators: [{ id: 'space', taskId: 'row-1', position: 'before', showLine: true }] } })
    assert.equal((await PDFDocument.load(bytes)).getPageCount(), separatorHeight === 120 ? 2 : 1)
  }
})

test('PDF columns keep the standard order after toggling and loading saved settings', () => {
  const scrambled = { ...config, columns: ['status', 'end_date', 'progress', 'name', 'start_date', 'wbs', 'name'] }
  const expected = ['wbs', 'name', 'start_date', 'end_date', 'progress', 'status']
  assert.deepEqual(parsePdfSettings(scrambled).columns, expected)
  assert.deepEqual(parsePdfSettings({ ...config, columns: ['name', 'end_date', 'wbs'] }).columns, ['wbs', 'name', 'end_date'])
  const presets = readPdfPresets([{ id: 'old', name: '保存済み', settings: scrambled }])
  assert.deepEqual(presets[0].settings.columns, expected)
})

test('alternating row colors default on, accept off and persist in presets', () => {
  assert.equal(parsePdfSettings({ ...config, alternatingRowColors: undefined }).alternatingRowColors, true)
  assert.equal(parsePdfSettings({ ...config, alternatingRowColors: false }).alternatingRowColors, false)
  assert.throws(() => parsePdfSettings({ ...config, alternatingRowColors: 'false' }))
  const preset = { id: 'plain', name: '背景色なし', settings: { ...config, alternatingRowColors: false } }
  assert.deepEqual(readPdfPresets(JSON.parse(JSON.stringify([preset]))), [{ ...preset, settings: pdfPresetSettings(preset.settings) }])
})

test('vertical grid lines stay above alternating row backgrounds on every PDF page', async () => {
  const rows = Array.from({ length: 40 }, (_, i) => ({ ...tasks[1], id: `grid-${i}`, parent_task_id: null, display_order: i }))
  const bytes = await renderSchedulePdf({ project: { name: '罫線の検証', client_name: null, project_number: null }, versionName: '検証', tasks: rows,
    settings: { ...config, taskIds: rows.map(task => task.id) }, appearance: DEFAULT_BAR_PREFERENCES })
  const doc = await PDFDocument.load(bytes)
  assert.ok(doc.getPageCount() > 1)
  for (const page of doc.getPages()) {
    const contents = page.node.Contents()
    assert.ok(contents instanceof PDFArray)
    const operators = Array.from({ length: contents.size() }, (_, i) =>
      Buffer.from(decodePDFRawStream(contents.lookup(i, PDFRawStream)).decode()).toString()).join('\n')
    const lastBackground = operators.lastIndexOf('0.96 0.97 0.99 rg')
    const firstGrid = operators.indexOf('0.85 0.88 0.92 RG')
    assert.ok(lastBackground >= 0, 'each page has alternating row backgrounds')
    assert.ok(firstGrid > lastBackground, 'grid lines are painted after row backgrounds')
  }
})

test('PDF titles use the separate schedule title and retain the project name', async () => {
  for (const title of ['週間工程表', '', null, undefined]) {
    const bytes = await renderSchedulePdf({ project: { name: '設備工事', client_name: null, project_number: null }, versionName: '現在', tasks,
      settings: { ...config, title }, appearance: DEFAULT_BAR_PREFERENCES })
    assert.equal((await PDFDocument.load(bytes)).getTitle(), title ? '週間工程表 - 設備工事 - 現在' : '設備工事 - 現在')
  }
})

test('PDF output titles are saved per preset and legacy presets stay untitled', () => {
  const preset = { id: 'weekly', name: '週間用', settings: { ...config, title: '週間工程表' } }
  assert.deepEqual(readPdfPresets(JSON.parse(JSON.stringify([preset]))), [{ ...preset, settings: pdfPresetSettings(preset.settings) }])
  assert.equal(parsePdfSettings({ ...config, title: undefined }).title, null)
  assert.throws(() => parsePdfSettings({ ...config, title: 'あ'.repeat(121) }))
})

test('PDF header text overrides persist, can be cleared, and fall back for legacy settings', () => {
  const project = { name: '元の名前', client_name: '元の会社', project_number: 'P-001' }
  assert.deepEqual(pdfHeaderTexts(project, config), { projectName: '元の名前', clientName: '元の会社', projectNumber: 'P-001' })
  const settings = parsePdfSettings({ ...config, projectName: '任意名', clientName: '別の会社', projectNumber: '変更番号' })
  const preset = { id: 'header', name: '表示文字', settings }
  assert.deepEqual(readPdfPresets(JSON.parse(JSON.stringify([preset]))), [{ ...preset, settings: pdfPresetSettings(preset.settings) }])
  assert.deepEqual(pdfHeaderTexts(project, settings), { projectName: '任意名', clientName: '別の会社', projectNumber: '変更番号' })
  assert.deepEqual(pdfHeaderTexts(project, { projectName: '', clientName: '', projectNumber: '' }), { projectName: '', clientName: '', projectNumber: '' })
  for (const key of ['projectName', 'clientName', 'projectNumber']) {
    for (const value of [42, null, 'あ'.repeat(121), '改行\n不可']) assert.throws(() => parsePdfSettings({ ...config, [key]: value }))
  }
})

test('PDF header lines strip legacy standard labels and preserve custom text', () => {
  const project = { name: '設備工事', client_name: '元の会社', project_number: '001' }
  for (const [clientText, projectNumberText] of [['クライアント：ACME', '工事番号：P-42'], ['Client: ACME', 'Project No.: P-42']]) {
    assert.deepEqual(pdfHeaderTexts(project, { clientText, projectNumberText }), {
      projectName: '設備工事', clientName: 'ACME', projectNumber: 'P-42',
    })
  }
  const settings = parsePdfSettings({ ...config, clientText: '発注者：株式会社サンプル', projectNumberText: '管理番号 ABC-123' })
  assert.deepEqual(pdfHeaderTexts(project, settings), { projectName: '設備工事', clientName: '発注者：株式会社サンプル', projectNumber: '管理番号 ABC-123' })
  const preset = { id: 'labels', name: '表示全文', settings }
  assert.deepEqual(readPdfPresets(JSON.parse(JSON.stringify([preset]))), [{ ...preset, settings: pdfPresetSettings(preset.settings) }])
  assert.equal(pdfHeaderTexts(project, { ...settings, clientText: '', projectNumberText: '' }).clientName, '')
  assert.equal(pdfHeaderTexts(project, { ...settings, clientText: '', projectNumberText: '' }).projectNumber, '')
  for (const key of ['clientText', 'projectNumberText']) {
    for (const value of [42, null, 'あ'.repeat(121), '改行\n不可']) assert.throws(() => parsePdfSettings({ ...config, [key]: value }))
  }
})

test('alphanumeric header codes use glyphs with embedded PDF width entries', async () => {
  const code = 'MES037'
  const bytes = await renderSchedulePdf({ project: { name: '設備工事', client_name: null, project_number: null }, versionName: '現在', tasks,
    settings: { ...config, projectNumberText: code }, appearance: DEFAULT_BAR_PREFERENCES })
  const doc = await PDFDocument.load(bytes)
  const contents = doc.getPage(0).node.Contents()
  assert.ok(contents instanceof PDFArray)
  const stream = contents.lookup(0, PDFRawStream)
  const operators = Buffer.from(decodePDFRawStream(stream).decode()).toString()
  const font = fontkit.create(await readFile(new URL('../assets/fonts/NotoSansJP-Regular.ttf', import.meta.url)))
  const encoded = [...code].map(char => font.glyphForCodePoint(char.codePointAt(0) ?? 0).id.toString(16).padStart(4, '0')).join('')
  assert.ok(operators.toLowerCase().includes(`<${encoded}>`), 'header must use the mapped glyphs whose widths are embedded')
})

test('PDF progress line selection survives presets and rejects invalid choices', () => {
  const preset = { id: 'lightning', name: 'イナヅマ線', settings: { ...config, showTodayLine: true, referenceLine: 'progress' as const } }
  assert.deepEqual(readPdfPresets(JSON.parse(JSON.stringify([preset]))), [{ ...preset, settings: pdfPresetSettings(preset.settings) }])
  assert.throws(() => parsePdfSettings({ ...config, referenceLine: 'invalid' }))
})

test('progress lines render with variable separator heights, pagination and collapsed rows', async () => {
  const children = Array.from({ length: 40 }, (_, i) => ({ ...tasks[1], id: `p-${i}`, progress: i % 3 * 50, display_order: i }))
  const all = [tasks[0], ...children]
  for (const collapsedPhaseIds of [[], ['parent']]) {
    const bytes = await renderSchedulePdf({ project: { name: '設備工事', client_name: null, project_number: null }, versionName: '現在', tasks: all,
      settings: { ...config, showTodayLine: true, referenceLine: 'progress', taskIds: all.map(t => t.id), collapsedPhaseIds, separatorHeight: 60 },
      appearance: { ...DEFAULT_BAR_PREFERENCES, separators: [{ id: 's', taskId: 'parent', position: 'before', showLine: true }] } })
    const doc = await PDFDocument.load(bytes)
    assert.ok(collapsedPhaseIds.length ? doc.getPageCount() === 1 : doc.getPageCount() > 1)
  }
})

test('PDF elapsed time option validates presets and renders elapsed header row from appearance or PDF override', async () => {
  const preset = { id: 'elapsed', name: '経過付き', settings: { ...config, elapsedTime: { enabled: true, unit: 'week' as const, startDate: '2026-02-08' } } }
  assert.deepEqual(readPdfPresets(JSON.parse(JSON.stringify([preset]))), [{ ...preset, settings: pdfPresetSettings(preset.settings) }])
  for (const bad of [{ enabled: 'yes', unit: 'day', startDate: '2026-02-01' }, { enabled: true, unit: 'year', startDate: '2026-02-01' }, { enabled: true, unit: 'day', startDate: '2026-02-30' }, []]) {
    assert.throws(() => parsePdfSettings({ ...config, elapsedTime: bad }))
  }
  const bytes = await renderSchedulePdf({
    project: { name: '設備工事', client_name: null, project_number: null },
    versionName: '現在',
    tasks,
    settings: config,
    appearance: { ...DEFAULT_BAR_PREFERENCES, elapsedTime: { enabled: true, unit: 'week', startDate: '2026-02-08' } },
  })
  const doc = await PDFDocument.load(bytes)
  const contents = doc.getPage(0).node.Contents()
  assert.ok(contents instanceof PDFArray)
  const stream = contents.lookup(0, PDFRawStream)
  const operators = Buffer.from(decodePDFRawStream(stream).decode()).toString()
  const font = fontkit.create(await readFile(new URL('../assets/fonts/NotoSansJP-Regular.ttf', import.meta.url)))
  const encode = (text: string) => [...text].map(char => font.glyphForCodePoint(char.codePointAt(0) ?? 0).id.toString(16).padStart(4, '0')).join('')
  assert.ok(operators.toLowerCase().includes(`<${encode('-1週')}>`))
  assert.ok(operators.toLowerCase().includes(`<${encode('1週')}>`))
})

test('PDF renders every line pattern and end cap combination without error', async () => {
  for (const linePattern of ['solid', 'wavy', 'dotted', 'dashed'] as const) {
    for (const lineEndCap of ['none', 'arrow', 'dot', 'bar'] as const) {
      const bytes = await renderSchedulePdf({
        project: { name: '設備工事', client_name: null, project_number: null },
        versionName: '現在',
        tasks,
        settings: config,
        appearance: { ...DEFAULT_BAR_PREFERENCES, defaults: { color: '#4f56c8', style: 'line', linePattern, lineEndCap } },
      })
      const doc = await PDFDocument.load(bytes)
      assert.equal(doc.getPageCount(), 1)
    }
  }
})

test('PDF inherits Gantt line styles and ignores legacy PDF overrides', async () => {
  const todayLine = { color: '#0070c0', style: 'dashed' as const, showDate: false }
  const preset = { id: 'today-custom', name: '日付線カスタム', settings: { ...config, showTodayLine: true, todayLine } }
  assert.deepEqual(readPdfPresets(JSON.parse(JSON.stringify([preset]))), [{ ...preset, settings: pdfPresetSettings(preset.settings) }])
  for (const bad of [
    null,
    [],
    { color: 'red', style: 'solid', showDate: true },
    { color: '#0070c0', style: 'wavy', showDate: true },
    { color: '#0070c0', style: 'solid', showDate: 'yes' },
  ]) {
    assert.throws(() => parsePdfSettings({ ...config, todayLine: bad }))
  }

  const todayIso = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Tokyo' })
  const todayIndex = dateDay(todayIso)
  const startDate = new Date((todayIndex - 1) * 86_400_000).toISOString().slice(0, 10)
  const endDate = new Date((todayIndex + 120) * 86_400_000).toISOString().slice(0, 10)
  const font = fontkit.create(await readFile(new URL('../assets/fonts/NotoSansJP-Regular.ttf', import.meta.url)))
  const encode = (text: string) => [...text].map(char => font.glyphForCodePoint(char.codePointAt(0) ?? 0).id.toString(16).padStart(4, '0')).join('')
  const todayLabel = todayIso.slice(5).replace('-', '/')

  const renderOps = async (override: { color: string; style: 'solid' | 'dashed' | 'dotted' | 'dashdot'; showDate: boolean }) => {
    const bytes = await renderSchedulePdf({
      project: { name: '設備工事', client_name: null, project_number: null },
      versionName: '現在',
      tasks,
      settings: { ...config, startDate, endDate, showTodayLine: true, todayLine: { color: '#ff0000', style: 'solid', showDate: !override.showDate } },
      appearance: { ...DEFAULT_BAR_PREFERENCES, todayLine: override },
    })
    const doc = await PDFDocument.load(bytes)
    const contents = doc.getPage(0).node.Contents()
    assert.ok(contents instanceof PDFArray)
    const stream = contents.lookup(0, PDFRawStream)
    return Buffer.from(decodePDFRawStream(stream).decode()).toString()
  }

  const withDate = await renderOps({ color: '#0070c0', style: 'dashed', showDate: true })
  assert.ok(withDate.includes('[5 3] 0 d'), 'dashed today line must emit PDF dash pattern')
  assert.ok(withDate.toLowerCase().includes(`<${encode(todayLabel)}>`), 'today label must render when showDate is true')

  const withoutDate = await renderOps({ color: '#0070c0', style: 'dashdot', showDate: false })
  assert.ok(withoutDate.includes('[8 3 1.5 3] 0 d'), 'dashdot today line must emit PDF dash pattern')
  const labelCount = (operators: string) => operators.toLowerCase().split(`<${encode(todayLabel)}>`).length - 1
  assert.equal(labelCount(withDate), labelCount(withoutDate) + 1, 'showDate adds exactly one date label, even when today is also a calendar tick')
})

test('PDF locale option validates settings and renders English labels when locale is en', async () => {
  assert.equal(parsePdfSettings(config).locale, undefined)
  assert.equal(parsePdfSettings({ ...config, locale: 'en' }).locale, 'en')
  assert.throws(() => parsePdfSettings({ ...config, locale: 'fr' }))

  const project = { name: 'Plant Upgrade', client_name: 'ACME', project_number: 'P-42' }
  assert.deepEqual(pdfHeaderTexts(project, {}), {
    projectName: 'Plant Upgrade',
    clientName: 'ACME',
    projectNumber: 'P-42',
  })

  const bytes = await renderSchedulePdf({
    project,
    versionName: 'Current Schedule (Unsaved)',
    tasks,
    settings: {
      ...config,
      locale: 'en',
      columns: ['name', 'progress', 'status'],
      elapsedTime: { enabled: true, unit: 'week', startDate: '2026-02-08' },
    },
    appearance: DEFAULT_BAR_PREFERENCES,
  })
  const doc = await PDFDocument.load(bytes)
  const contents = doc.getPage(0).node.Contents()
  assert.ok(contents instanceof PDFArray)
  const stream = contents.lookup(0, PDFRawStream)
  const operators = Buffer.from(decodePDFRawStream(stream).decode()).toString().toLowerCase()
  const font = fontkit.create(await readFile(new URL('../assets/fonts/NotoSansJP-Regular.ttf', import.meta.url)))
  const encode = (text: string) => [...text].map(char => font.glyphForCodePoint(char.codePointAt(0) ?? 0).id.toString(16).padStart(4, '0')).join('')
  for (const expected of ['P-42　ACME', 'Task Name', 'Progress', 'Status', 'In Progress', '-1w', '1w']) {
    assert.ok(operators.includes(`<${encode(expected)}>`), `English PDF must include "${expected}"`)
  }
})

test('PDF heading language persists independently from screen language and translates the timeline', async () => {
  const settings = parsePdfSettings({ ...config, locale: 'ja', headingLocale: 'en', title: '工事工程表', startDate: '2026-01-01', endDate: '2026-12-31', columns: ['name', 'start_date', 'end_date', 'status'] })
  assert.equal(settings.locale, 'ja')
  assert.equal(settings.headingLocale, 'en')
  assert.equal(readPdfPresets(JSON.parse(JSON.stringify([{ id: 'english', name: '英語見出し', settings }])))[0].settings.headingLocale, 'en')
  assert.equal(parsePdfSettings(config).headingLocale, undefined)
  for (const bad of ['fr', null, true, 1]) assert.throws(() => parsePdfSettings({ ...config, headingLocale: bad }))
  const project = { name: '設備工事', client_name: 'ACME', project_number: 'P-42' }
  assert.equal(pdfHeaderTexts(project, settings).clientName, 'ACME')
  assert.equal(pdfHeaderTexts(project, { ...settings, clientText: '客先指定' }).clientName, '客先指定')
  const bytes = await renderSchedulePdf({ project, versionName: '現在', tasks, settings, appearance: DEFAULT_BAR_PREFERENCES })
  const doc = await PDFDocument.load(bytes)
  const contents = doc.getPage(0).node.Contents()
  assert.ok(contents instanceof PDFArray)
  const operators = Buffer.from(decodePDFRawStream(contents.lookup(0, PDFRawStream)).decode()).toString().toLowerCase()
  const font = fontkit.create(await readFile(new URL('../assets/fonts/NotoSansJP-Regular.ttf', import.meta.url)))
  const encode = (text: string) => [...text].map(char => font.glyphForCodePoint(char.codePointAt(0) ?? 0).id.toString(16).padStart(4, '0')).join('')
  for (const text of ['Task Name', 'Start Date', 'End Date', 'Status', 'Jan', '工事工程表', '子工程', '進行中']) assert.ok(operators.includes(`<${encode(text)}>`), `PDF must include ${text}`)
  for (const text of ['タスク名', '2026年']) assert.ok(!operators.includes(`<${encode(text)}>`), `PDF must omit Japanese heading ${text}`)
})

test('PDF calendarStyle validates presets and renders weekend shading, weekdays, and boundaries', async () => {
  const calendarStyle = {
    weekStartsOn: 1 as const,
    showWeekdays: true,
    shadedWeekdays: [0, 3, 6],
    shadeHolidays: true,
    customHolidays: ['2026-02-10'],
    customWorkdays: [],
    shadeInWeekView: true,
    shadeInMonthView: false,
    emphasizeBoundaries: true,
    shadePattern: 'cross' as const,
    satColor: '#93c5fd',
    sunColor: '#fca5a5',
    weekdayColor: '#94a3b8',
  }
  const { shadeInMonthView: omittedMonth, ...legacyCalendar } = calendarStyle
  assert.equal(omittedMonth, false)
  assert.equal(parsePdfSettings({ ...config, calendarStyle: legacyCalendar }).calendarStyle?.shadeInMonthView, false)
  assert.equal(parsePdfSettings({ ...config, calendarStyle: { ...calendarStyle, shadeInMonthView: true } }).calendarStyle?.shadeInMonthView, true)
  const preset = { id: 'cal-style', name: 'カレンダー設定', settings: { ...config, calendarStyle } }
  assert.deepEqual(readPdfPresets(JSON.parse(JSON.stringify([preset]))), [{ ...preset, settings: pdfPresetSettings(preset.settings) }])
  for (const bad of [
    null,
    [],
    { ...calendarStyle, shadedWeekdays: [7] },
    { ...calendarStyle, customHolidays: ['2026-02-30'] },
    { ...calendarStyle, shadeInWeekView: 'yes' },
    { ...calendarStyle, shadeInMonthView: 'yes' },
    { ...calendarStyle, shadePattern: 'zigzag' },
    { ...calendarStyle, satColor: 'blue' },
  ]) {
    assert.throws(() => parsePdfSettings({ ...config, calendarStyle: bad }))
  }

  const font = fontkit.create(await readFile(new URL('../assets/fonts/NotoSansJP-Regular.ttf', import.meta.url)))
  const encode = (text: string) => [...text].map(char => font.glyphForCodePoint(char.codePointAt(0) ?? 0).id.toString(16).padStart(4, '0')).join('')

  // Render every shading pattern without error
  for (const shadePattern of ['solid', 'diagonal', 'cross', 'dots'] as const) {
    const bytes = await renderSchedulePdf({
      project: { name: '設備工事', client_name: null, project_number: null },
      versionName: '現在',
      tasks,
      settings: { ...config, calendarStyle: { ...calendarStyle, shadePattern: 'solid' } },
      appearance: { ...DEFAULT_BAR_PREFERENCES, calendarStyle: { ...calendarStyle, shadePattern } },
    })
    const doc = await PDFDocument.load(bytes)
    assert.equal(doc.getPageCount(), 1)
  }

  // Day-scale range (28 days on A4 landscape -> dayWidth > 14pt) renders weekday labels when showWeekdays is true
  const withWeekdays = await renderSchedulePdf({
    project: { name: '設備工事', client_name: null, project_number: null },
    versionName: '現在',
    tasks,
    settings: { ...config, calendarStyle: { ...calendarStyle, showWeekdays: false } },
    appearance: { ...DEFAULT_BAR_PREFERENCES, calendarStyle },
  })
  const docWith = await PDFDocument.load(withWeekdays)
  const contentsWith = docWith.getPage(0).node.Contents()
  assert.ok(contentsWith instanceof PDFArray)
  const opsWith = Buffer.from(decodePDFRawStream(contentsWith.lookup(0, PDFRawStream)).decode()).toString().toLowerCase()
  assert.ok(opsWith.includes(`<${encode('土')}>`), 'day-scale PDF must render weekday label when showWeekdays is true')

  const withoutWeekdays = await renderSchedulePdf({
    project: { name: '設備工事', client_name: null, project_number: null },
    versionName: '現在',
    tasks,
    settings: { ...config, calendarStyle },
    appearance: { ...DEFAULT_BAR_PREFERENCES, calendarStyle: { ...calendarStyle, showWeekdays: false, shadedWeekdays: [], shadeHolidays: false, customHolidays: [] } },
  })
  const docWithout = await PDFDocument.load(withoutWeekdays)
  const contentsWithout = docWithout.getPage(0).node.Contents()
  assert.ok(contentsWithout instanceof PDFArray)
  const opsWithout = Buffer.from(decodePDFRawStream(contentsWithout.lookup(0, PDFRawStream)).decode()).toString().toLowerCase()
  assert.ok(!opsWithout.includes(`<${encode('土')}>`), 'weekday label must be omitted when showWeekdays is false')
})

test('PDF distinguishes light, outline and hatched bars while retaining progress fills', async () => {
  const operators: Record<string, string> = {}
  for (const barPattern of ['light', 'outline', 'striped'] as const) {
    const bytes = await renderSchedulePdf({ project: { name: 'Pattern', client_name: null, project_number: null }, versionName: 'Test', tasks,
      settings: { ...config, taskIds: ['child'], showTodayLine: false },
      appearance: { ...DEFAULT_BAR_PREFERENCES, tasks: { child: { style: 'standard', barPattern } } } })
    const contents = (await PDFDocument.load(bytes)).getPage(0).node.Contents()
    assert.ok(contents instanceof PDFArray)
    operators[barPattern] = Buffer.from(decodePDFRawStream(contents.lookup(0, PDFRawStream)).decode()).toString()
  }
  const fills = (value: string) => (value.match(/\nf\n/g) ?? []).length
  const segments = (value: string) => (value.match(/ l\n/g) ?? []).length
  assert.equal(fills(operators.light), fills(operators.outline) + 1)
  assert.ok(fills(operators.outline) > 0)
  assert.ok(segments(operators.striped) > segments(operators.light))
})

test('PDF export excludes side tasks by default and toggles all side tasks cleanly', () => {
  const mixed: PdfTask[] = [
    ...tasks,
    { id: 'side-1', is_side_task: true, name: '連絡メモ', parent_task_id: 'parent', display_order: 3, start_date: '2025-12-01', end_date: '2025-12-02', progress: 0, status: 'not_started' },
    { id: 'side-2', is_side_task: true, name: '確認メモ', parent_task_id: null, display_order: 4, start_date: null, end_date: null, progress: 0, status: 'not_started' },
  ]
  assert.deepEqual(defaultPdfTaskIds(mixed), ['parent', 'child', 'point'])
  assert.deepEqual(defaultPdfTaskIds(mixed, true), ['parent', 'child', 'point', 'side-1', 'side-2'])
  assert.deepEqual(defaultPdfDateRange(mixed), { startDate: '2026-01-01', endDate: '2026-03-31' })
  assert.deepEqual(defaultPdfDateRange(mixed, true), { startDate: '2025-12-01', endDate: '2026-03-31' })

  const partial = ['child']
  const included = toggleSideTaskSelection(mixed, partial, true)
  assert.deepEqual(included, ['child', 'side-1', 'side-2'])
  assert.deepEqual(toggleSideTaskSelection(mixed, included, false), ['child'])

  assert.equal(parsePdfSettings({ ...config, includeSideTasks: true }).includeSideTasks, true)
  assert.equal(parsePdfSettings({ ...config, includeSideTasks: false }).includeSideTasks, false)
  assert.throws(() => parsePdfSettings({ ...config, includeSideTasks: 'yes' }))
})

test('PDF progress line branches collapsed phases and active tasks while keeping future 0% and completed tasks on the today line', async () => {
  const todayIso = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Tokyo' })
  const todayIndex = dateDay(todayIso)
  const isoAt = (offset: number) => new Date((todayIndex + offset) * 86_400_000).toISOString().slice(0, 10)
  const sampleTasks: PdfTask[] = [
    { id: 'phase', name: '親工程', parent_task_id: null, display_order: 0, start_date: isoAt(10), end_date: isoAt(29), progress: 0, status: 'in_progress' },
    { id: 'active', name: '前倒し子工程', parent_task_id: 'phase', display_order: 1, start_date: isoAt(10), end_date: isoAt(29), progress: 50, status: 'in_progress' },
    { id: 'future0', name: '未来未着手', parent_task_id: null, display_order: 2, start_date: isoAt(10), end_date: isoAt(29), progress: 0, status: 'not_started' },
    { id: 'done', name: '完了済み', parent_task_id: null, display_order: 3, start_date: isoAt(-15), end_date: isoAt(-5), progress: 100, status: 'completed' },
  ]
  const countGreenLineSegments = async (subset: PdfTask[], collapsedPhaseIds: string[]) => {
    const bytes = await renderSchedulePdf({
      project: { name: 'イナヅマ線', client_name: null, project_number: null },
      versionName: '現在',
      tasks: subset,
      settings: {
        ...config,
        startDate: isoAt(-20),
        endDate: isoAt(40),
        showTodayLine: true,
        referenceLine: 'progress',
        taskIds: subset.map(task => task.id),
        collapsedPhaseIds,
      },
      appearance: { ...DEFAULT_BAR_PREFERENCES, todayLine: { color: '#00ff00', style: 'solid', showDate: false, mode: 'progress' } },
    })
    const contents = (await PDFDocument.load(bytes)).getPage(0).node.Contents()
    assert.ok(contents instanceof PDFArray)
    const operators = Buffer.from(decodePDFRawStream(contents.lookup(0, PDFRawStream)).decode()).toString()
    return operators.split('\n').filter(line => line.includes(' l') && operators.includes('0 1 0 RG')).length
      ? operators.split('\n').reduce((count, line, idx, lines) => {
        if (!line.endsWith(' l')) return count
        for (let k = idx - 1; k >= 0; k--) {
          if (lines[k].endsWith(' RG')) return lines[k] === '0 1 0 RG' ? count + 1 : count
        }
        return count
      }, 0)
      : 0
  }

  assert.equal(await countGreenLineSegments(sampleTasks.slice(2), []), 1)
  assert.equal(await countGreenLineSegments(sampleTasks, ['phase']), 3)
  assert.equal(await countGreenLineSegments(sampleTasks, []), 4)
})

test('timeline printing is opt-in and includes the independent label in the PDF', async () => {
  const font = fontkit.create(await readFile(new URL('../assets/fonts/NotoSansJP-Regular.ttf', import.meta.url)))
  const label = '契約期限'
  const name = '全体工程'
  const encode = (value: string) => [...value].map(char => font.glyphForCodePoint(char.codePointAt(0) ?? 0).id.toString(16).padStart(4, '0')).join('')
  for (const showTimeline of [false, true]) {
    const settings = parsePdfSettings({ ...config, showTimeline })
    const bytes = await renderSchedulePdf({ project: { name: '検証', client_name: null, project_number: null }, versionName: '検証', tasks,
      settings, appearance: { ...DEFAULT_BAR_PREFERENCES, timelines: [{ id: 'summary', name, items: [{
        id: 'date', label, shape: 'line', color: '#007788', labelColor: '#ff00ff', start: '2026-02-14', end: '2026-02-14', size: 12, memo: '',
      }] }] } })
    const contents = (await PDFDocument.load(bytes)).getPage(0).node.Contents()
    assert.ok(contents instanceof PDFArray)
    const operators = Buffer.from(decodePDFRawStream(contents.lookup(0, PDFRawStream)).decode()).toString().toLowerCase()
    assert.equal(operators.includes(`<${encode(label)}> tj`), showTimeline)
    assert.equal(operators.includes('1 0 1 rg'), showTimeline)
    assert.equal(operators.includes(`<${encode(name)}> tj`), showTimeline)
    const internalColumn = [...operators.matchAll(/188 ([\d.]+) m\s+188 ([\d.]+) l/g)]
    assert.equal(internalColumn.length, showTimeline ? 2 : 1)
    if (showTimeline) assert.ok(Number(internalColumn[0][2]) > Number(internalColumn[1][1]))
  }
})
