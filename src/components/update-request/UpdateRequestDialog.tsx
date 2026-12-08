'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useLocale, useT } from '@/components/i18n/LocaleController'
import type { RequestType } from '@/types/database'

interface UpdateRequestDialogProps {
  taskId: string
  taskName: string
  projectId: string
}

const JA_REQUEST_TYPE_LABELS: Record<RequestType, string> = {
  schedule: 'スケジュール変更',
  progress: '進捗更新',
  status: 'ステータス変更',
  general: 'その他',
}

const EN_REQUEST_TYPE_LABELS: Record<RequestType, string> = {
  schedule: 'Schedule Change',
  progress: 'Progress Update',
  status: 'Status Change',
  general: 'Other',
}

export function UpdateRequestDialog({ taskId, taskName, projectId }: UpdateRequestDialogProps) {
  const locale = useLocale()
  const t = useT()
  const requestTypeLabels = locale === 'en' ? EN_REQUEST_TYPE_LABELS : JA_REQUEST_TYPE_LABELS
  const [open, setOpen] = useState(false)
  const [requestType, setRequestType] = useState<RequestType>('general')
  const [message, setMessage] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError(null)

    try {
      const res = await fetch('/api/update-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          task_id: taskId,
          project_id: projectId,
          request_type: requestType,
          message: message.trim() || undefined,
          due_date: dueDate || undefined,
        }),
      })

      if (!res.ok) {
        const body = await res.json() as { error?: string }
        throw new Error(body.error ?? t('申請の送信に失敗しました', 'Failed to submit request'))
      }

      setMessage('')
      setDueDate('')
      setRequestType('general')
      setOpen(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('エラーが発生しました', 'An error occurred'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" size="sm">{t('変更申請', 'Request Change')}</Button>} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t(`変更申請: ${taskName}`, `Change Request: ${taskName}`)}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="request-type">{t('申請種別', 'Request Type')}</Label>
            <Select
              value={requestType}
              onValueChange={(v) => {
                if (v !== null && Object.keys(requestTypeLabels).includes(v)) {
                  setRequestType(v as RequestType)
                }
              }}
            >
              <SelectTrigger id="request-type" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.entries(requestTypeLabels) as [RequestType, string][]).map(([value, label]) => (
                  <SelectItem key={value} value={value}>{label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="request-message">{t('メッセージ（任意）', 'Message (optional)')}</Label>
            <textarea
              id="request-message"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={t('変更内容や理由を入力...', 'Describe the requested change or reason...')}
              rows={4}
              className="w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 resize-none"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="request-due-date">{t('希望期限（任意）', 'Desired Due Date (optional)')}</Label>
            <input
              id="request-due-date"
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
            />
          </div>
          {error && (
            <p className="text-sm text-destructive">{error}</p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={loading}
            >
              {t('キャンセル', 'Cancel')}
            </Button>
            <Button type="submit" disabled={loading}>
              {loading ? t('送信中...', 'Submitting...') : t('申請を送信', 'Submit Request')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
