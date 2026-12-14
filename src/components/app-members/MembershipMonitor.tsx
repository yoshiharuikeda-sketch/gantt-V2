'use client'
import { useEffect, useState } from 'react'
import { useTaskStore } from '@/store/taskStore'
import { useProjectStore } from '@/store/projectStore'
import { createClient } from '@/lib/supabase/client'
import { useT } from '@/components/i18n/LocaleController'

export function MembershipMonitor() {
  const [issue, setIssue] = useState<'network' | 'login' | 'membership' | null>(null)
  const t = useT()
  useEffect(() => {
    let stopped = false
    let pending = false
    const check = async () => {
      if (pending || stopped) return
      pending = true
      try {
        const res = await fetch('/api/app-members/status', { cache: 'no-store', signal: AbortSignal.timeout(10000) })
        if (stopped) return
        if (res.status === 401) {
          // Keep unsaved input available until the user chooses to sign in again.
          setIssue('login')
        } else if (res.status === 403) {
          setIssue('membership')
          useTaskStore.setState({ tasks: [], phases: [] })
          useProjectStore.setState({ projects: [], currentProject: null, members: [], vendorCompanies: [], permissions: null, currentUserRole: null, currentUserId: null })
        } else setIssue(res.ok ? null : 'network')
      } catch { if (!stopped) setIssue('network') }
      finally { pending = false }
    }
    const run = () => { void check() }
    const timer = window.setInterval(run, 15000)
    window.addEventListener('focus', run)
    const db = createClient()
    const channel = db.channel('app-membership').on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'app_members' }, run).subscribe()
    run()
    return () => { stopped = true; window.clearInterval(timer); window.removeEventListener('focus', run); void db.removeChannel(channel) }
  }, [])
  if (!issue) return null
  return <div role="alert" className="fixed bottom-4 left-1/2 z-[100] flex max-w-[95vw] -translate-x-1/2 flex-wrap items-center gap-3 rounded-lg border border-amber-400 bg-amber-50 p-4 text-sm text-amber-950 shadow-lg">
    <span>{issue === 'login' ? t('認証が切れました。再ログインしてください。未保存の入力はこの画面に保持しています。', 'Your session expired. Sign in again. Unsaved input remains on this screen.') : issue === 'membership' ? t('アプリへの参加権限を確認してください。', 'Please check your app membership.') : t('通信できません。接続を確認してください。自動で再接続します。', 'Connection failed. Check your connection. Reconnecting automatically.')}</span>
    {issue === 'network' ? <button className="shrink-0 rounded border px-3 py-1" onClick={() => window.dispatchEvent(new Event('focus'))}>{t('再接続', 'Reconnect')}</button> : <a className="shrink-0 rounded border px-3 py-1" href={issue === 'login' ? '/login' : '/membership'} target="_blank" rel="noopener noreferrer">{issue === 'login' ? t('ログイン画面を開く', 'Open sign in') : t('参加状態を確認', 'Check membership')}</a>}
  </div>
}
