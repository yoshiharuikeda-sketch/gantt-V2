import { CheckIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

export function CheckboxBox({
  checked,
  className,
}: {
  checked: boolean
  className?: string
}) {
  return (
    <span
      aria-hidden="true"
      data-slot="checkbox-box"
      className={cn(
        'flex size-4 shrink-0 items-center justify-center rounded-[4px] border transition-colors',
        checked
          ? 'border-indigo-600 bg-indigo-600 text-white'
          : 'border-slate-300 bg-background dark:border-slate-600',
        className,
      )}
    >
      {checked && <CheckIcon className="size-3 stroke-[2.5]" />}
    </span>
  )
}
