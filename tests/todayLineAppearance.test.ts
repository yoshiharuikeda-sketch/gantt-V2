import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  readTodayLineAppearance,
  resolvePdfTodayLine,
  todayLineDashArray,
  todayLinePdfDash,
  formatTodayLineDate,
  isDarkHexColor,
  DEFAULT_TODAY_LINE,
  DEFAULT_PDF_TODAY_LINE,
  validTodayLineStyle,
} from '../src/lib/utils/todayLineAppearance.ts'
import { readBarPreferences } from '../src/lib/utils/barAppearance.ts'

test('today line colors and each line type survive saved project preferences', () => {
  for (const style of ['solid', 'dashed', 'dotted', 'dashdot'] as const) {
    const todayLine = { color: '#ff0000', style }
    const preferences = readBarPreferences(JSON.parse(JSON.stringify({ todayLine, tasks: { task: { color: '#123456' } } })))
    assert.deepEqual(preferences.todayLine, todayLine)
    assert.equal(preferences.tasks.task.color, '#123456')
  }
})

test('invalid saved colors and styles fall back independently and old settings stay compatible', () => {
  assert.deepEqual(readTodayLineAppearance(null), DEFAULT_TODAY_LINE)
  assert.deepEqual(readTodayLineAppearance({ color: 'red', style: 'dashdot' }), { ...DEFAULT_TODAY_LINE, style: 'dashdot' })
  assert.deepEqual(readTodayLineAppearance({ color: '#abcdef', style: '__proto__' }), { color: '#abcdef', style: 'solid' })
  assert.equal(validTodayLineStyle('toString'), false)
  assert.equal(readBarPreferences({ tasks: {} }).todayLine, undefined)
})

test('solid, dashed, dotted and chain lines render with distinct dash patterns', () => {
  assert.equal(todayLineDashArray('solid'), undefined)
  assert.equal(todayLineDashArray('dashed'), '6 4')
  assert.equal(todayLineDashArray('dotted'), '1 5')
  assert.equal(todayLineDashArray('dashdot'), '10 4 1 4')
  assert.deepEqual(todayLinePdfDash('solid'), {})
  assert.deepEqual(todayLinePdfDash('dashed'), { dashArray: [5, 3] })
  assert.deepEqual(todayLinePdfDash('dotted'), { dashArray: [0.6, 3], roundCap: true })
  assert.deepEqual(todayLinePdfDash('dashdot'), { dashArray: [8, 3, 1.5, 3] })
})

test('progress line and showDate choices survive preferences while invalid values are ignored', () => {
  const todayLine = { ...DEFAULT_TODAY_LINE, mode: 'progress' as const, showDate: true }
  assert.deepEqual(readBarPreferences({ todayLine }).todayLine, todayLine)
  assert.equal(readBarPreferences({ todayLine: { ...DEFAULT_TODAY_LINE, showDate: false } }).todayLine?.showDate, false)
  assert.equal(readTodayLineAppearance({ mode: 'broken', showDate: 'yes' }).mode, undefined)
  assert.equal(readTodayLineAppearance({ mode: 'broken', showDate: 'yes' }).showDate, undefined)
})

test('PDF today line resolution inherits Gantt appearance and respects PDF overrides and legacy defaults', () => {
  assert.deepEqual(resolvePdfTodayLine(undefined, undefined), DEFAULT_PDF_TODAY_LINE)
  assert.deepEqual(
    resolvePdfTodayLine(undefined, { color: '#0070c0', style: 'dashed', showDate: false }),
    { color: '#0070c0', style: 'dashed', showDate: false },
  )
  assert.deepEqual(
    resolvePdfTodayLine(undefined, { color: '#0070c0', style: 'dotted' }),
    { color: '#0070c0', style: 'dotted', showDate: true },
  )
  assert.deepEqual(
    resolvePdfTodayLine(
      { color: '#ff0000', style: 'dashdot', showDate: true },
      { color: '#0070c0', style: 'dashed', showDate: false },
    ),
    { color: '#ff0000', style: 'dashdot', showDate: true },
  )
})

test('today date label formatting and color contrast helper behave consistently', () => {
  assert.equal(formatTodayLineDate('2026-12-05'), '12/05')
  assert.equal(isDarkHexColor('#002060'), true)
  assert.equal(isDarkHexColor('#ffff00'), false)
})
