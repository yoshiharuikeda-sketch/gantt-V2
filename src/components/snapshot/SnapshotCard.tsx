'use client'

import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { useLocale, useT } from '@/components/i18n/LocaleController'
import { formatLocalizedDateTime } from '@/lib/i18n/locale'
import { formatDateTime } from '@/lib/utils/dateUtils'
import type { Snapshot } from '@/types'

interface SnapshotCardProps {
  snapshot: Snapshot
  onDelete: () => void
  canDelete: boolean
}

export function SnapshotCard({
  snapshot,
  onDelete,
  canDelete,
}: SnapshotCardProps) {
  const locale = useLocale()
  const t = useT()

  async function handleDelete() {
    const confirmed = window.confirm(t(
      `「${snapshot.name}」を削除しますか？この操作は元に戻せません。`,
      `Delete "${snapshot.name}"? This action cannot be undone.`,
    ))
    if (!confirmed) return

    try {
      const res = await fetch(`/api/snapshots/${snapshot.id}`, {
        method: 'DELETE',
      })
      if (!res.ok) {
        const body = await res.json() as { error?: string }
        alert(body.error ?? t('削除に失敗しました', 'Failed to delete snapshot'))
        return
      }
      onDelete()
    } catch {
      alert(t('削除中にエラーが発生しました', 'An error occurred while deleting'))
    }
  }

  return (
    <div className="flex items-start justify-between gap-4 rounded-lg border border-border bg-card p-4">
      <div className="flex-1 min-w-0 space-y-1">
        <div className="flex items-center gap-2">
          <p className="font-medium text-sm truncate">{snapshot.name}</p>
          <Badge variant="secondary">
            {locale === 'en'
              ? `${snapshot.task_snapshots.length} task${snapshot.task_snapshots.length === 1 ? '' : 's'}`
              : `${snapshot.task_snapshots.length} タスク`}
          </Badge>
        </div>
        {snapshot.description && (
          <p className="text-xs text-muted-foreground line-clamp-2">{snapshot.description}</p>
        )}
        <p className="text-xs text-muted-foreground">
          {locale === 'en' ? formatLocalizedDateTime(snapshot.created_at, 'en') : formatDateTime(snapshot.created_at)}
        </p>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <Link className="rounded-md border px-3 py-2 text-sm hover:bg-slate-50" href={`/projects/${snapshot.project_id}?compare=${snapshot.id}`}>{t('この時点と比較', 'Compare')}</Link>
        <Link className="rounded-md bg-indigo-600 px-3 py-2 text-sm text-white hover:bg-indigo-700" href={`/projects/${snapshot.project_id}/snapshots/${snapshot.id}`}>{t('開く', 'Open')}</Link>
        {canDelete && (
          <Button
            variant="destructive"
            size="sm"
            onClick={handleDelete}
          >
            {t('削除', 'Delete')}
          </Button>
        )}
      </div>
    </div>
  )
}
