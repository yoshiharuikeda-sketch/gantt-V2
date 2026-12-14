export function columnContentWidth(cells: HTMLElement[]): number {
  let width = 40
  for (const cell of cells) {
    const parent = cell.parentElement
    if (!parent) continue
    const probe = cell.cloneNode(true) as HTMLElement
    probe.querySelectorAll('input,textarea,[role="separator"]').forEach(element => element.remove())
    Object.assign(probe.style, { position: 'fixed', left: '-100000px', top: '0', visibility: 'hidden', width: 'max-content', minWidth: '0', maxWidth: 'none', height: 'auto', whiteSpace: 'pre' })
    // Keep the actual font, indentation and icons while removing width and wrapping constraints.
    for (const element of probe.querySelectorAll<HTMLElement>('span,div,button')) {
      element.style.whiteSpace = 'pre'
      element.style.maxWidth = 'none'
      element.style.webkitLineClamp = 'unset'
      if (element.classList.contains('w-full')) element.style.width = 'max-content'
    }
    parent.appendChild(probe)
    try { width = Math.max(width, probe.scrollWidth + 2) }
    finally { probe.remove() }
  }
  return Math.ceil(width)
}
