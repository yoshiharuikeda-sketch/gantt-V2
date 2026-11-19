import type { TimelineAxis } from '@/lib/utils/timelineAxis'

export function FoldedBarMarks({ axis, x, width }: { axis: TimelineAxis; x: number; width: number }) {
  return <>{axis.folds.filter(fold => fold.x < x + width && fold.x + fold.width > x).map(fold => <span key={fold.range.start} aria-hidden="true"
    className="pointer-events-none absolute inset-y-0 z-[1] flex items-center justify-center overflow-hidden bg-background text-[9px] text-muted-foreground"
    style={{ left: Math.max(0, fold.x - x), width: Math.min(x + width, fold.x + fold.width) - Math.max(x, fold.x) }}>{'//'}</span>)}</>
}
