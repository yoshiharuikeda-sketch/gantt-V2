import type { MilestoneShape } from '@/lib/utils/milestoneAppearance'

export function MilestoneGraphic({ shape = 'diamond', size, color }: { shape?: MilestoneShape; size: number; color: string }) {
  return <svg aria-hidden="true" data-milestone-shape={shape} width={size} height={size} viewBox="0 0 100 100" className="block overflow-visible" style={{ color }}>
    {shape === 'diamond' && <polygon points="50,0 100,50 50,100 0,50" fill="currentColor" />}
    {shape === 'circle' && <circle cx="50" cy="50" r="50" fill="currentColor" />}
    {shape === 'square' && <rect width="100" height="100" fill="currentColor" />}
    {shape === 'triangle' && <polygon points="50,0 100,100 0,100" fill="currentColor" />}
  </svg>
}
