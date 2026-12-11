export function BarDates({ start, end, width, top, left = 0, singleDate = false }: {
  start: string; end: string; width: number; top: number; left?: number; singleDate?: boolean
}) {
  const narrow = width < 64
  return <div className="pointer-events-none absolute text-[9px] leading-[10px] text-foreground" style={{ left, top, width }}>
    {singleDate ? <span className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap">{start.slice(5).replace('-', '/')}</span> : <>
    <span className="absolute left-0 whitespace-nowrap" style={{ transform: narrow ? 'translateX(-100%)' : undefined }}>{start.slice(5).replace('-', '/')}</span>
    <span className="absolute right-0 whitespace-nowrap" style={{ transform: narrow ? 'translateX(100%)' : undefined }}>{end.slice(5).replace('-', '/')}</span>
    </>}
  </div>
}
