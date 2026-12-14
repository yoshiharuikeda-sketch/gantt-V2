import { test } from 'node:test'
import assert from 'node:assert/strict'
import { resolveGanttShortcutAction } from '../src/lib/utils/ganttKeyboardShortcuts.ts'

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

test('IME composition suppresses gantt shortcuts', () => {
  assert.equal(resolveGanttShortcutAction({ ...baseEvent, key: 'Enter', metaKey: true, isComposing: true }), null)
  assert.equal(resolveGanttShortcutAction({ ...baseEvent, key: 'Process', metaKey: true }), null)
})
