'use client'

import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@/components/ui/popover'
import { Button } from '@/components/ui/button'
import { BarColorPalette } from './BarColorPalette'
import { useT } from '@/components/i18n/LocaleController'

export function AppearanceColorPicker({ label, color, fallback, onChange, onReset, resetLabel, mixed = false }: {
  label: string; color: string | null; fallback: string; onChange: (color: string) => void
  onReset?: () => void; resetLabel?: string; mixed?: boolean
}) {
  const t = useT()
  const [open, setOpen] = useState(false)
  return <div className="flex min-w-0 items-center justify-between gap-3">
    <span className="text-xs">{label}</span>
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button type="button" variant="ghost" size="sm" aria-label={t(`${label}を選択`, `Choose ${label}`)} />}>
        <span aria-hidden="true" className="size-4 shrink-0 rounded border border-border" style={{ backgroundColor: color ?? fallback }} />
        <span className="text-xs text-muted-foreground">{mixed ? t('混在', 'Mixed') : color ?? resetLabel ?? t('標準色', 'Default')}</span>
        <ChevronDown aria-hidden="true" className="size-3" />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 max-w-[calc(calc(var(--app-vw)*100)-16px)]">
        <PopoverTitle className="text-xs">{label}</PopoverTitle>
        <BarColorPalette label={label} color={color} onChange={next => { onChange(next); setOpen(false) }} />
        {onReset && <Button type="button" variant="ghost" size="xs" onClick={() => { onReset(); setOpen(false) }}>{resetLabel ?? t('標準色', 'Default')}</Button>}
      </PopoverContent>
    </Popover>
  </div>
}
