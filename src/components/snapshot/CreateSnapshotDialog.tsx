'use client'

import { useState } from 'react'
import { BookmarkPlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useT } from '@/components/i18n/LocaleController'
import { useSnapshotStore } from '@/store/snapshotStore'
import type { Snapshot } from '@/types'

interface CreateSnapshotDialogProps {
  projectId: string
  triggerClassName?: string
  onCreated: (snapshot: Snapshot) => void
}

export function CreateSnapshotDialog({ projectId, onCreated, triggerClassName }: CreateSnapshotDialogProps) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const addSnapshot = useSnapshotStore((s) => s.addSnapshot)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) return

    setLoading(true)
    setError(null)

    try {
      const res = await fetch('/api/snapshots', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          project_id: projectId,
          name: name.trim(),
          description: description.trim() || undefined,
        }),
      })

      if (!res.ok) {
        const body = await res.json() as { error?: string }
        throw new Error(body.error ?? t('保存に失敗しました', 'Failed to save snapshot'))
      }

      const body = await res.json() as { data: string }
      const snapshotId = body.data

      // 作成されたスナップショットを取得
      const snapshotRes = await fetch(`/api/snapshots?projectId=${projectId}`)
      if (!snapshotRes.ok) {
        throw new Error(t('保存内容の取得に失敗しました', 'Failed to load saved snapshot'))
      }
      const snapshotBody = await snapshotRes.json() as { data: Snapshot[] }
      const created = snapshotBody.data.find((s) => s.id === snapshotId)

      if (created) {
        addSnapshot(created)
        onCreated(created)
      }

      setName('')
      setDescription('')
      setOpen(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('エラーが発生しました', 'An error occurred'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" size="sm" className={triggerClassName}><BookmarkPlus aria-hidden="true" className="h-4 w-4" />{t('版を保存', 'Save Version')}</Button>} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('版を保存', 'Save Version')}</DialogTitle>
          <p className="text-xs text-slate-500">{t('現在の工程表を保存します。比較で選択した過去の工程表は変更しません。', 'Saves a version of the current schedule. Previously saved versions remain unchanged.')}</p>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="snapshot-name">{t('版の名前 *', 'Version Name *')}</Label>
            <Input
              id="snapshot-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('例: 9月末 定例版', 'e.g., End of September Version')}
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="snapshot-description">{t('メモ（任意）', 'Notes (Optional)')}</Label>
            <textarea
              id="snapshot-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t('保存内容の説明を入力...', 'Enter notes about this snapshot...')}
              rows={3}
              className="w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 resize-none"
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
            <Button type="submit" disabled={loading || !name.trim()}>
              {loading ? t('保存中...', 'Saving...') : t('保存', 'Save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
