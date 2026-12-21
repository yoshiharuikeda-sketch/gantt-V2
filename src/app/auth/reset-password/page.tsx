'use client'

// NOTE: Supabase ダッシュボードの Authentication → URL Configuration → Redirect URLs に
// `https://[デプロイURL]/auth/reset-password` を追加してください。
// 例: https://your-app.vercel.app/auth/reset-password

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { watchPasswordRecovery } from '@/lib/supabase/passwordRecovery'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { LocaleSelector, useT } from '@/components/i18n/LocaleController'
import { PpmpLogo } from '@/components/brand/PpmpLogo'

export default function ResetPasswordPage() {
  const t = useT()
  const supabase = createClient()
  const router = useRouter()
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)
  const [sessionReady, setSessionReady] = useState(false)
  const [linkError, setLinkError] = useState(false)

  useEffect(() => {
    return watchPasswordRecovery(supabase.auth,
      () => {
        setLinkError(false)
        setSessionReady(true)
      },
      () => setLinkError(true),
    )
  }, [supabase])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (loading || success) return
    setError(null)

    if (password !== confirmPassword) {
      setError(t('パスワードが一致しません。', 'Passwords do not match.'))
      return
    }

    if (password.length < 6) {
      setError(t('パスワードは6文字以上で入力してください。', 'Password must be at least 6 characters.'))
      return
    }

    setLoading(true)

    try {
      const { error: updateError } = await supabase.auth.updateUser({ password })
      if (updateError) {
        setError(updateError.message)
        setLoading(false)
        return
      }

      setSuccess(true)
      setPassword('')
      setConfirmPassword('')
      // 認証更新後の画面を再読み込みし、戻る操作で再設定フォームへ戻らないようにする。
      window.location.replace('/login?passwordReset=success')
    } catch {
      setError(t('更新処理を確認できませんでした。通信状態を確認してください。', 'Could not confirm the update. Please check your connection.'))
      setLoading(false)
    }
  }

  return (
    <div className="min-h-[calc(var(--app-vh)*100)] bg-slate-100 flex flex-col items-center justify-center px-4">
      <div className="mb-8 flex w-full max-w-sm items-center justify-between">
        <PpmpLogo variant="light" markClassName="size-9" className="text-xl" />
        <LocaleSelector compact />
      </div>

      <div className="w-full max-w-sm bg-white rounded-xl shadow-sm border border-slate-200 p-8">
        <h1 className="text-xl font-semibold text-slate-900 mb-2">{t('パスワードの再設定', 'Reset Password')}</h1>
        <p className="text-sm text-slate-500 mb-6">{t('新しいパスワードを入力してください。', 'Enter your new password.')}</p>

        {success ? (
          <p role="status" className="text-sm text-green-700">{t('更新しました。ログイン画面へ移動しています…', 'Updated. Redirecting to Sign In…')}</p>
        ) : !sessionReady ? (
          <div className="space-y-4">
            <p role="status" className="text-sm text-slate-500 text-center py-4">
              {linkError ? t('リンクを確認できませんでした。メールを依頼したブラウザで開くか、再設定メールをもう一度依頼してください。', 'Could not verify the reset link. Please open it in the browser where you requested it, or request a new reset email.') : t('リセットリンクを確認中...', 'Verifying reset link...')}
            </p>
            {linkError && <Button variant="outline" onClick={() => router.replace('/login')}>{t('ログイン画面へ', 'Go to Sign In')}</Button>}
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="password">{t('新しいパスワード', 'New Password')}</Label>
              <Input
                id="password"
                type="password"
                autoComplete="new-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="confirmPassword">{t('パスワード（確認）', 'Confirm Password')}</Label>
              <Input
                id="confirmPassword"
                type="password"
                autoComplete="new-password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="••••••••"
              />
            </div>

            {error && (
              <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-md px-3 py-2">
                {error}
              </p>
            )}

            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? t('更新中...', 'Updating...') : t('パスワードを更新する', 'Update Password')}
            </Button>
          </form>
        )}
      </div>
    </div>
  )
}
