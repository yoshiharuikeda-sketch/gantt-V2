'use client'

import { useEffect, useSyncExternalStore } from 'react'
import { taskEditSession } from '@/lib/taskMutationClient'
import { useT } from '@/components/i18n/LocaleController'
import { useBarAppearanceStore } from '@/store/barAppearanceStore'
import { useUiStore } from '@/store/uiStore'

const idle = { pending: 0, error: null }
const subscribeIdle = () => () => {}
const idleSnapshot = () => idle

export function EditSaveStatus({ projectId }: { projectId: string }) {
  const t = useT()
  const viewMode = useUiStore(state => state.viewMode)
  const session = taskEditSession(projectId)
  const status = useSyncExternalStore(session?.subscribe ?? subscribeIdle, session?.snapshot ?? idleSnapshot, idleSnapshot)
  const appearance = useBarAppearanceStore(state => state.status[projectId])
  const pending = status.pending > 0 || appearance?.saving || !!appearance?.error
  useEffect(() => {
    if (!pending) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [pending])
  if (!pending) return null
  const error = status.error ?? appearance?.error
  if (viewMode === 'sheet' && !error) return null
  return <div role={error ? 'alert' : 'status'} className={`flex shrink-0 items-center gap-2 px-3 py-1 text-xs ${error ? 'bg-red-50 text-red-700' : 'text-muted-foreground'}`}>
    {error ? <><span>{t('未保存：', 'Unsaved: ')}{error}</span><button type="button" className="rounded border px-2 py-1" onClick={() => {
      if (status.error) void session?.retry()
      else void useBarAppearanceStore.getState().retry(projectId)
    }}>{t('再試行', 'Retry')}</button></>
      : t('保存中…', 'Saving…')}
  </div>
}
