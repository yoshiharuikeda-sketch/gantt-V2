'use client'

import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { useLocale, useT } from '@/components/i18n/LocaleController'
import { formatLocalizedDate } from '@/lib/i18n/locale'
import type { UpdateRequest } from '@/types/database'

interface UpdateRequestListProps {
  projectId: string
}

const JA_STATUS_LABELS: Record<UpdateRequest['status'], string> = {
  pending: '承認待ち',
  submitted: '提出済み',
  approved: '承認済み',
  rejected: '却下',
}

const EN_STATUS_LABELS: Record<UpdateRequest['status'], string> = {
  pending: 'Pending Approval',
  submitted: 'Submitted',
  approved: 'Approved',
  rejected: 'Rejected',
}

const JA_REQUEST_TYPE_LABELS: Record<UpdateRequest['request_type'], string> = {
  schedule: 'スケジュール変更',
  progress: '進捗更新',
  status: 'ステータス変更',
  general: 'その他',
}

const EN_REQUEST_TYPE_LABELS: Record<UpdateRequest['request_type'], string> = {
  schedule: 'Schedule Change',
  progress: 'Progress Update',
  status: 'Status Change',
  general: 'Other',
}

export function UpdateRequestList({ projectId }: UpdateRequestListProps) {
  const locale = useLocale()
  const t = useT()
  const statusLabels = locale === 'en' ? EN_STATUS_LABELS : JA_STATUS_LABELS
  const requestTypeLabels = locale === 'en' ? EN_REQUEST_TYPE_LABELS : JA_REQUEST_TYPE_LABELS
  const [requests, setRequests] = useState<UpdateRequest[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [rejectingId, setRejectingId] = useState<string | null>(null)
  const [rejectionReason, setRejectionReason] = useState('')
  const [actionLoading, setActionLoading] = useState<string | null>(null)

  useEffect(() => {
    async function fetchRequests() {
      setLoading(true)
      setError(null)
      try {
        const res = await fetch(`/api/update-requests?projectId=${projectId}`)
        if (!res.ok) {
          const body = await res.json() as { error?: string }
          throw new Error(body.error ?? t('申請の取得に失敗しました', 'Failed to load requests'))
        }
        const body = await res.json() as { data: UpdateRequest[] }
        setRequests(body.data)
      } catch (err) {
        setError(err instanceof Error ? err.message : t('エラーが発生しました', 'An error occurred'))
      } finally {
        setLoading(false)
      }
    }

    void fetchRequests()
  }, [projectId, t])

  async function handleApprove(id: string) {
    setActionLoading(id)
    try {
      const res = await fetch('/api/update-requests', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, action: 'approve' }),
      })
      const json = await res.json() as { error?: string; data?: UpdateRequest }
      if (!res.ok) {
        throw new Error(json.error ?? t('承認に失敗しました', 'Failed to approve request'))
      }
      if (json.data) {
        const updated = json.data
        setRequests((prev) => prev.map((r) => (r.id === id ? updated : r)))
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('エラーが発生しました', 'An error occurred'))
    } finally {
      setActionLoading(null)
    }
  }

  async function handleReject(id: string) {
    setActionLoading(id)
    try {
      const res = await fetch('/api/update-requests', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, action: 'reject', rejection_reason: rejectionReason.trim() || undefined }),
      })
      const json = await res.json() as { error?: string; data?: UpdateRequest }
      if (!res.ok) {
        throw new Error(json.error ?? t('却下に失敗しました', 'Failed to reject request'))
      }
      if (json.data) {
        const updated = json.data
        setRequests((prev) => prev.map((r) => (r.id === id ? updated : r)))
      }
      setRejectingId(null)
      setRejectionReason('')
    } catch (err) {
      setError(err instanceof Error ? err.message : t('エラーが発生しました', 'An error occurred'))
    } finally {
      setActionLoading(null)
    }
  }

  if (loading) {
    return <p className="text-sm text-muted-foreground p-4">{t('読み込み中...', 'Loading...')}</p>
  }

  if (error) {
    return <p className="text-sm text-destructive p-4">{error}</p>
  }

  if (requests.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-border p-8 text-center">
        <p className="text-sm text-muted-foreground">{t('申請はまだありません', 'No requests yet')}</p>
      </div>
    )
  }

  return (
    <ScrollArea className="h-full">
      <div className="space-y-3 p-1">
        {requests.map((request) => (
          <div key={request.id} className="rounded-lg border border-border bg-card p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium">
                {requestTypeLabels[request.request_type]}
              </span>
              <span className={[
                'text-xs px-2 py-0.5 rounded-full font-medium',
                request.status === 'pending' ? 'bg-amber-100 text-amber-700' :
                request.status === 'approved' ? 'bg-green-100 text-green-700' :
                request.status === 'rejected' ? 'bg-red-100 text-red-700' :
                'bg-slate-100 text-slate-600',
              ].join(' ')}>
                {statusLabels[request.status]}
              </span>
            </div>

            {request.message && (
              <p className="text-sm text-muted-foreground">{request.message}</p>
            )}

            {request.due_date && (
              <p className="text-xs text-muted-foreground">{t(`希望期限: ${request.due_date}`, `Desired due date: ${request.due_date}`)}</p>
            )}

            {request.rejection_reason && (
              <p className="text-xs text-destructive">{t(`却下理由: ${request.rejection_reason}`, `Rejection reason: ${request.rejection_reason}`)}</p>
            )}

            <p className="text-xs text-muted-foreground">
              {t('申請日: ', 'Submitted: ')}{formatLocalizedDate(request.created_at, locale)}
            </p>

            {request.status === 'pending' && (
              <div className="space-y-2 pt-1">
                {rejectingId === request.id ? (
                  <div className="space-y-2">
                    <textarea
                      value={rejectionReason}
                      onChange={(e) => setRejectionReason(e.target.value)}
                      placeholder={t('却下理由（任意）', 'Rejection reason (optional)')}
                      rows={2}
                      className="w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 resize-none"
                    />
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="destructive"
                        onClick={() => void handleReject(request.id)}
                        disabled={actionLoading === request.id}
                      >
                        {actionLoading === request.id ? t('処理中...', 'Processing...') : t('却下を確定', 'Confirm Rejection')}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => { setRejectingId(null); setRejectionReason('') }}
                        disabled={actionLoading === request.id}
                      >
                        {t('キャンセル', 'Cancel')}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      onClick={() => void handleApprove(request.id)}
                      disabled={actionLoading === request.id}
                    >
                      {actionLoading === request.id ? t('処理中...', 'Processing...') : t('承認', 'Approve')}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setRejectingId(request.id)}
                      disabled={actionLoading === request.id}
                    >
                      {t('却下', 'Reject')}
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </ScrollArea>
  )
}
