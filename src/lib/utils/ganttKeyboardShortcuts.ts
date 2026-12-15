export type GanttShortcutAction =
  | 'insert-below'
  | 'insert-above'
  | 'indent'
  | 'outdent'
  | 'toggle-side-tasks'

export interface GanttShortcutKeyEvent {
  key: string
  code?: string
  ctrlKey: boolean
  metaKey: boolean
  shiftKey: boolean
  altKey: boolean
  isComposing?: boolean
}

export function resolveGanttShortcutAction(event: GanttShortcutKeyEvent): GanttShortcutAction | null {
  if (event.isComposing || event.key === 'Process') return null
  const isMod = event.ctrlKey || event.metaKey
  if (isMod && !event.altKey && event.key === 'Enter') {
    return event.shiftKey ? 'insert-above' : 'insert-below'
  }
  if (!isMod && event.altKey && event.shiftKey) {
    if (event.key === 'ArrowRight') return 'indent'
    if (event.key === 'ArrowLeft') return 'outdent'
    if (event.code === 'KeyS' || event.key.toLowerCase() === 's') return 'toggle-side-tasks'
  }
  return null
}

/**
 * Returns false when focus is inside an active form control or contentEditable,
 * except GanttLeftPanel's hidden clipboard/IME proxy input `[data-grid-clipboard]`.
 */
export function isGanttShortcutTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return true
  const editable = target.closest('input,textarea,select,[contenteditable="true"]')
  if (!editable) return true
  return target.matches('[data-grid-clipboard]')
}
