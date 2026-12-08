import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runInNewContext } from 'node:vm'
import {
  DEFAULT_LOCALE,
  LOCALE_INIT_SCRIPT,
  LOCALE_STORAGE_KEY,
  intlLocale,
  isLocale,
  readLocale,
} from '../src/lib/i18n/locale.ts'
import {
  barStyleLabel,
  directoryColumnLabel,
  elapsedUnitLabel,
  ganttColumnLabel,
  labelAlignmentLabel,
  lineEndCapLabel,
  linePatternLabel,
  pdfColumnLabel,
  roleLabel,
  statusLabel,
  themeOptionLabel,
  todayLineStyleLabel,
} from '../src/lib/i18n/messages.ts'
import { createTimelineAxis } from '../src/lib/utils/timelineAxis.ts'
import { timelineColumns } from '../src/lib/utils/timelineColumns.ts'
import { elapsedHeaderCaption, elapsedPdfSpans, elapsedTimelineColumns, formatElapsedLabel } from '../src/lib/utils/elapsedTime.ts'

test('locale parsing validates ja/en and falls back safely to ja', () => {
  assert.equal(DEFAULT_LOCALE, 'ja')
  assert.equal(readLocale('en'), 'en')
  assert.equal(readLocale('ja'), 'ja')
  for (const invalid of [null, undefined, '', 'fr', 123, {}]) {
    assert.equal(readLocale(invalid), 'ja')
    assert.equal(isLocale(invalid), false)
  }
  assert.equal(isLocale('ja'), true)
  assert.equal(isLocale('en'), true)
  assert.equal(intlLocale('ja'), 'ja-JP')
  assert.equal(intlLocale('en'), 'en-US')
})

test('LOCALE_INIT_SCRIPT applies stored language and handles blocked storage', () => {
  for (const stored of ['en', 'ja', 'invalid', null, 'denied']) {
    const documentElement = { lang: '' }
    runInNewContext(LOCALE_INIT_SCRIPT, {
      localStorage: {
        getItem: (key: string) => {
          assert.equal(key, LOCALE_STORAGE_KEY)
          if (stored === 'denied') throw new Error('Denied')
          return stored
        },
      },
      document: { documentElement },
    })
    assert.equal(documentElement.lang, stored === 'en' ? 'en' : 'ja')
  }
})

test('shared message helpers return distinct localized labels for ja and en', () => {
  assert.equal(themeOptionLabel('light', 'ja'), 'ライト')
  assert.equal(themeOptionLabel('light', 'en'), 'Light')
  assert.equal(statusLabel('in_progress', 'ja'), '進行中')
  assert.equal(statusLabel('in_progress', 'en'), 'In Progress')
  assert.equal(roleLabel('limited_viewer', 'ja'), '限定閲覧者')
  assert.equal(roleLabel('limited_viewer', 'en'), 'Limited Viewer')
  assert.equal(barStyleLabel('line', 'en'), 'Line')
  assert.equal(linePatternLabel('dashed', 'en'), 'Dashed')
  assert.equal(lineEndCapLabel('arrow', 'en'), 'Arrow')
  assert.equal(labelAlignmentLabel('center', 'en'), 'Center')
  assert.equal(todayLineStyleLabel('dashdot', 'en'), 'Dash-Dot')
  assert.equal(elapsedUnitLabel('month', 'en'), 'Months')
  assert.equal(pdfColumnLabel('start_date', 'en'), 'Start Date')
  assert.equal(directoryColumnLabel('membership', 'en'), 'App Access')
  assert.equal(ganttColumnLabel('duration', 'en'), 'Duration')
})

test('timelineColumns and elapsedTime format headers in English when locale is en', () => {
  const axis = createTimelineAxis(new Date(2026, 0, 1), 60, 24, [])
  const jaMonths = timelineColumns(axis, 'month', 'ja')
  const enMonths = timelineColumns(axis, 'month', 'en')
  assert.equal(jaMonths[0].label, '1月')
  assert.equal(jaMonths[0].sublabel, '2026年')
  assert.equal(enMonths[0].label, 'Jan')
  assert.equal(enMonths[0].sublabel, '2026')

  const enDays = timelineColumns(axis, 'day', 'en')
  assert.equal(enDays[0].sublabel, 'Jan 2026')

  const settings = { enabled: true, unit: 'week' as const, startDate: '2026-01-08' }
  assert.equal(formatElapsedLabel(1, 'day', false, 'en'), '1d')
  assert.equal(formatElapsedLabel(2, 'week', false, 'en'), '2w')
  assert.equal(formatElapsedLabel(3, 'month', false, 'en'), '3mo')
  assert.equal(elapsedHeaderCaption(settings, 'en'), 'Elapsed (Weeks)')
  assert.equal(elapsedHeaderCaption(settings, 'ja'), '経過（週）')

  const cols = elapsedTimelineColumns(axis, settings, 'en')
  assert.ok(cols.some(c => c.fullLabel === '1w' && c.title.includes('(2026/01/08 - 2026/01/14)')))
  const pdfSpans = elapsedPdfSpans('2026-01-01', '2026-01-21', 20, settings, 'en')
  assert.ok(pdfSpans.some(s => s.label === '-1w'))
  assert.ok(pdfSpans.some(s => s.label === '1w'))
})
