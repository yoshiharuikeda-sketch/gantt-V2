'use client'

import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { useT } from '@/components/i18n/LocaleController'

export function PdfPreview({ projectId, payload, disabledReason, autoUpdateToken }: { autoUpdateToken: number; projectId: string; payload: string; disabledReason: string }) {
  const t = useT()
  const [result, setResult] = useState<{ payload: string; url: string } | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const controllerRef = useRef<AbortController | null>(null)
  const urlRef = useRef<string | null>(null)
  useEffect(() => () => {
    controllerRef.current?.abort()
    if (urlRef.current) URL.revokeObjectURL(urlRef.current)
  }, [])

  const autoRefresh = useEffectEvent(() => { void refresh(true) })
  useEffect(() => {
    const frame = requestAnimationFrame(() => autoRefresh())
    return () => cancelAnimationFrame(frame)
  }, [autoUpdateToken])

  async function refresh(replacePending = false) {
    if (disabledReason || loading && !replacePending) return
    const controller = new AbortController()
    controllerRef.current?.abort()
    controllerRef.current = controller
    setLoading(true)
    setError('')
    try {
      const response = await fetch(`/api/projects/${projectId}/pdf`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload, signal: controller.signal,
      })
      if (!response.ok) {
        const body = await response.json()
        throw new Error(body.error ?? t('プレビューを生成できませんでした。', 'Failed to generate preview.'))
      }
      const blob = await response.blob()
      if (controller.signal.aborted) return
      const url = URL.createObjectURL(blob)
      if (urlRef.current) URL.revokeObjectURL(urlRef.current)
      urlRef.current = url
      setResult({ payload, url })
    } catch (error) {
      if (!controller.signal.aborted) setError(error instanceof Error ? error.message : t('プレビューを生成できませんでした。', 'Failed to generate preview.'))
    } finally {
      if (!controller.signal.aborted) setLoading(false)
    }
  }

  const status = disabledReason || (loading
    ? t('プレビューを生成しています…', 'Generating preview…')
    : error || (result
      ? result.payload !== payload
        ? t('設定が変更されています。「プレビューを更新」で反映してください。', 'Settings have changed. Click "Refresh Preview" to apply.')
        : ''
      : t('「プレビューを更新」を押すとPDFを表示します。', 'Click "Refresh Preview" to view the PDF.')))
  const stale = !!result && result.payload !== payload
  return <section className="flex min-h-96 min-w-0 flex-col overflow-hidden rounded-lg border border-border bg-muted/30 lg:min-h-0" aria-label={t('PDFプレビュー', 'PDF preview')}>
    <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border p-3">
      <h3 className="text-sm font-medium">{t('プレビュー', 'Preview')}</h3>
    </div>
    {status && !stale && <p role="status" className="shrink-0 p-3 text-xs text-muted-foreground">{status}</p>}
    {result && <div className="relative min-h-96 min-w-0 flex-1 lg:min-h-0">
      <iframe title={t('工程表のPDFプレビュー', 'Schedule PDF preview')} src={`${result.url}#toolbar=0&view=FitH`} tabIndex={stale ? -1 : undefined} aria-hidden={stale || undefined}
        className={`h-full min-h-96 w-full border-0 lg:min-h-0 ${stale ? 'pointer-events-none select-none blur-sm' : ''}`} />
      {stale && <div className="absolute inset-0 z-10 flex items-center justify-center bg-background/20 p-4">
        <div className="flex max-w-sm flex-col items-center gap-4 rounded-xl border border-border bg-background/95 p-5 text-center shadow-2xl backdrop-blur-md">
          <p role="status" className="text-sm text-muted-foreground">{disabledReason || (loading ? t('プレビューを生成しています…', 'Generating preview…') : error || t('設定が変更されています。', 'Settings have changed.'))}</p>
          <Button type="button" size="lg" className="shadow-lg" disabled={!!disabledReason || loading} onClick={() => void refresh()}>{loading ? t('生成中…', 'Generating…') : t('プレビューを更新', 'Refresh Preview')}</Button>
        </div>
      </div>}
    </div>}
  </section>
}
