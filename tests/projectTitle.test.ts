import { test } from 'node:test'
import assert from 'node:assert/strict'
import { normalizeProjectTitle } from '../src/lib/utils/projectTitle.ts'

test('project titles trim whitespace and allow clearing without changing the project name', () => {
  for (const title of ['全体工程表', '週間工程表', '試運転工程表']) assert.equal(normalizeProjectTitle(` ${title} `), title)
  assert.equal(normalizeProjectTitle('  '), null)
  assert.equal(normalizeProjectTitle(null), null)
  assert.equal(normalizeProjectTitle('あ'.repeat(120)), 'あ'.repeat(120))
})

test('project titles reject non-text, overlong and multiline values', () => {
  for (const value of [42, {}, undefined, 'あ'.repeat(121), '週間\n工程表', '工程表\u0000']) assert.throws(() => normalizeProjectTitle(value))
})
