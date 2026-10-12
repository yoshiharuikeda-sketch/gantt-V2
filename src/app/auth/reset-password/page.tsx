'use client'

// NOTE: Supabase ダッシュボードの Authentication → URL Configuration → Redirect URLs に
// `https://[デプロイURL]/auth/reset-password` を追加してください。
// 例: https://your-app.vercel.app/auth/reset-password

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

export default function ResetPasswordPage() {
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
    // PASSWORD_RECOVERY イベントでセッションが確立されたことを検知してからフォームを表示する
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        setSessionReady(true)
      }
    })
    const timer = setTimeout(() => setLinkError(true), 10000)
    return () => { clearTimeout(timer); subscription.unsubscribe() }
  }, [supabase])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (loading || success) return
    setError(null)

    if (password !== confirmPassword) {
      setError('パスワードが一致しません。')
      return
    }

    if (password.length < 6) {
      setError('パスワードは6文字以上で入力してください。')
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
      setError('更新処理を確認できませんでした。通信状態を確認してください。')
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col items-center justify-center px-4">
      <div className="mb-8">
        <span className="text-2xl font-bold text-slate-800 tracking-tight">GanttV2</span>
      </div>

      <div className="w-full max-w-sm bg-white rounded-xl shadow-sm border border-slate-200 p-8">
        <h1 className="text-xl font-semibold text-slate-900 mb-2">パスワードの再設定</h1>
        <p className="text-sm text-slate-500 mb-6">新しいパスワードを入力してください。</p>

        {success ? (
          <p role="status" className="text-sm text-green-700">更新しました。ログイン画面へ移動しています…</p>
        ) : !sessionReady ? (
          <div className="space-y-4">
            <p role="status" className="text-sm text-slate-500 text-center py-4">
              {linkError ? 'リンクを確認できませんでした。メールを依頼したブラウザで開くか、再設定メールをもう一度依頼してください。' : 'リセットリンクを確認中...'}
            </p>
            {linkError && <Button variant="outline" onClick={() => router.replace('/login')}>ログイン画面へ</Button>}
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="password">新しいパスワード</Label>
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
              <Label htmlFor="confirmPassword">パスワード（確認）</Label>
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
              {loading ? '更新中...' : 'パスワードを更新する'}
            </Button>
          </form>
        )}
      </div>
    </div>
  )
}
