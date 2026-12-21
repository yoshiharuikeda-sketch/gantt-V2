'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { RefreshCw } from 'lucide-react'
import { useProjectStore } from '@/store/projectStore'
import { useLocale, useT } from '@/components/i18n/LocaleController'
import { formatLocalizedDateTime } from '@/lib/i18n/locale'
import { isProgressStale, type ProgressReport } from '@/lib/utils/progressReporting'

export function ProgressReviewValue({ task, days, children, indicatorOnly = false }: {
  task: Pick<ProgressReport, 'progress_reported_at' | 'status' | 'progress' | 'delay_days'>
  days?: number | null; children?: ReactNode; indicatorOnly?: boolean
}) {
  const configured = useProjectStore(state => state.currentProject?.progress_review_days)
  const [now, setNow] = useState(() => new Date())
  const t = useT()
  const locale = useLocale()
  useEffect(() => {
    const refresh = () => setNow(new Date())
    const timer = window.setInterval(refresh, 60000)
    window.addEventListener('focus', refresh)
    return () => { window.clearInterval(timer); window.removeEventListener('focus', refresh) }
  }, [])
  const threshold = days === undefined ? configured === undefined ? 7 : configured : days
  if (!isProgressStale(task, threshold, now)) return indicatorOnly ? null : <>{children}</>
  const label = t('進捗を再確認してください', 'Please review progress') + (task.progress_reported_at ? ` / ${t('最終確認：', 'Last confirmed: ')}${formatLocalizedDateTime(task.progress_reported_at, locale)}` : '')
  return <span title={label} className={`inline-flex max-w-full items-center gap-1 align-middle${indicatorOnly ? ' shrink-0' : ''}`}>{!indicatorOnly && <span className="opacity-45">{children}</span>}<RefreshCw role="img" aria-label={label} className="size-3 shrink-0 text-amber-600" /></span>
}
