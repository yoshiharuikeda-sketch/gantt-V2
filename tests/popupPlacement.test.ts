import { test } from 'node:test'
import assert from 'node:assert/strict'
import { clampPopupPosition, placePopupAwayFromAnchor } from '../src/lib/utils/popupPlacement.ts'

test('opens below the bar when there is room', () => {
  assert.deepEqual(placePopupAwayFromAnchor({ left: 500, right: 1000, top: 200, bottom: 224 }, { width: 304, height: 450 }, { width: 1440, height: 900 }), { left: 500, top: 236 })
})
test('opens above a bar near the bottom instead of covering it', () => {
  assert.deepEqual(placePopupAwayFromAnchor({ left: 500, right: 1300, top: 700, bottom: 724 }, { width: 304, height: 450 }, { width: 1440, height: 900 }), { left: 500, top: 238 })
})
test('uses the side when the popup does not fit above or below', () => {
  assert.deepEqual(placePopupAwayFromAnchor({ left: 500, right: 700, top: 350, bottom: 374 }, { width: 304, height: 600 }, { width: 1440, height: 800 }), { left: 712, top: 192 })
})
test('stays inside the viewport at the horizontal edge', () => {
  const position = placePopupAwayFromAnchor({ left: 1300, right: 1450, top: 100, bottom: 124 }, { width: 304, height: 450 }, { width: 1440, height: 900 })
  assert.equal(position.left, 1128)
  assert.equal(position.top, 136)
})
test('keeps the popup visible when avoiding overlap is impossible', () => {
  assert.deepEqual(placePopupAwayFromAnchor({ left: 0, right: 320, top: 230, bottom: 254 }, { width: 304, height: 464 }, { width: 320, height: 480 }), { left: 8, top: 8 })
})
test('clampPopupPosition keeps an existing position unchanged when still inside the viewport', () => {
  assert.deepEqual(clampPopupPosition({ left: 500, top: 236 }, { width: 304, height: 500 }, { width: 1440, height: 900 }), { left: 500, top: 236 })
  assert.deepEqual(clampPopupPosition({ left: 1200, top: 600 }, { width: 304, height: 500 }, { width: 1440, height: 900 }), { left: 1128, top: 392 })
})
