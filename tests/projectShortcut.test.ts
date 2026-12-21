import test from 'node:test'
import assert from 'node:assert/strict'
import { shortcutPath, shortcutContent, registrationReturn, driveFileId, isShortcutFilename, shortcutFilename } from '../src/lib/utils/projectShortcut.ts'

const id = '12345678-1234-1234-1234-123456789abc'
const path = '/projects/' + id
const state = JSON.stringify({ action: 'open', ids: ['file_1-2'] })

test('new shortcuts use .ppmp and old .gantt shortcuts remain readable', () => {
  for (const name of ['工程表', '工程表.gantt', '工程表.PPMP']) assert.equal(shortcutFilename(name), '工程表.ppmp')
  for (const name of ['工程表.ppmp', '工程表.PPMP', '工程表.gantt', '工程表.GANTT']) assert.equal(isShortcutFilename(name), true)
  for (const name of ['工程表.pdf', '工程表.ppmp.exe', null]) assert.equal(isShortcutFilename(name), false)
})

test('shortcuts resolve locally even with an untrusted URL', () => {
  assert.equal(shortcutPath(shortcutContent(id)), path)
  assert.equal(shortcutPath(JSON.stringify({ ...JSON.parse(shortcutContent(id)), url: 'https://example.org' })), path)
})

test('reject invalid versions, malformed files, oversized files and path injection', () => {
  for (const text of ['{', 'null', ' '.repeat(4096) + shortcutContent(id),
    shortcutContent(id).replace('":1', '":2'), shortcutContent(id).replace(id, '../admin')]) {
    assert.throws(() => shortcutPath(text))
  }
})

test('Drive only accepts a single open action', () => {
  assert.equal(driveFileId(state), 'file_1-2')
  for (const value of [null, '{', state.replace('open', 'create'), state.replace('file_1-2', '../'),
    JSON.stringify({ action: 'open', ids: ['a', 'b'] })]) assert.equal(driveFileId(value), null)
})

test('registration preserves shortcuts and invites without external redirects', () => {
  const drive = '/drive/open?' + new URLSearchParams({ state })
  for (const url of [drive, path, '/join/abc']) assert.equal(registrationReturn(url), url)
  for (const url of ['//example.org', '/projects/abc', '/drive/open?state=bad']) assert.equal(registrationReturn(url), '/')
})
