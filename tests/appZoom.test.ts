import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runInNewContext } from 'node:vm'
import { APP_ZOOM_INIT_SCRIPT, readAppZoom, stepAppZoom, toLayoutPixels, toLayoutRect, getLayoutViewport } from '../src/lib/utils/appZoom.ts'

test('saved zoom rejects corrupt values and zoom controls stop at their limits', () => {
  for (const value of [null, '', 'NaN', '0', '-50', '9999', '101']) assert.equal(readAppZoom(value), 100)
  assert.equal(readAppZoom('125'), 125)
  assert.equal(stepAppZoom(100, 1), 110)
  assert.equal(stepAppZoom(100, -1), 90)
  assert.equal(stepAppZoom(50, -1), 50)
  assert.equal(stepAppZoom(200, 1), 200)
})

test('initial paint restores zoom and tolerates unavailable browser storage', () => {
  for (const saved of ['50', '125', '200', 'broken', null]) {
    const styles = new Map<string, string>()
    runInNewContext(APP_ZOOM_INIT_SCRIPT, {
      localStorage: { getItem: () => saved },
      document: { documentElement: { style: { setProperty: (key: string, value: string) => styles.set(key, value) } } },
    })
    assert.equal(styles.get('--app-zoom'), String(readAppZoom(saved) / 100))
  }
  assert.doesNotThrow(() => runInNewContext(APP_ZOOM_INIT_SCRIPT, { localStorage: { getItem: () => { throw new Error('blocked') } } }))
})

test('drag distances, popup anchors and viewport bounds use the same layout coordinates at every zoom', () => {
  const previousDocument = Object.getOwnPropertyDescriptor(globalThis, 'document')
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  try {
    for (const scale of [0.5, 0.67, 1, 1.25, 2]) {
      Object.defineProperty(globalThis, 'document', { configurable: true, value: { documentElement: { style: { getPropertyValue: () => String(scale) } } } })
      Object.defineProperty(globalThis, 'window', { configurable: true, value: { innerWidth: 1200, innerHeight: 800 } })
      assert.equal(toLayoutPixels(80 * scale), 80)
      assert.deepEqual(toLayoutRect({ left: 100 * scale, top: 40 * scale, right: 300 * scale, bottom: 80 * scale }),
        { left: 100, top: 40, right: 300, bottom: 80, width: 200, height: 40 })
      assert.deepEqual(getLayoutViewport(), { width: 1200 / scale, height: 800 / scale })
    }
  } finally {
    if (previousDocument) Object.defineProperty(globalThis, 'document', previousDocument)
    else Reflect.deleteProperty(globalThis, 'document')
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow)
    else Reflect.deleteProperty(globalThis, 'window')
  }
})
