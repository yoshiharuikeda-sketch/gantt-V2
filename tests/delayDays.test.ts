import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseDelayDays, formatDelayDays, taskDelayOffset, isDelayDays } from '../src/lib/utils/delayDays.ts'
import { buildEmptyTaskPaste } from '../src/lib/utils/taskClipboard.ts'

test('signed whole days distinguish unreported from on schedule', () => {
  for (const [input, expected] of [['+3', 3], ['-2', -2], ['0', 0], ['', null], ['  ', null]] as const) {
    assert.equal(parseDelayDays(input), expected)
  }
  for (const value of ['1.5', '1e2', '2days', '--2', '2147483648']) assert.equal(parseDelayDays(value), undefined)
  for (const value of [NaN, Infinity, 1.5, '2', undefined]) assert.equal(isDelayDays(value), false)
  assert.equal(formatDelayDays(3), '+3')
  assert.equal(formatDelayDays(-2), '-2')
  assert.equal(formatDelayDays(0), '0')
  assert.equal(formatDelayDays(null), '')
})

test('delay line is relative to today and does not use planned dates or progress', () => {
  assert.equal(taskDelayOffset({ delay_days: 3 }), -3)
  assert.equal(taskDelayOffset({ delay_days: -2 }), 2)
  assert.equal(taskDelayOffset({ delay_days: 0 }), 0)
  assert.equal(taskDelayOffset({ delay_days: null }), null)
  assert.equal(taskDelayOffset({}), null)
})

test('row paste keeps negative, zero and unreported values distinct', () => {
  const rows = buildEmptyTaskPaste('Early\t-2\nOn time\t0\nUnreported\t', 'p', null, 0, ['name', 'delay_days'])
  assert.deepEqual(rows.map(row => row.delay_days), [-2, 0, null])
})
