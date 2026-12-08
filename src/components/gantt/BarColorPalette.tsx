'use client'

import { useState } from 'react'
import { Check } from 'lucide-react'
import { useT } from '@/components/i18n/LocaleController'

const THEME_COLORS = [
  { ja: '無彩色', en: 'Neutral', shades: ['#ffffff', '#e5e5e5', '#b8b8b8', '#808080', '#404040', '#000000'] },
  { ja: '赤', en: 'Red', shades: ['#c83f49', '#f8dfe1', '#efb6bb', '#e1848c', '#962f37', '#641f25'] },
  { ja: 'オレンジ', en: 'Orange', shades: ['#ed7d31', '#fce4d6', '#f8cbad', '#f4b183', '#c55a11', '#833c0b'] },
  { ja: '黄', en: 'Yellow', shades: ['#ffc000', '#fff2cc', '#ffe699', '#ffd966', '#bf9000', '#7f6000'] },
  { ja: '黄緑', en: 'Yellow Green', shades: ['#70ad47', '#e2efda', '#c6e0b4', '#a9d18e', '#548235', '#375623'] },
  { ja: '緑', en: 'Green', shades: ['#00a060', '#d6f0e4', '#a3ddc4', '#66c69c', '#007848', '#005030'] },
  { ja: '青緑', en: 'Teal', shades: ['#008c95', '#d6eef0', '#a3d7db', '#66bbc0', '#006970', '#00464b'] },
  { ja: '青', en: 'Blue', shades: ['#4472c4', '#d9e2f3', '#b4c6e7', '#8eaadb', '#305496', '#203864'] },
  { ja: '紫', en: 'Purple', shades: ['#8064a2', '#e4dfec', '#ccc1da', '#b1a0c7', '#604a7b', '#403151'] },
  { ja: 'ピンク', en: 'Pink', shades: ['#d64587', '#f8dfea', '#efb6d0', '#e784b0', '#a13265', '#6b2244'] },
]
const STANDARD_COLORS = [
  { ja: '濃い赤', en: 'Dark Red', color: '#c00000' }, { ja: '赤', en: 'Red', color: '#ff0000' },
  { ja: 'オレンジ', en: 'Orange', color: '#ffc000' }, { ja: '黄', en: 'Yellow', color: '#ffff00' },
  { ja: '黄緑', en: 'Light Green', color: '#92d050' }, { ja: '緑', en: 'Green', color: '#00b050' },
  { ja: '水色', en: 'Light Blue', color: '#00b0f0' }, { ja: '青', en: 'Blue', color: '#0070c0' },
  { ja: '紺', en: 'Navy', color: '#002060' }, { ja: '紫', en: 'Purple', color: '#7030a0' },
]
const colors = [
  ...Array.from({ length: 6 }, (_, row) => THEME_COLORS.map(theme => ({ ja: `${theme.ja} ${row + 1}`, en: `${theme.en} ${row + 1}`, color: theme.shades[row] }))).flat(),
  ...STANDARD_COLORS,
]

export function BarColorPalette({ color, onChange, label }: { color: string | null; label?: string; onChange: (color: string) => void }) {
  const t = useT()
  const resolvedLabel = label ?? t('色パレット', 'Color palette')
  const selectedIndex = colors.findIndex(swatch => swatch.color === color?.toLowerCase())
  const [focusIndex, setFocusIndex] = useState(Math.max(0, selectedIndex))
  return <fieldset className="min-w-0 w-[254px] max-w-full space-y-2">
    <legend className="sr-only">{resolvedLabel}</legend>
    <div className="grid grid-cols-10 gap-1" onKeyDown={e => {
      const offset = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowDown' ? 10 : e.key === 'ArrowUp' ? -10 : 0
      if (!offset && e.key !== 'Home' && e.key !== 'End') return
      e.preventDefault()
      const next = e.key === 'Home' ? 0 : e.key === 'End' ? colors.length - 1 : Math.max(0, Math.min(colors.length - 1, focusIndex + offset))
      e.currentTarget.querySelectorAll<HTMLButtonElement>('button')[next]?.focus()
    }}>
      {colors.map((swatch, index) => {
        const selected = swatch.color === color?.toLowerCase()
        const swatchName = t(swatch.ja, swatch.en)
        const rgb = parseInt(swatch.color.slice(1), 16)
        const dark = ((rgb >> 16) * 299 + ((rgb >> 8) & 255) * 587 + (rgb & 255) * 114) < 150000
        return <button key={index} type="button" tabIndex={focusIndex === index ? 0 : -1}
          aria-label={`${swatchName} ${swatch.color}`} aria-pressed={selected} title={`${swatchName} ${swatch.color}`}
          className={`flex aspect-square min-w-0 items-center justify-center rounded-sm border border-slate-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 ${index >= 60 ? 'mt-2' : ''} ${selected ? 'ring-2 ring-indigo-600 ring-offset-1' : 'hover:ring-2 hover:ring-slate-400'}`}
          style={{ backgroundColor: swatch.color, color: dark ? '#ffffff' : '#0f172a' }}
          onFocus={() => setFocusIndex(index)} onClick={() => onChange(swatch.color)}>
          {selected && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
        </button>
      })}
    </div>
  </fieldset>
}
