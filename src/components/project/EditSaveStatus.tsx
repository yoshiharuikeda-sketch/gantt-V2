'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'
import { taskEditSession } from '@/lib/taskMutationClient'
import { useT } from '@/components/i18n/LocaleController'
import { useBarAppearanceStore } from '@/store/barAppearanceStore'

const idle = { pending: 0, error: null, retrying: false, authExpired: false }
const subscribeIdle = () => () => {}
const idleSnapshot = () => idle

export function EditSaveStatus({ projectId }: { projectId: string }) {
  const t = useT()
  const session = taskEditSession(projectId)
  const status = useSyncExternalStore(session?.subscribe ?? subscribeIdle, session?.snapshot ?? idleSnapshot, idleSnapshot)
  const appearance = useBarAppearanceStore(state => state.status[projectId])
  const [busyAction, setBusyAction] = useState<'retry' | 'discard' | null>(null)
  const pending = status.pending > 0 || appearance?.saving || !!appearance?.error || busyAction !== null
  useEffect(() => {
    if (!pending) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [pending])
  if (!pending) return null
  const error = status.error ?? appearance?.error
  if (!error && busyAction === null) return null
  const busy = busyAction !== null || Boolean(status.retrying)
  const authExpired = Boolean(status.authExpired || appearance?.authExpired)

  async function handleRetry() {
    if (busy) return
    setBusyAction('retry')
    try {
      if (status.error) await session?.retry()
      if (useBarAppearanceStore.getState().status[projectId]?.error) {
        await useBarAppearanceStore.getState().retry(projectId)
      }
    } finally {
      setBusyAction(null)
    }
  }

  async function handleDiscard() {
    if (busy) return
    setBusyAction('discard')
    try {
      if (status.error) await session?.discard()
      if (useBarAppearanceStore.getState().status[projectId]?.error) {
        await useBarAppearanceStore.getState().discard(projectId)
      }
    } finally {
      setBusyAction(null)
    }
  }

  return <div role="alert" className="flex shrink-0 flex-wrap items-center gap-2 bg-red-50 px-3 py-1.5 text-xs text-red-700">
    <span>{t('未保存：', 'Unsaved: ')}{error ?? t('処理中…', 'Processing…')}</span>
    <button
      type="button"
      disabled={busy}
      onClick={() => void handleRetry()}
      className="cursor-pointer rounded border border-red-300 bg-white px-2 py-0.5 font-medium text-red-700 hover:bg-red-100 disabled:cursor-wait disabled:opacity-60"
    >
      {busyAction === 'retry' || status.retrying ? t('再試行中…', 'Retrying…') : t('再試行', 'Retry')}
    </button>
    {authExpired && (
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          const next = `${window.location.pathname}${window.location.search}`
          window.location.assign(`/login?next=${encodeURIComponent(next)}`)
        }}
        className="cursor-pointer rounded border border-red-400 bg-red-600 px-2 py-0.5 font-medium text-white hover:bg-red-700 disabled:opacity-60"
      >
        {t('再ログイン', 'Sign in again')}
      </button>
    )}
    <button
      type="button"
      disabled={busy}
      onClick={() => void handleDiscard()}
      className="cursor-pointer rounded border border-red-200 px-2 py-0.5 text-red-700 hover:bg-red-100 disabled:cursor-wait disabled:opacity-60"
    >
      {busyAction === 'discard' ? t('戻しています…', 'Restoring…') : t('破棄して最新に戻す', 'Discard & reload')}
    </button>
  </div>
}
