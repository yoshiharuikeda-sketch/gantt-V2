import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parsePdfSettings, pdfPresetSettings, readPdfPresets } from '../src/lib/pdf/exportSettings.ts'
import { loadPdfPresets, savePdfPresets } from '../src/lib/pdf/presetStorage.ts'

const settings = parsePdfSettings({ sourceId: 'saved-version', startDate: '2026-12-01', endDate: '2026-12-31',
  columns: ['name', 'start_date'], taskIds: ['task-1'], paper: 'A3', orientation: 'portrait', title: '月次報告', logo: null })

test('new and legacy presets ignore any saved export source while retaining the remaining settings', () => {
  const expected = pdfPresetSettings(settings)
  assert.equal(Object.hasOwn(expected, 'sourceId'), false)
  for (const sourceId of [undefined, 'current', 'deleted-version', null, 42]) {
    const [preset] = readPdfPresets([{ id: 'preset-1', name: '報告用', settings: { ...expected, sourceId }, taskNames: { 'task-1': '工程1' } }])
    assert.deepEqual(preset.settings, expected)
    assert.equal(Object.hasOwn(preset.settings, 'sourceId'), false)
    assert.deepEqual(preset.taskNames, { 'task-1': '工程1' })
  }
})

test('browser storage omits export sources on creation and rewriting legacy presets', () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const stored = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
  } })
  try {
    const preset = { id: 'preset-1', name: '報告用', settings }
    savePdfPresets('pdf-test', [preset])
    const persisted = JSON.parse(stored.get('pdf-test') ?? '[]')
    assert.equal(Object.hasOwn(persisted[0].settings, 'sourceId'), false)
    assert.equal(persisted[0].settings.paper, 'A3')
    assert.equal(persisted[0].settings.title, '月次報告')
    assert.equal(preset.settings.sourceId, 'saved-version')
    stored.set('pdf-test', JSON.stringify([preset]))
    savePdfPresets('pdf-test', loadPdfPresets('pdf-test'))
    assert.equal(Object.hasOwn(JSON.parse(stored.get('pdf-test') ?? '[]')[0].settings, 'sourceId'), false)
    assert.equal(loadPdfPresets('pdf-test')[0].settings.orientation, 'portrait')
  } finally {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  }
})

test('PDF generation still requires the currently chosen source separately from preset settings', () => {
  const saved = pdfPresetSettings(settings)
  assert.throws(() => parsePdfSettings(saved), /出力元/)
  for (const sourceId of ['current', 'another-version']) {
    assert.equal(parsePdfSettings({ ...saved, sourceId }).sourceId, sourceId)
  }
})
