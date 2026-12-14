'use client'

import { useEffect, useRef, useState } from 'react'
import { barSurface, groupBarSurface, type BarAppearance } from '@/lib/utils/barAppearance'
import { MilestoneGraphic } from './MilestoneGraphic'
import { milestoneExtent } from '@/lib/utils/milestoneAppearance'
import { LineBarGraphic } from './LineBarGraphic'
import { useT } from '@/components/i18n/LocaleController'

export function BarAppearancePreview({ appearance, color, isGroup, isMilestone }: {
  appearance: Partial<BarAppearance>; color: string; isGroup: boolean; isMilestone: boolean
}) {
  const t = useT()
  const sample = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(280)
  useEffect(() => {
    if (!sample.current) return
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(sample.current)
    return () => observer.disconnect()
  }, [])
  const style = appearance.style ?? 'standard'
  const labelInside = isGroup && !isMilestone && style !== 'standard' && style !== 'line'
  return <section aria-label={t('バーのプレビュー', 'Bar preview')} className="shrink-0 rounded-lg bg-muted/50 px-5 py-2.5">
    <div className="mb-1 flex flex-wrap justify-between gap-2 text-[11px] text-muted-foreground"><span>{t('プレビュー', 'Preview')}{!isGroup && !isMilestone && style !== 'line' && t('・進捗40％', ' · 40% progress')}</span><span>{isGroup ? t('グループ', 'Group') : isMilestone ? t('マイルストーン', 'Milestone') : t('通常タスク', 'Regular task')}{appearance.hidden && t('・チャートでは非表示', ' · Hidden on chart')}</span></div>
    <div ref={sample} className="relative mx-auto h-14 w-full max-w-lg">
      <>
        <span className="absolute inset-x-0 z-10 text-xs" style={{ top: labelInside ? 22 : 0, textAlign: appearance.labelAlign ?? 'center', color: appearance.labelColor ?? 'var(--foreground)' }}>{isGroup ? 'Mechanical Engineering' : isMilestone ? 'Contract' : 'Basic Engineering'}</span>
        {isMilestone ? <div className="absolute left-1/2 top-5 -translate-x-1/2"><MilestoneGraphic shape={appearance.milestoneShape} size={milestoneExtent(appearance, 25)} color={color} /></div>
          : <div className="absolute inset-x-0 top-5" style={{ height: labelInside ? 20 : isGroup && style === 'standard' ? 10 : 12,
            ...(style === 'line' ? {} : isGroup ? groupBarSurface(color, style, appearance.barPattern) : barSurface(color, style, appearance.barPattern)) }}>
            {!isGroup && style !== 'line' && <div className="absolute inset-y-0 left-0 w-2/5" style={{ backgroundColor: color + '88', borderRadius: style === 'rounded' ? 999 : 2 }} />}
            {style === 'line' && <LineBarGraphic width={width} color={color} pattern={appearance.linePattern} endCap={appearance.lineEndCap} />}
          </div>}
        {appearance.showDates && <div className="absolute inset-x-0 flex justify-between text-[10px] text-muted-foreground" style={{ top: labelInside ? 42 : 40 }}><span>3/1</span><span>3/25</span></div>}
      </>
    </div>
  </section>
}
