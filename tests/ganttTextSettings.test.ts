import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_GANTT_TEXT_SETTINGS, readGanttTextSettings, formatTaskPanelDate, TASK_PANEL_DATE_STYLES } from '../src/lib/utils/ganttTextSettings.ts'

test('legacy text preferences retain sizes and gain safe panel defaults', () => {
  assert.deepEqual(readGanttTextSettings('{"panel":14,"chart":10}'), { ...DEFAULT_GANTT_TEXT_SETTINGS, panel: 14, chart: 10 })
  for (const saved of [null, 'broken', '[]', '{"panel":99,"chart":"14","panelFont":"url(test)","panelDateStyle":"bad"}']) {
    assert.deepEqual(readGanttTextSettings(saved), DEFAULT_GANTT_TEXT_SETTINGS)
  }
  const settings = { panel: 13, chart: 11, panelFont: 'serif', panelDateStyle: 'M月d日' }
  assert.deepEqual(readGanttTextSettings(JSON.stringify(settings)), settings)
})

test('task panel date formats preserve the calendar date without changing stored values', () => {
  const results = ['26/12/09', '2026/12/09', '2026-12-09', '12/09', '12/9', '12月9日']
  TASK_PANEL_DATE_STYLES.forEach((style, index) => assert.equal(formatTaskPanelDate('2026-12-09', style), results[index]))
  assert.equal(formatTaskPanelDate('2028-02-29'), '28/02/29')
  for (const value of [null, undefined, '', '2026-02-29', '2026-13-01', 'invalid']) assert.equal(formatTaskPanelDate(value), '-')
})
