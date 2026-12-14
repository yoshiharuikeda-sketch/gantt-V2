'use client'

import { useEffect, useState } from 'react'
import { useLocale, useT } from '@/components/i18n/LocaleController'
import { intlLocale } from '@/lib/i18n/locale'
import { latestCompletedUpdate } from '@/lib/utils/vendorUpdateRequest'
import type { VendorUpdateRequestWithRecipients } from '@/types'

export function VendorPreviousUpdate({ projectId }: { projectId: string }) {
  const [date, setDate] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const locale = useLocale()
  const t = useT()
  useEffect(() => {
    const controller = new AbortController()
    const refresh = async () => {
      try {
        const response = await fetch(`/api/vendor-update-requests?projectId=${encodeURIComponent(projectId)}`, { signal: controller.signal })
        const body = await response.json() as { data?: VendorUpdateRequestWithRecipients[]; companyId?: string | null }
        if (!response.ok || !body.data) throw new Error()
        if (controller.signal.aborted) return
        setDate(latestCompletedUpdate(body.data.flatMap(request => request.recipients).filter(recipient => !!body.companyId && recipient.company_id === body.companyId)))
        setFailed(false)
      } catch { if (!controller.signal.aborted) setFailed(true) }
    }
    void refresh()
    const timer = window.setInterval(() => void refresh(), 15000)
    window.addEventListener('vendor-update-change', refresh)
    window.addEventListener('focus', refresh)
    return () => { controller.abort(); window.clearInterval(timer); window.removeEventListener('vendor-update-change', refresh); window.removeEventListener('focus', refresh) }
  }, [projectId])
  return <span className="version-actions inline-flex items-center gap-2 border border-indigo-200 bg-indigo-50 px-3 text-indigo-900 dark:border-indigo-400/40 dark:bg-indigo-400/15 dark:text-indigo-100">
    <span className="text-[10px] font-medium opacity-75">{t('前の更新', 'Previous update')}</span>
    <span className="text-sm font-bold">{failed ? t('取得できませんでした', 'Unavailable') : date ? <time dateTime={date}>{new Date(date).toLocaleDateString(intlLocale(locale), { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit' })}</time> : '—'}</span>
  </span>
}
