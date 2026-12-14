'use client'

import { Clock3 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useT } from '@/components/i18n/LocaleController'

export type PendingVendorUpdate = { id: string; name: string; due_date: string | null }

export function VendorUpdateBanner({ requests, disabled, unsaved, notice, error, onComplete }: {
  requests: PendingVendorUpdate[]; disabled: boolean; unsaved?: boolean; notice?: string; error?: string
  onComplete: (id: string) => void
}) {
  const t = useT()
  if (!requests.length && !notice && !error) return null
  return <section aria-label={t('更新リクエストの状況', 'Update request status')} className="shrink-0 border-b border-amber-300 bg-amber-50 px-4 py-3 text-amber-950 shadow-sm dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100">
    {requests.map(request => <div key={request.id} className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 flex-wrap items-center gap-2"><Clock3 aria-hidden="true" className="size-5 shrink-0 text-amber-600" /><strong className="text-sm">{t('更新リクエスト中', 'Update requested')}</strong><span className="break-words text-sm">{request.name}</span>{request.due_date && <span className="text-xs">{t('期限：', 'Due: ')}{request.due_date}</span>}</div>
      <Button disabled={disabled || unsaved} className="bg-amber-700 text-white hover:bg-amber-800" onClick={() => {
        if (window.confirm(t('更新完了を通知します。', 'Notify completion.'))) onComplete(request.id)
      }}>{t('更新完了を通知', 'Notify completion')}</Button>
    </div>)}
    {requests.length > 0 && <p aria-hidden={!unsaved} className={`mt-1 text-xs ${unsaved ? '' : 'invisible'}`}>{t('編集内容を保存してから完了通知できます。', 'Save your changes before notifying completion.')}</p>}
    {notice && <p role="status" className="mt-1 text-sm">{notice}</p>}
    {error && <p role="alert" className="mt-1 text-sm text-red-700 dark:text-red-300">{error}</p>}
  </section>
}
