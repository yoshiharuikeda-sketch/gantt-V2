'use client'

import { useLayoutEffect, useRef, useState } from 'react'

export function useWbsColumnWidth(numbers: Iterable<string>) {
  const length = Array.from(numbers).reduce((maximum, number) => Math.max(maximum, number.length), 1)
  const probe = useRef<HTMLSpanElement>(null)
  const [width, setWidth] = useState(36)
  useLayoutEffect(() => {
    const element = probe.current
    if (!element) return
    // Tabular digits are at least as wide as the separators; measure in layout pixels, independent of app zoom.
    const measure = () => setWidth(Math.max(36, element.scrollWidth + 16))
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [length])
  return { width, probe, probeText: '0'.repeat(length) }
}
