type DateBar = { startDate: string; endDate: string; lane: number; x: number; width: number; showDates: boolean }

export function placeJoinedDates(labels: { x: number; width: number; lane: number; joined: boolean }[], gap = 4) {
  const positions = labels.map(label => label.joined ? label.x - label.width / 2 : label.x)
  labels.forEach((label, index) => {
    if (!label.joined) return
    const obstacles = labels.flatMap((other, candidate) => candidate !== index && other.lane === label.lane
      ? [{ left: positions[candidate], right: positions[candidate] + other.width }] : [])
    const preferred = label.x - label.width / 2
    const candidates = [preferred, ...obstacles.flatMap(obstacle => [obstacle.left - gap - label.width, obstacle.right + gap])]
      .filter(left => left >= 0 && obstacles.every(obstacle => left + label.width + gap <= obstacle.left || left >= obstacle.right + gap))
      .sort((a, b) => Math.abs(a - preferred) - Math.abs(b - preferred))
    positions[index] = candidates[0] ?? label.x - label.width
  })
  return positions
}

export function shortBarDate(iso: string) {
  return `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`
}

export function collapsedBarDateLabels(bars: DateBar[]) {
  const labels: { start?: string; end?: string; join?: string }[] = bars.map(bar => bar.showDates
    ? { start: shortBarDate(bar.startDate), end: shortBarDate(bar.endDate) } : {})
  bars.forEach((bar, index) => {
    const nextIndex = bars.findIndex((next, candidate) => candidate > index && next.lane === bar.lane)
    const next = bars[nextIndex]
    if (!next || !bar.showDates || !next.showDates) return
    const consecutive = Date.parse(next.startDate) - Date.parse(bar.endDate) === 86_400_000
    if (!consecutive || Math.abs(next.x - bar.x - bar.width) > 1) return
    const sameYear = bar.endDate.slice(0, 4) === next.startDate.slice(0, 4)
    const sameMonth = sameYear && bar.endDate.slice(5, 7) === next.startDate.slice(5, 7)
    labels[index].join = sameMonth
      ? `${shortBarDate(bar.endDate)}-${Number(next.startDate.slice(8, 10))}`
      : sameYear ? `${shortBarDate(bar.endDate)}-${shortBarDate(next.startDate)}`
        : `${bar.endDate.slice(0, 4)}/${shortBarDate(bar.endDate)}-${next.startDate.slice(0, 4)}/${shortBarDate(next.startDate)}`
    delete labels[index].end
    delete labels[nextIndex].start
  })
  return labels
}
