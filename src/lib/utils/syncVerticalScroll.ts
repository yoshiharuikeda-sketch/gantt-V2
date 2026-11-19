type ScrollViewport = Pick<HTMLElement, 'scrollTop' | 'scrollHeight' | 'clientHeight'>

export function syncVerticalScroll(left: ScrollViewport, right: ScrollViewport, requestedTop: number) {
  const limit = Math.max(0, Math.min(left.scrollHeight - left.clientHeight, right.scrollHeight - right.clientHeight))
  const top = Math.max(0, Math.min(requestedTop, limit))
  if (left.scrollTop !== top) left.scrollTop = top
  if (right.scrollTop !== top) right.scrollTop = top
}
