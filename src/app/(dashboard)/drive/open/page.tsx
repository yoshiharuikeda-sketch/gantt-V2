'use client'

import { useState, Suspense } from 'react'
import Script from 'next/script'
import Link from 'next/link'
import { useSearchParams, useRouter } from 'next/navigation'
import { useT } from '@/components/i18n/LocaleController'
import { driveEnabled, openFromDrive } from '@/lib/drive'
import { driveFileId } from '@/lib/utils/projectShortcut'

function DriveOpen() {
  const t = useT()
  const router = useRouter()
  const id = driveFileId(useSearchParams().get('state'))
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  async function open() {
    if (!id) return
    setBusy(true)
    setFailed(false)
    try {
      router.replace(await openFromDrive(id))
    } catch {
      setFailed(true)
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto max-w-lg space-y-4 p-6">
      <h1 className="font-semibold">{t('Google Driveから工程表を開く', 'Open schedule from Google Drive')}</h1>
      {driveEnabled && id ? <>
        <Script src="https://accounts.google.com/gsi/client" onReady={() => setReady(true)} onError={() => setFailed(true)} />
        <button className="rounded bg-indigo-600 px-4 py-2 text-white disabled:opacity-50" disabled={!ready || busy} onClick={open}>
          {t('Googleアカウントを確認して開く', 'Confirm Google account and open')}
        </button>
      </> : <p>{driveEnabled ? t('.ganttファイルを1件選択してください。', 'Select one .gantt file.') : t('Drive連携は未設定です。', 'Drive is not configured.')}</p>}
      {failed && <p role="alert">{t('ファイルを開けません。Googleアカウントとアクセス権を確認してください。', 'Cannot open file. Check your Google account and permissions.')}</p>}
      <Link href="/" className="block underline">{t('プロジェクト一覧へ', 'Back to projects')}</Link>
    </div>
  )
}

export default function Page() {
  return <Suspense><DriveOpen /></Suspense>
}
