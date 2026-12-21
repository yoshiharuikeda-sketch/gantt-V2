'use client'

import { useState, Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ArrowRight, Layers3, CalendarRange } from 'lucide-react'
import { useLocale, useT } from '@/components/i18n/LocaleController'
import { PpmpMark } from '@/components/brand/PpmpLogo'

function LoginForm() {
  const locale = useLocale()
  const t = useT()
  const searchParams = useSearchParams()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  // パスワードリセット関連の state
  const [showReset, setShowReset] = useState(false)
  const [resetEmail, setResetEmail] = useState('')
  const [resetLoading, setResetLoading] = useState(false)
  const [resetMessage, setResetMessage] = useState<string | null>(null)
  const [resetError, setResetError] = useState<string | null>(null)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setLoading(true)

    const supabase = createClient()
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email,
      password,
    })

    if (signInError) {
      setError(signInError.message)
      setLoading(false)
      return
    }

    const next = searchParams.get('next') ?? '/'
    window.location.href = next.startsWith('/') && !/^\/[\/\\\s]/.test(next) && !/[\r\n\t]/.test(next) ? next : '/'
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault()
    setResetError(null)
    setResetMessage(null)
    setResetLoading(true)

    try {
      const supabase = createClient()
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(resetEmail.trim().toLowerCase(), {
        redirectTo: `${window.location.origin}/auth/reset-password`,
      })
      if (resetErr) {
        setResetError(resetErr.status === 429
          ? t('送信回数の上限に達しました。時間をおいて再度お試しください。', 'Too many requests. Please wait a moment and try again.')
          : t(`再設定メールを送信できませんでした: ${resetErr.message}`, `Failed to send reset email: ${resetErr.message}`))
      } else {
        setResetMessage(t('再設定を受け付けました。登録済みのアドレスの場合はメールが届きます。迷惑メールフォルダもご確認ください。リンクはこのブラウザで開いてください。', 'Reset request received. If the email is registered, you will receive a message shortly. Please also check your spam folder and open the link in this browser.'))
      }
    } catch {
      setResetError(t('通信に失敗しました。接続を確認して、再度お試しください。', 'Network error. Please check your connection and try again.'))
    } finally {
      setResetLoading(false)
    }
  }

  return (
    <div className="grid w-full max-w-5xl overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-[0_24px_80px_-32px_rgba(15,23,42,0.25)] lg:grid-cols-[1.05fr_1fr]">
      <section className="relative hidden flex-col justify-between overflow-hidden bg-[#202b3c] p-10 text-white lg:flex" aria-label={t('PPMPについて', 'About PPMP')}>
        <div className="pointer-events-none absolute -right-28 -top-32 size-96 rounded-full bg-[#666ddd]/15 blur-3xl" aria-hidden="true" />
        <div className="pointer-events-none absolute -bottom-24 -left-24 size-72 rounded-full bg-[#008c95]/12 blur-3xl" aria-hidden="true" />
        <div className="relative">
          <div className="mb-8 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-slate-200">
            <PpmpMark variant="dark" className="size-4" />
            <span>Pragmatic Project Management Platform</span>
          </div>
          <h2 className="text-[1.85rem] font-semibold leading-[1.45] tracking-tight">
            {locale === 'en' ? <>Integrate follow-ups<br />and overall schedule.</> : <>全体工程とフォローアップを、<br />ひとつの工程表で。</>}
          </h2>
          <p className="mt-4 max-w-sm text-sm leading-7 text-slate-300">
            {locale === 'en' ? <>Keep the master schedule clean, reveal follow-up side tasks when needed, and align every vendor on one timeline.</> : <>見せるべき全体工程はシンプルに保ちつつ、細かなサイドタスクを一元管理。必要なときだけ表示を切り替えて、迷わず前へ進めます。</>}
          </p>
        </div>
        <div aria-hidden="true" className="relative my-8 rounded-2xl border border-white/10 bg-white/[0.04] p-5 shadow-xl">
          <div className="mb-5 flex items-center justify-between">
            <span className="text-[11px] font-medium tracking-[0.12em] text-slate-200">PPMP TIMELINE</span>
            <span className="flex gap-1.5"><span className="size-1.5 rounded-full bg-[#7c82ff]" /><span className="size-1.5 rounded-full bg-[#2fb3bc]" /><span className="size-1.5 rounded-full bg-white/25" /></span>
          </div>
          <div className="grid grid-cols-[68px_1fr] gap-4">
            <div className="flex flex-col justify-around text-[10px] tracking-wide text-slate-400">
              <span>PLAN</span>
              <span>DESIGN</span>
              <span className="italic text-[#66bbc0]">FOLLOW-UP</span>
              <span>BUILD</span>
            </div>
            <div className="relative space-y-4 border-l border-white/10 bg-[linear-gradient(to_right,transparent_calc(100%_-_1px),rgba(255,255,255,0.07)_1px)] bg-[size:25%_100%] py-1">
              <div className="h-3.5 w-[44%] rounded bg-white/90" />
              <div className="ml-[20%] h-3.5 w-[46%] rounded bg-[#7c82ff]/90" />
              <div className="ml-[36%] h-2.5 w-[38%] rounded bg-[#2fb3bc]/90" />
              <div className="ml-[52%] h-3.5 w-[42%] rounded bg-slate-200/80" />
              <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full">
                <polyline points="38,0 38,24 52,50 48,76 62,100" fill="none" stroke="rgba(255,255,255,0.78)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
          </div>
        </div>
        <div className="relative flex flex-wrap gap-x-6 gap-y-2 text-xs text-slate-300">
          <span className="flex items-center gap-2"><Layers3 className="size-4 text-[#7c82ff]" aria-hidden="true" />{t('サイドタスク表示切替', 'Side-task layering')}</span>
          <span className="flex items-center gap-2"><CalendarRange className="size-4 text-[#2fb3bc]" aria-hidden="true" />{t('進捗稲妻線・共有', 'Progress line & sharing')}</span>
        </div>
      </section>
      <section className="flex flex-col justify-center px-6 py-9 sm:px-12 sm:py-12 lg:px-12">
      <div className="mb-8">
        <p className="mb-3 text-xs font-medium tracking-[0.18em] text-indigo-600">YOUR WORKSPACE</p>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{t('ログイン', 'Sign In')}</h1>
        <p className="mt-3 text-sm leading-6 text-slate-500">{t('アカウントにログインして、工程管理を始めましょう。', 'Sign in to your account to manage your schedules.')}</p>
      </div>

      {searchParams.get('passwordReset') === 'success' && (
        <p role="status" className="mb-4 text-sm text-green-700">
          {t('パスワードを更新しました。新しいパスワードでログインしてください。', 'Password updated. Please sign in with your new password.')}
        </p>
      )}
      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="space-y-2">
          <Label htmlFor="email">{t('メールアドレス', 'Email')}</Label>
          <Input
            id="email"
            className="h-11 border-slate-200 bg-slate-50/60 px-3 text-slate-900 placeholder:text-slate-400 focus-visible:border-indigo-400 focus-visible:ring-indigo-100"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="password">{t('パスワード', 'Password')}</Label>
          <Input
            id="password"
            className="h-11 border-slate-200 bg-slate-50/60 px-3 text-slate-900 placeholder:text-slate-400 focus-visible:border-indigo-400 focus-visible:ring-indigo-100"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
          />
          <div className="text-right">
            <button
              type="button"
              onClick={() => {
                setShowReset(!showReset)
                setResetEmail(email.trim())
                setResetError(null)
                setResetMessage(null)
              }}
              aria-expanded={showReset}
              aria-controls="password-reset-panel"
              className="py-1 text-xs text-slate-500 transition-colors hover:text-indigo-600 hover:underline focus-visible:outline-2 focus-visible:outline-indigo-500"
            >
              {t('パスワードをお忘れですか？', 'Forgot your password?')}
            </button>
          </div>
        </div>


        {error && (
          <p role="alert" className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-md px-3 py-2">
            {error}
          </p>
        )}

        <Button type="submit" className="h-11 w-full gap-2 bg-indigo-600 text-sm text-white shadow-sm shadow-indigo-600/20 hover:bg-indigo-700" disabled={loading}>
          {loading ? t('ログイン中...', 'Signing in...') : <>{t('ログイン', 'Sign In')}<ArrowRight className="size-4" aria-hidden="true" /></>}
        </Button>
      </form>

        {/* パスワードリセット インライン入力 */}
        {showReset && (
          <div id="password-reset-panel" className="mt-5 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <p className="text-sm text-slate-600">
              {t('登録済みのメールアドレスを入力してください。パスワードリセット用のリンクをお送りします。', 'Enter your registered email address and we will send you a password reset link.')}
            </p>
            <form onSubmit={handleResetPassword} className="space-y-2">
              <Input
                aria-label={t('再設定用メールアドレス', 'Email address for password reset')}
                type="email"
                autoComplete="email"
                required
                value={resetEmail}
                onChange={(e) => setResetEmail(e.target.value)}
                placeholder="you@example.com"
              />
              {resetError && (
                <p role="alert" className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-md px-3 py-2">
                  {resetError}
                </p>
              )}
              {resetMessage && (
                <p role="status" className="text-sm text-green-700 bg-green-50 border border-green-200 rounded-md px-3 py-2">
                  {resetMessage}
                </p>
              )}
              <Button
                type="submit"
                variant="outline"
                className="w-full"
                disabled={resetLoading}
              >
                {resetLoading ? t('送信中...', 'Sending...') : t('リセットメールを送信', 'Send Reset Email')}
              </Button>
            </form>
          </div>
        )}


      <div className="mt-8 border-t border-slate-100 pt-6 text-center">
        <p className="text-xs text-slate-500">{t('アカウントをお持ちでない方', "Don't have an account?")}</p>
        <Link href={`/register?next=${encodeURIComponent(searchParams.get('next') || '/')}`} className="mt-3 inline-flex items-center gap-2 rounded-md text-sm font-medium text-indigo-600 hover:text-indigo-800 hover:underline focus-visible:outline-2 focus-visible:outline-indigo-500">
          {t('アカウントを作成する', 'Create an account')}<ArrowRight className="size-3.5" aria-hidden="true" />
        </Link>
      </div>
      </section>
    </div>
  )
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  )
}
