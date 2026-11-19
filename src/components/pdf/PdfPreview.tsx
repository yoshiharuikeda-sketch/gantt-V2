'use client'

import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'

export function PdfPreview({ projectId, payload, disabledReason, autoUpdateToken }: { autoUpdateToken: number; projectId: string; payload: string; disabledReason: string }) {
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
        throw new Error(body.error ?? 'プレビューを生成できませんでした。')
      }
      const blob = await response.blob()
      if (controller.signal.aborted) return
      const url = URL.createObjectURL(blob)
      if (urlRef.current) URL.revokeObjectURL(urlRef.current)
      urlRef.current = url
      setResult({ payload, url })
    } catch (error) {
      if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'プレビューを生成できませんでした。')
    } finally {
      if (!controller.signal.aborted) setLoading(false)
    }
  }

  const status = disabledReason || (loading ? 'プレビューを生成しています…' : error || (result ? result.payload !== payload ? '設定が変更されています。「プレビューを更新」で反映してください。' : '' : '「プレビューを更新」を押すとPDFを表示します。'))
  const stale = !!result && result.payload !== payload
  return <section className="flex min-h-96 min-w-0 flex-col overflow-hidden rounded-lg border border-border bg-muted/30 lg:min-h-0" aria-label="PDFプレビュー">
    <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border p-3">
      <h3 className="text-sm font-medium">プレビュー</h3>
      {!stale && <Button type="button" variant="outline" size="sm" disabled={!!disabledReason || loading} onClick={() => void refresh()}>{loading ? '生成中…' : 'プレビューを更新'}</Button>}
    </div>
    {status && !stale && <p role="status" className="shrink-0 p-3 text-xs text-muted-foreground">{status}</p>}
    {result && <div className="relative min-h-96 min-w-0 flex-1 lg:min-h-0">
      <iframe title="工程表のPDFプレビュー" src={`${result.url}#toolbar=0&view=FitH`} tabIndex={stale ? -1 : undefined} aria-hidden={stale || undefined}
        className={`h-full min-h-96 w-full border-0 lg:min-h-0 ${stale ? 'pointer-events-none select-none blur-sm' : ''}`} />
      {stale && <div className="absolute inset-0 z-10 flex items-center justify-center bg-background/20 p-4">
        <div className="flex max-w-sm flex-col items-center gap-4 rounded-xl border border-border bg-background/95 p-5 text-center shadow-2xl backdrop-blur-md">
          <p role="status" className="text-sm text-muted-foreground">{disabledReason || (loading ? 'プレビューを生成しています…' : error || '設定が変更されています。')}</p>
          <Button type="button" size="lg" className="shadow-lg" disabled={!!disabledReason || loading} onClick={() => void refresh()}>{loading ? '生成中…' : 'プレビューを更新'}</Button>
        </div>
      </div>}
    </div>}
  </section>
}
