export type PopupAnchor = { left: number; top: number; right: number; bottom: number }

export function placePopupAwayFromAnchor(anchor: PopupAnchor, popup: { width: number; height: number }, viewport: { width: number; height: number }) {
  const margin = 8, gap = 12
  const candidates = [
    { left: anchor.left, top: anchor.bottom + gap },
    { left: anchor.left, top: anchor.top - popup.height - gap },
    { left: anchor.right + gap, top: anchor.top },
    { left: anchor.left - popup.width - gap, top: anchor.top },
  ]
  return candidates.map((candidate, index) => {
    const left = Math.max(margin, Math.min(candidate.left, viewport.width - popup.width - margin))
    const top = Math.max(margin, Math.min(candidate.top, viewport.height - popup.height - margin))
    const overlap = Math.max(0, Math.min(left + popup.width, anchor.right) - Math.max(left, anchor.left))
      * Math.max(0, Math.min(top + popup.height, anchor.bottom) - Math.max(top, anchor.top))
    return { left, top, overlap, index }
  }).sort((a, b) => a.overlap - b.overlap || a.index - b.index)
    .map(({ left, top }) => ({ left, top }))[0]
}

export function clampPopupPosition(position: { left: number; top: number }, popup: { width: number; height: number }, viewport: { width: number; height: number }) {
  const margin = 8
  return {
    left: Math.max(margin, Math.min(position.left, viewport.width - popup.width - margin)),
    top: Math.max(margin, Math.min(position.top, viewport.height - popup.height - margin)),
  }
}
