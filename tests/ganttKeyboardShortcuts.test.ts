import { test } from 'node:test'
import assert from 'node:assert/strict'
import { formatAltShiftShortcut, isMacPlatform, resolveGanttShortcutAction } from '../src/lib/utils/ganttKeyboardShortcuts.ts'

const baseEvent = {
  key: '',
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  isComposing: false,
}

test('Cmd/Ctrl+Enter inserts below and Cmd/Ctrl+Shift+Enter inserts above', () => {
  assert.equal(resolveGanttShortcutAction({ ...baseEvent, key: 'Enter', metaKey: true }), 'insert-below')
  assert.equal(resolveGanttShortcutAction({ ...baseEvent, key: 'Enter', ctrlKey: true }), 'insert-below')
  assert.equal(resolveGanttShortcutAction({ ...baseEvent, key: 'Enter', metaKey: true, shiftKey: true }), 'insert-above')
  assert.equal(resolveGanttShortcutAction({ ...baseEvent, key: 'Enter', ctrlKey: true, shiftKey: true }), 'insert-above')
  assert.equal(resolveGanttShortcutAction({ ...baseEvent, key: 'Enter' }), null)
  assert.equal(resolveGanttShortcutAction({ ...baseEvent, key: 'Enter', metaKey: true, altKey: true }), null)
})

test('Option/Alt+Shift+ArrowLeft outdents and Option/Alt+Shift+ArrowRight indents without colliding with plain or Cmd/Shift arrows', () => {
  assert.equal(resolveGanttShortcutAction({ ...baseEvent, key: 'ArrowRight', altKey: true, shiftKey: true }), 'indent')
  assert.equal(resolveGanttShortcutAction({ ...baseEvent, key: 'ArrowLeft', altKey: true, shiftKey: true }), 'outdent')
  assert.equal(resolveGanttShortcutAction({ ...baseEvent, key: 'ArrowRight', shiftKey: true }), null)
  assert.equal(resolveGanttShortcutAction({ ...baseEvent, key: 'ArrowLeft', altKey: true }), null)
  assert.equal(resolveGanttShortcutAction({ ...baseEvent, key: 'ArrowRight', metaKey: true, shiftKey: true }), null)
  assert.equal(resolveGanttShortcutAction({ ...baseEvent, key: 'ArrowRight', altKey: true, shiftKey: true, ctrlKey: true }), null)
})

test('Option/Alt+Shift+C/S/A toggles display filter actions including macOS dead-key layouts via code', () => {
  assert.equal(resolveGanttShortcutAction({ ...baseEvent, key: 'C', altKey: true, shiftKey: true }), 'toggle-completed-tasks')
  assert.equal(resolveGanttShortcutAction({ ...baseEvent, key: 'Ç', code: 'KeyC', altKey: true, shiftKey: true }), 'toggle-completed-tasks')
  assert.equal(resolveGanttShortcutAction({ ...baseEvent, key: 'S', altKey: true, shiftKey: true }), 'toggle-side-tasks')
  assert.equal(resolveGanttShortcutAction({ ...baseEvent, key: 's', altKey: true, shiftKey: true }), 'toggle-side-tasks')
  assert.equal(resolveGanttShortcutAction({ ...baseEvent, key: 'Í', code: 'KeyS', altKey: true, shiftKey: true }), 'toggle-side-tasks')
  assert.equal(resolveGanttShortcutAction({ ...baseEvent, key: 'A', altKey: true, shiftKey: true }), 'toggle-assigned-tasks')
  assert.equal(resolveGanttShortcutAction({ ...baseEvent, key: 'Å', code: 'KeyA', altKey: true, shiftKey: true }), 'toggle-assigned-tasks')
  assert.equal(resolveGanttShortcutAction({ ...baseEvent, key: 's', altKey: true }), null)
  assert.equal(resolveGanttShortcutAction({ ...baseEvent, key: 'S', shiftKey: true }), null)
  assert.equal(resolveGanttShortcutAction({ ...baseEvent, key: 'S', metaKey: true, shiftKey: true }), null)
  assert.equal(resolveGanttShortcutAction({ ...baseEvent, key: 'S', altKey: true, shiftKey: true, ctrlKey: true }), null)
})

test('platform detection formats Mac and Windows shortcut labels distinctly', () => {
  assert.equal(isMacPlatform({ userAgentDataPlatform: 'macOS' }), true)
  assert.equal(isMacPlatform({ platform: 'MacIntel' }), true)
  assert.equal(isMacPlatform({ userAgentDataPlatform: 'Windows' }), false)
  assert.equal(isMacPlatform({ platform: 'Win32' }), false)
  assert.equal(formatAltShiftShortcut('C', true), '⌥⇧C')
  assert.equal(formatAltShiftShortcut('S', true), '⌥⇧S')
  assert.equal(formatAltShiftShortcut('A', true), '⌥⇧A')
  assert.equal(formatAltShiftShortcut('C', false), 'Alt+Shift+C')
  assert.equal(formatAltShiftShortcut('S', false), 'Alt+Shift+S')
  assert.equal(formatAltShiftShortcut('A', false), 'Alt+Shift+A')
})

test('IME composition suppresses gantt shortcuts', () => {
  assert.equal(resolveGanttShortcutAction({ ...baseEvent, key: 'Enter', metaKey: true, isComposing: true }), null)
  assert.equal(resolveGanttShortcutAction({ ...baseEvent, key: 'Process', metaKey: true }), null)
  assert.equal(resolveGanttShortcutAction({ ...baseEvent, key: 'S', code: 'KeyS', altKey: true, shiftKey: true, isComposing: true }), null)
})
