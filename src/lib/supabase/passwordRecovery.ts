import type { SupabaseClient } from '@supabase/supabase-js'

export function watchPasswordRecovery(
  auth: Pick<SupabaseClient['auth'], 'getSession' | 'onAuthStateChange'>,
  onReady: () => void,
  onError: () => void,
) {
  let active = true
  let ready = false
  const acceptSession = () => {
    if (!active) return
    ready = true
    onReady()
  }
  const fail = () => {
    if (active && !ready) onError()
  }
  const { data: { subscription } } = auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY' && session) acceptSession()
  })

  // URLのコード交換はクライアント初期化時に完了し、購読前に通知されることがある。
  void auth.getSession().then(({ data, error }) => {
    if (!error && data.session) acceptSession()
    else fail()
  }).catch(fail)

  return () => {
    active = false
    subscription.unsubscribe()
  }
}
