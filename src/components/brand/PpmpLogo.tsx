import { cn } from '@/lib/utils'

export function PpmpMark({
  className,
  variant = 'auto',
}: {
  className?: string
  variant?: 'auto' | 'light' | 'dark'
}) {
  const badgeClass =
    variant === 'dark'
      ? 'fill-[#232e42] stroke-[#3d4c66] stroke-[1.5]'
      : variant === 'light'
        ? 'fill-[#202b3c]'
        : 'fill-[#202b3c] dark:fill-[#232e42] dark:stroke-[#3d4c66] dark:stroke-[1.5]'
  const masterBarClass =
    variant === 'dark' ? 'fill-[#f1f5f9]' : 'fill-white dark:fill-[#f1f5f9]'
  const subBarClass =
    variant === 'dark' ? 'fill-[#7c82ff]' : 'fill-[#666ddd] dark:fill-[#7c82ff]'
  const sideBarClass =
    variant === 'dark' ? 'fill-[#2fb3bc]' : 'fill-[#008c95] dark:fill-[#2fb3bc]'
  const lineClass =
    variant === 'dark' ? 'stroke-[#f8fafc]' : 'stroke-white dark:stroke-[#f8fafc]'

  return (
    <svg
      viewBox="0 0 64 64"
      className={cn('shrink-0', className)}
      aria-hidden="true"
    >
      <rect x="2" y="2" width="60" height="60" rx="14" className={badgeClass} />
      <rect x="10" y="16" width="44" height="8" rx="2.5" className={masterBarClass} />
      <rect x="17" y="29" width="29" height="8" rx="2.5" className={subBarClass} />
      <rect x="26" y="42" width="26" height="6.5" rx="2.5" className={sideBarClass} />
      <polyline
        points="23,9 23,24 39,42 39,55"
        fill="none"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={lineClass}
      />
    </svg>
  )
}

export function PpmpLogo({
  className,
  markClassName,
  showSubtitle = false,
  variant = 'auto',
}: {
  className?: string
  markClassName?: string
  showSubtitle?: boolean
  variant?: 'auto' | 'light' | 'dark'
}) {
  const titleClass =
    variant === 'dark'
      ? 'text-[#e7edf7]'
      : variant === 'light'
        ? 'text-[#202b3c]'
        : 'text-[#202b3c] dark:text-[#e7edf7]'
  const subtitleClass =
    variant === 'dark'
      ? 'text-[#a7b3c6]'
      : variant === 'light'
        ? 'text-[#59677c]'
        : 'text-[#59677c] dark:text-[#a7b3c6]'

  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <PpmpMark className={cn('size-8', markClassName)} variant={variant} />
      <span className="flex flex-col leading-none">
        <span className={cn('font-bold tracking-wide', titleClass)}>PPMP</span>
        {showSubtitle && (
          <span className={cn('mt-1 text-[11px] font-medium tracking-tight', subtitleClass)}>
            Integrate follow-ups and overall schedule
          </span>
        )}
      </span>
    </span>
  )
}
