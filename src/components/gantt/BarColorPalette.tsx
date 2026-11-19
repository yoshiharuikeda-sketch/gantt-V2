'use client'

import { useState } from 'react'
import { Check } from 'lucide-react'

const THEME_COLORS = [
  { name: '白', shades: ['#ffffff', '#f2f2f2', '#d9d9d9', '#bfbfbf', '#a6a6a6', '#808080'] },
  { name: '黒', shades: ['#000000', '#808080', '#595959', '#404040', '#262626', '#0d0d0d'] },
  { name: 'グレー', shades: ['#e7e6e6', '#fafafa', '#d0cece', '#aeaaaa', '#757171', '#3b3838'] },
  { name: '紺', shades: ['#44546a', '#d6dce4', '#adb9ca', '#8497b0', '#333f50', '#222a35'] },
  { name: '青', shades: ['#4472c4', '#d9e2f3', '#b4c6e7', '#8eaadb', '#305496', '#203864'] },
  { name: 'オレンジ', shades: ['#ed7d31', '#fce4d6', '#f8cbad', '#f4b183', '#c55a11', '#833c0b'] },
  { name: '緑', shades: ['#70ad47', '#e2efda', '#c6e0b4', '#a9d18e', '#548235', '#375623'] },
  { name: '黄', shades: ['#ffc000', '#fff2cc', '#ffe699', '#ffd966', '#bf9000', '#7f6000'] },
  { name: '水色', shades: ['#5b9bd5', '#ddebf7', '#bdd7ee', '#9dc3e6', '#2e75b6', '#1f4e78'] },
  { name: '紫', shades: ['#8064a2', '#e4dfec', '#ccc1da', '#b1a0c7', '#604a7b', '#403151'] },
]
const STANDARD_COLORS = [
  { name: '濃い赤', color: '#c00000' }, { name: '赤', color: '#ff0000' },
  { name: 'オレンジ', color: '#ffc000' }, { name: '黄', color: '#ffff00' },
  { name: '黄緑', color: '#92d050' }, { name: '緑', color: '#00b050' },
  { name: '水色', color: '#00b0f0' }, { name: '青', color: '#0070c0' },
  { name: '紺', color: '#002060' }, { name: '紫', color: '#7030a0' },
]
const colors = [
  ...Array.from({ length: 6 }, (_, row) => THEME_COLORS.map(theme => ({ name: `${theme.name} ${row + 1}`, color: theme.shades[row] }))).flat(),
  ...STANDARD_COLORS,
]

export function BarColorPalette({ color, onChange, label = '色パレット' }: { color: string | null; label?: string; onChange: (color: string) => void }) {
  const selectedIndex = colors.findIndex(swatch => swatch.color === color?.toLowerCase())
  const [focusIndex, setFocusIndex] = useState(Math.max(0, selectedIndex))
  return <fieldset className="min-w-0 w-[254px] max-w-full space-y-2">
    <legend className="text-xs font-medium">{label}</legend>
    <div className="grid grid-cols-10 gap-1" onKeyDown={e => {
      const offset = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowDown' ? 10 : e.key === 'ArrowUp' ? -10 : 0
      if (!offset && e.key !== 'Home' && e.key !== 'End') return
      e.preventDefault()
      const next = e.key === 'Home' ? 0 : e.key === 'End' ? colors.length - 1 : Math.max(0, Math.min(colors.length - 1, focusIndex + offset))
      e.currentTarget.querySelectorAll<HTMLButtonElement>('button')[next]?.focus()
    }}>
      {colors.map((swatch, index) => {
        const selected = swatch.color === color?.toLowerCase()
        const rgb = parseInt(swatch.color.slice(1), 16)
        const dark = ((rgb >> 16) * 299 + ((rgb >> 8) & 255) * 587 + (rgb & 255) * 114) < 150000
        return <button key={index} type="button" tabIndex={focusIndex === index ? 0 : -1}
          aria-label={`${swatch.name} ${swatch.color}`} aria-pressed={selected} title={`${swatch.name} ${swatch.color}`}
          className={`flex aspect-square min-w-0 items-center justify-center rounded-sm border border-slate-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 ${index >= 60 ? 'mt-2' : ''} ${selected ? 'ring-2 ring-indigo-600 ring-offset-1' : 'hover:ring-2 hover:ring-slate-400'}`}
          style={{ backgroundColor: swatch.color, color: dark ? '#ffffff' : '#0f172a' }}
          onFocus={() => setFocusIndex(index)} onClick={() => onChange(swatch.color)}>
          {selected && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
        </button>
      })}
    </div>
    <p className="text-xs text-slate-500">テーマカラー60色・標準色10色</p>
  </fieldset>
}
