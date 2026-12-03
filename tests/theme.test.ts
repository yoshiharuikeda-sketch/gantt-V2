import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readThemePreference, resolveTheme, THEME_INIT_SCRIPT, THEME_STORAGE_KEY } from '../src/lib/utils/theme.ts'
import { runInNewContext } from 'node:vm'

test('saved light and dark choices override the device while unset choices follow it', () => {
  for (const prefersDark of [true, false]) {
    assert.equal(resolveTheme('light', prefersDark), 'light')
    assert.equal(resolveTheme('dark', prefersDark), 'dark')
    assert.equal(resolveTheme('system', prefersDark), prefersDark ? 'dark' : 'light')
  }
  for (const value of [null, undefined, '', 'unknown', {}, 'system']) assert.equal(readThemePreference(value), 'system')
})

test('the initial script respects stored choices and still works when storage is unavailable', () => {
  for (const preference of ['light', 'dark', 'system', 'invalid', null, 'denied']) {
    for (const prefersDark of [true, false]) {
      const style: { colorScheme?: string } = {}
      let dark = false
      runInNewContext(THEME_INIT_SCRIPT, {
        localStorage: { getItem: (key: string) => {
          assert.equal(key, THEME_STORAGE_KEY)
          if (preference === 'denied') throw new Error('Denied')
          return preference
        } },
        matchMedia: () => ({ matches: prefersDark }),
        document: { documentElement: { style, classList: { toggle: (name: string, enabled: boolean) => {
          assert.equal(name, 'dark'); dark = enabled
        } } } },
      })
      const expected = resolveTheme(readThemePreference(preference), prefersDark)
      assert.equal(style.colorScheme, expected)
      assert.equal(dark, expected === 'dark')
    }
  }
})
