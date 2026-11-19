import test from 'node:test'
import assert from 'node:assert/strict'
import { companyPasteValues } from '../src/lib/utils/companyClipboard.ts'

test('company paste preserves blank rows and normalizes spreadsheet line endings', () => {
  assert.deepEqual(companyPasteValues('A社\r\n\r\nB社\r\n', 1), ['A社', '', 'B社'])
  assert.deepEqual(companyPasteValues('A社\n\n', 1), ['A社', ''])
})
test('one company or clear fills the selected range', () => {
  assert.deepEqual(companyPasteValues('A社', 3), ['A社', 'A社', 'A社'])
  assert.deepEqual(companyPasteValues('', 2), ['', ''])
})
test('multi column paste is rejected before saving', () => {
  assert.throws(() => companyPasteValues('田中\tA社\n佐藤\tB社', 2), /会社の列だけ/)
})
