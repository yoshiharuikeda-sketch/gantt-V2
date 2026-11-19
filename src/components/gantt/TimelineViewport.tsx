'use client'

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode, type RefObject } from 'react'

type Viewport = { left: number; right: number; gaps?: { left: number; right: number }[] }
const TimelineViewportContext = createContext<Viewport | undefined>(undefined)

export function TimelineViewportProvider({ scrollRef, gaps, children }: { scrollRef: RefObject<HTMLDivElement | null>; gaps?: { left: number; right: number }[]; children: ReactNode }) {
  const [viewport, setViewport] = useState<Viewport>()
  useEffect(() => {
    const element = scrollRef.current
    if (!element) return
    let frame: number | null = null
    const schedule = () => {
      if (frame !== null) return
      frame = requestAnimationFrame(() => {
        frame = null
        const left = element.scrollLeft, right = left + element.clientWidth
        setViewport(previous => previous?.left === left && previous.right === right ? previous : { left, right })
      })
    }
    const observer = new ResizeObserver(schedule)
    observer.observe(element)
    element.addEventListener('scroll', schedule, { passive: true })
    schedule()
    return () => {
      observer.disconnect()
      element.removeEventListener('scroll', schedule)
      if (frame !== null) cancelAnimationFrame(frame)
    }
  }, [scrollRef])
  const value = useMemo(() => viewport ? { ...viewport, gaps } : undefined, [viewport, gaps])
  return <TimelineViewportContext.Provider value={value}>{children}</TimelineViewportContext.Provider>
}

export function useTimelineViewport() { return useContext(TimelineViewportContext) }
