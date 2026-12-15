export type GanttShortcutAction =
  | 'insert-below'
  | 'insert-above'
  | 'indent'
  | 'outdent'
  | 'toggle-completed-tasks'
  | 'toggle-side-tasks'
  | 'toggle-assigned-tasks'

export interface GanttShortcutKeyEvent {
  key: string
  code?: string
  ctrlKey: boolean
  metaKey: boolean
  shiftKey: boolean
  altKey: boolean
  isComposing?: boolean
}

export function isMacPlatform(info?: { userAgentDataPlatform?: string; platform?: string; userAgent?: string }): boolean {
  const value = info
    ? (info.userAgentDataPlatform || info.platform || info.userAgent || '')
    : (typeof navigator === 'undefined'
        ? ''
        : ((navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform
          || navigator.platform
          || navigator.userAgent
          || ''))
  return /mac|iphone|ipad|ipod/i.test(value)
}

export function formatAltShiftShortcut(letter: string, mac: boolean): string {
  const upper = letter.toUpperCase()
  return mac ? `⌥⇧${upper}` : `Alt+Shift+${upper}`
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
    if (event.code === 'KeyC' || event.key.toLowerCase() === 'c') return 'toggle-completed-tasks'
    if (event.code === 'KeyS' || event.key.toLowerCase() === 's') return 'toggle-side-tasks'
    if (event.code === 'KeyA' || event.key.toLowerCase() === 'a') return 'toggle-assigned-tasks'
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
