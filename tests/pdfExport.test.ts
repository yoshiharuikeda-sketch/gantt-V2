import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PDFDocument, PDFArray, PDFRawStream, decodePDFRawStream } from 'pdf-lib'
import { readFile } from 'node:fs/promises'
import fontkit from '@pdf-lib/fontkit'
import { parsePdfSettings, pdfHeaderTexts, pdfTodayLineOffset, dateDay, clippedTaskRange, selectedPdfRows, readPdfPresets, taskDateRange, type PdfTask, type PdfExportSettings } from '../src/lib/pdf/exportSettings.ts'
import { renderSchedulePdf } from '../src/lib/pdf/renderSchedulePdf.ts'
import { DEFAULT_BAR_PREFERENCES } from '../src/lib/utils/barAppearance.ts'

const tasks: PdfTask[] = [
  { id: 'parent', name: '親工程', parent_task_id: null, display_order: 0, start_date: '2026-01-01', end_date: '2026-03-31', progress: 0, status: 'not_started' },
  { id: 'child', name: '子工程', parent_task_id: 'parent', display_order: 1, start_date: '2026-01-20', end_date: '2026-02-10', progress: 50, status: 'in_progress' },
  { id: 'point', name: '完了確認', parent_task_id: 'parent', display_order: 2, start_date: '2026-02-10', end_date: '2026-02-10', progress: 100, status: 'completed' },
]
const config: PdfExportSettings = { title: null, sourceId: 'current', startDate: '2026-02-01', endDate: '2026-02-28', columns: ['name', 'progress'], taskIds: ['child', 'point'], paper: 'A4', orientation: 'landscape', showTodayLine: false, alternatingRowColors: true, collapsedPhaseIds: [], separatorHeight: 26, separatorTopLine: false, separatorBottomLine: true, logo: null }

test('PDF settings reject invalid dates, columns, empty selection and image input', () => {
  assert.equal(Number.isNaN(dateDay('2026-02-30')), true)
  for (const patch of [{ startDate: '2026-02-30' }, { endDate: '2025-12-31' }, { columns: ['__proto__'] }, { columns: ['status'] }, { taskIds: [] }, { taskIds: [42] }, { logo: 'https://example.com/logo.png' }, { logo: 'data:image/svg+xml;base64,YQ==' }, { paper: 'A0' }, { orientation: 'diagonal' }, { showTodayLine: 'true' }, { collapsedPhaseIds: [42] }]) {
    assert.throws(() => parsePdfSettings({ ...config, ...patch }))
  }
  assert.deepEqual(parsePdfSettings({ ...config, taskIds: ['child', 'child', 'point'] }).taskIds, config.taskIds)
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
  assert.deepEqual(readPdfPresets(JSON.parse(JSON.stringify([preset]))), [preset])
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

test('named presets preserve logo, source and task selections while damaged presets are ignored', () => {
  const preset = { id: 'saved', name: '月次報告', settings: { ...config, logo: 'data:image/png;base64,YQ==' } }
  assert.deepEqual(readPdfPresets(JSON.parse(JSON.stringify([preset]))), [preset])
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
  const preset = { id: 'portrait', name: '縦向き', settings: { ...config, orientation: 'portrait' } }
  assert.deepEqual(readPdfPresets(JSON.parse(JSON.stringify([preset]))), [preset])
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
  assert.deepEqual(readPdfPresets(JSON.parse(JSON.stringify([preset]))), [preset])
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
  assert.deepEqual(readPdfPresets(JSON.parse(JSON.stringify([preset]))), [preset])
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
  assert.deepEqual(readPdfPresets(JSON.parse(JSON.stringify([preset]))), [preset])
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
  assert.deepEqual(readPdfPresets(JSON.parse(JSON.stringify([preset]))), [preset])
  assert.equal(parsePdfSettings({ ...config, title: undefined }).title, null)
  assert.throws(() => parsePdfSettings({ ...config, title: 'あ'.repeat(121) }))
})

test('PDF header text overrides persist, can be cleared, and fall back for legacy settings', () => {
  const project = { name: '元の名前', client_name: '元の会社', project_number: 'P-001' }
  assert.deepEqual(pdfHeaderTexts(project, config), { projectName: '元の名前', clientName: 'クライアント：元の会社', projectNumber: '工事番号：P-001' })
  const settings = parsePdfSettings({ ...config, projectName: '任意名', clientName: '別の会社', projectNumber: '変更番号' })
  const preset = { id: 'header', name: '表示文字', settings }
  assert.deepEqual(readPdfPresets(JSON.parse(JSON.stringify([preset]))), [preset])
  assert.deepEqual(pdfHeaderTexts(project, settings), { projectName: '任意名', clientName: 'クライアント：別の会社', projectNumber: '工事番号：変更番号' })
  assert.deepEqual(pdfHeaderTexts(project, { projectName: '', clientName: '', projectNumber: '' }), { projectName: '', clientName: '', projectNumber: '' })
  for (const key of ['projectName', 'clientName', 'projectNumber']) {
    for (const value of [42, null, 'あ'.repeat(121), '改行\n不可']) assert.throws(() => parsePdfSettings({ ...config, [key]: value }))
  }
})

test('PDF header lines allow changing labels and preserve legacy preset display', () => {
  const project = { name: '設備工事', client_name: '元の会社', project_number: '001' }
  const settings = parsePdfSettings({ ...config, clientText: '発注者：株式会社サンプル', projectNumberText: '管理番号 ABC-123' })
  assert.deepEqual(pdfHeaderTexts(project, settings), { projectName: '設備工事', clientName: '発注者：株式会社サンプル', projectNumber: '管理番号 ABC-123' })
  const preset = { id: 'labels', name: '表示全文', settings }
  assert.deepEqual(readPdfPresets(JSON.parse(JSON.stringify([preset]))), [preset])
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
  const preset = { id: 'lightning', name: '稲妻線', settings: { ...config, showTodayLine: true, referenceLine: 'progress' } }
  assert.deepEqual(readPdfPresets(JSON.parse(JSON.stringify([preset]))), [preset])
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
  assert.deepEqual(readPdfPresets(JSON.parse(JSON.stringify([preset]))), [preset])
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
  for (const linePattern of ['solid', 'wavy', 'dotted', 'dashed', 'double'] as const) {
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
