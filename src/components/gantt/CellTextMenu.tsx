'use client'

import { useState } from 'react'
import { Bold, Strikethrough, Eraser, ChevronDown, Check } from 'lucide-react'
import { useT } from '@/components/i18n/LocaleController'
import { BarColorPalette } from './BarColorPalette'
import { cellTextStyle, type CellTextStyles, type CellTextStyle, type FormattedCell } from '@/lib/utils/cellTextStyle'

export function CellTextMenu({ cells, styles, onChange }: {
  cells: FormattedCell[]; styles?: CellTextStyles; onChange: (patch: CellTextStyle | null) => void
}) {
  const t = useT()
  const [colorOpen, setColorOpen] = useState(false)
  const values = cells.map(cell => cellTextStyle(styles, cell))
  const state = (key: 'bold' | 'strike') => values.length && values.every(value => !!value[key]) ? true : values.some(value => !!value[key]) ? 'mixed' as const : false
  const color = values.length && values.every(value => value.color === values[0].color) ? values[0].color ?? null : null
  const itemClass = 'flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs hover:bg-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary disabled:opacity-40 disabled:cursor-not-allowed'
  return <div role="group" aria-label={t('セルの書式', 'Cell formatting')} className="border-t border-border pt-1 mt-1">
    <p className="px-3 py-1 text-[10px] text-muted-foreground">{t(`セルの書式（${cells.length}セル）`, `Cell formatting (${cells.length} cells)`)}</p>
    <button type="button" className={itemClass} disabled={!cells.length} aria-expanded={colorOpen} onClick={() => setColorOpen(open => !open)}>
      <span aria-hidden="true" className="w-3.5 text-center font-semibold leading-none" style={{ borderBottom: `3px solid ${color ?? 'currentColor'}` }}>A</span>
      <span className="flex-1">{t('文字色', 'Text color')}</span><ChevronDown className="size-3" />
    </button>
    {colorOpen && <div className="px-3 py-2"><BarColorPalette label={t('セルの文字色', 'Cell text color')} color={color} onChange={color => onChange({ color })} /></div>}
    <button type="button" className={itemClass} disabled={!cells.length} aria-pressed={state('bold')} onClick={() => onChange({ bold: state('bold') !== true })}>
      <Bold className="size-3.5" /><span className="flex-1">{t('太字', 'Bold')}</span>{state('bold') === true ? <Check className="size-3" /> : state('bold') === 'mixed' ? <span>{t('混在', 'Mixed')}</span> : null}
    </button>
    <button type="button" className={itemClass} disabled={!cells.length} aria-pressed={state('strike')} onClick={() => onChange({ strike: state('strike') !== true })}>
      <Strikethrough className="size-3.5" /><span className="flex-1">{t('取り消し線', 'Strikethrough')}</span>{state('strike') === true ? <Check className="size-3" /> : state('strike') === 'mixed' ? <span>{t('混在', 'Mixed')}</span> : null}
    </button>
    <button type="button" className={itemClass} disabled={!values.some(value => Object.keys(value).length)} onClick={() => onChange(null)}>
      <Eraser className="size-3.5" /><span>{t('書式をリセット', 'Reset formatting')}</span>
    </button>
  </div>
}
