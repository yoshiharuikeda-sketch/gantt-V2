export const MILESTONE_SHAPES = { diamond: 'ひし形', circle: '円', square: '四角', triangle: '三角' } as const
export const MILESTONE_SIZES = { small: '小', normal: '標準', large: '大' } as const
export type MilestoneShape = keyof typeof MILESTONE_SHAPES
export type MilestoneSize = keyof typeof MILESTONE_SIZES
export type MilestoneAppearance = { milestoneShape?: MilestoneShape; milestoneSize?: MilestoneSize }

export function validMilestoneShape(value: unknown): value is MilestoneShape {
  return typeof value === 'string' && Object.hasOwn(MILESTONE_SHAPES, value)
}
export function validMilestoneSize(value: unknown): value is MilestoneSize {
  return typeof value === 'string' && Object.hasOwn(MILESTONE_SIZES, value)
}
export function milestoneExtent(appearance: MilestoneAppearance, maximum = Infinity) {
  const size = { small: 10, normal: 14, large: 18 }[appearance.milestoneSize ?? 'normal']
  return Math.max(0, Math.min(size * Math.SQRT2, maximum))
}
