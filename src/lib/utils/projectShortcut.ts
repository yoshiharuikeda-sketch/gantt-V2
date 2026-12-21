export const shortcutMime = 'application/vnd.gantt-v2.shortcut+json'
export const shortcutExtension = '.ppmp'
export const shortcutAccept = '.ppmp,.gantt'
export const maxShortcutBytes = 4096
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i

export function isShortcutFilename(name: unknown): name is string {
  return typeof name === 'string' && /\.(?:ppmp|gantt)$/i.test(name)
}

export function shortcutFilename(name: string): string {
  return name.replace(/\.(?:ppmp|gantt)$/i, '') + shortcutExtension
}

export function shortcutContent(projectId: string) {
  if (!uuid.test(projectId)) throw new Error('Invalid project ID')
  return JSON.stringify({ format: 'gantt', version: 1, projectId })
}

export function shortcutPath(text: string): string {
  if (text.length > maxShortcutBytes) throw new Error('Oversized shortcut')
  const data = JSON.parse(text)
  if (data?.format !== 'gantt' || data.version !== 1 ||
      typeof data.projectId !== 'string' || !uuid.test(data.projectId)) {
    throw new Error('Invalid shortcut')
  }
  return '/projects/' + data.projectId
}

export function driveFileId(state: string | null): string | null {
  try {
    const data = JSON.parse(state || '')
    if (data?.action !== 'open' || !Array.isArray(data.ids) || data.ids.length !== 1) return null
    const id = data.ids[0]
    return typeof id === 'string' && /^[\w-]{1,256}$/.test(id) ? id : null
  } catch {
    return null
  }
}

export function registrationReturn(next: string | null) {
  if (!next) return '/'
  if (next.startsWith('/join/')) return next
  if (next.startsWith('/projects/') && uuid.test(next.slice(10))) return next
  if (next.startsWith('/drive/open?') && driveFileId(new URLSearchParams(next.split('?')[1]).get('state'))) return next
  return '/'
}
