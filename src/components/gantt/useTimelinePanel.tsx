'use client'

import { useState, useRef } from 'react'
import { toLayoutPixels } from '@/lib/utils/appZoom'
import { useT } from '@/components/i18n/LocaleController'

type View = { visible: boolean; pinned: boolean; collapsed: boolean; height: number }
const limit = (n: number) => Math.max(90, Math.min(360, Math.round(n)))

function loadView(key: string): View {
  const initial = { visible: false, pinned: true, collapsed: false, height: 0 }
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (v && Number.isFinite(v.height))
      return {
        visible: !!v.visible,
        pinned: !!v.pinned,
        collapsed: !!v.collapsed,
        height: v.height === 0 ? 0 : limit(v.height),
      }
  } catch {}
  return initial
}

export function useTimelinePanel(project: string | null, user: string | null, contentHeight = 0) {
  const t = useT()
  const key = 'gantt:timeline:' + project + ':' + user
  const [saved, setSaved] = useState(() => ({ key, view: loadView(key) }))
  const view = saved.key === key ? saved.view : loadView(key)
  const drag = useRef<number | null>(null)
  function update(patch: Partial<View>) {
    const next = { ...view, ...patch }
    setSaved({ key, view: next })
    try {
      localStorage.setItem(key, JSON.stringify(next))
    } catch {}
  }
  const { visible, pinned, collapsed } = view
  const height = view.height || limit(Math.max(144, contentHeight + 8))
  const controls = (
    <div className="space-y-3">
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={visible} onChange={e => update({ visible: e.target.checked })} />
        {t('タイムラインを表示', 'Show timeline')}
      </label>
      {visible && <>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={pinned} onChange={e => update({ pinned: e.target.checked })} />
          {t('縦スクロール時に上部に固定', 'Pin to top while scrolling')}
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={collapsed} onChange={e => update({ collapsed: e.target.checked })} />
          {t('折りたたむ', 'Collapse timeline')}
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={!view.height} onChange={e => update({ height: e.target.checked ? 0 : height })} />
          {t('高さを自動調整', 'Automatic height')}
        </label>
        {!!view.height && <label className="flex items-center gap-3">
          {t('高さ', 'Height')}
          <input type="range" min={90} max={360} value={height} onChange={e => update({ height: e.target.valueAsNumber })} />
          {height}px
        </label>}
      </>}
    </div>
  )
  const handle = !collapsed && (
    <div
      role="separator"
      aria-orientation="horizontal"
      aria-label={t('タイムラインの高さ', 'Timeline height')}
      tabIndex={0}
      aria-valuenow={height}
      aria-valuemin={90}
      aria-valuemax={360}
      className="absolute inset-x-0 bottom-0 h-1.5 touch-none cursor-row-resize bg-slate-200 hover:bg-blue-400"
      onKeyDown={(e) => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.stopPropagation()
          e.preventDefault()
          update({ height: limit(height + (e.key === 'ArrowDown' ? 10 : -10)) })
        }
      }}
      title={t('ダブルクリックで高さを自動調整', 'Double-click for automatic height')}
      onDoubleClick={() => update({ height: 0 })}
      onPointerDown={(e) => {
        drag.current = toLayoutPixels(e.clientY) - height
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => {
        if (drag.current !== null) update({ height: limit(toLayoutPixels(e.clientY) - drag.current) })
      }}
      onLostPointerCapture={() => {
        drag.current = null
      }}
    />
  )
  return {
    ...view,
    controls,
    handle,
    height: collapsed ? 28 : height,
    show: () => update({ visible: true, collapsed: false }),
  }
}
