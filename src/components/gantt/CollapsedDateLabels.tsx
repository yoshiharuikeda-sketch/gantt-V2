'use client'

import { toLayoutPixels } from '@/lib/utils/appZoom'
import { useLayoutEffect, useRef } from 'react'
import { placeJoinedDates } from '@/lib/utils/collapsedBarDates'

export type CollapsedDateLabel = { text: string; x: number; top: number; lane: number; align: 'left' | 'right' | 'center' }

export function CollapsedDateLabels({ labels }: { labels: CollapsedDateLabel[] }) {
  const container = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const elements = Array.from(container.current?.children ?? [])
    const measured = labels.map((label, index) => {
      const width = toLayoutPixels(elements[index]?.getBoundingClientRect().width ?? 0)
      return { width, lane: label.lane, joined: label.align === 'center', x: label.align === 'right' ? label.x - width : label.x }
    })
    const positions = placeJoinedDates(measured)
    elements.forEach((element, index) => {
      if (element instanceof HTMLElement) {
        element.style.left = `${positions[index]}px`
        element.style.transform = 'none'
      }
    })
  }, [labels])
  return <div ref={container} className="pointer-events-none absolute inset-0 text-[9px] leading-[10px] text-foreground">
    {labels.map((label, index) => <span key={index} className="absolute whitespace-nowrap" style={{ left: label.x, top: label.top,
      transform: label.align === 'center' ? 'translateX(-50%)' : label.align === 'right' ? 'translateX(-100%)' : undefined }}>{label.text}</span>)}
  </div>
}
