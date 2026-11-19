import { test } from 'node:test'
import assert from 'node:assert/strict'
import { syncVerticalScroll } from '../src/lib/utils/syncVerticalScroll.ts'

test('scrolling from either pane keeps the same task row offset in both panes', () => {
  const left = { scrollTop: 120, scrollHeight: 1200, clientHeight: 500 }
  const right = { scrollTop: 0, scrollHeight: 1600, clientHeight: 540 }
  syncVerticalScroll(left, right, left.scrollTop)
  assert.equal(right.scrollTop, 120)
  right.scrollTop = 320
  syncVerticalScroll(left, right, right.scrollTop)
  assert.equal(left.scrollTop, 320)
  syncVerticalScroll(left, right, 40)
  assert.equal(left.scrollTop, 40)
  assert.equal(right.scrollTop, 40)
})

test('repeated downward scrolling cannot move timeline past an already stopped task panel', () => {
  const left = { scrollTop: 700, scrollHeight: 1200, clientHeight: 500 }
  const right = { scrollTop: 700, scrollHeight: 1600, clientHeight: 540 }
  for (let i = 0; i < 10; i++) {
    syncVerticalScroll(left, right, right.scrollTop + 200)
    assert.equal(left.scrollTop, 700)
    assert.equal(right.scrollTop, 700)
  }
  syncVerticalScroll(left, right, -100)
  assert.equal(left.scrollTop, 0)
  assert.equal(right.scrollTop, 0)
})

test('short content and a shorter timeline viewport retain a shared reachable position', () => {
  const left = { scrollTop: 500, scrollHeight: 1800, clientHeight: 500 }
  const right = { scrollTop: 0, scrollHeight: 1200, clientHeight: 540 }
  syncVerticalScroll(left, right, 1000)
  assert.equal(left.scrollTop, 660)
  assert.equal(right.scrollTop, 660)
  left.scrollHeight = 300
  syncVerticalScroll(left, right, 660)
  assert.equal(left.scrollTop, 0)
  assert.equal(right.scrollTop, 0)
})
