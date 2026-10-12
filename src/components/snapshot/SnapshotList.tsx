'use client'

import { useEffect } from 'react'
import { ScrollArea } from '@/components/ui/scroll-area'
import { useSnapshotStore } from '@/store/snapshotStore'
import { usePermissions } from '@/hooks/usePermissions'
import { SnapshotCard } from './SnapshotCard'
import type { Snapshot } from '@/types'

interface SnapshotListProps {
  initialSnapshots: Snapshot[]
}

export function SnapshotList({ initialSnapshots }: SnapshotListProps) {
  const setSnapshots = useSnapshotStore((s) => s.setSnapshots)
  const snapshots = useSnapshotStore((s) => s.snapshots)
  const removeSnapshot = useSnapshotStore((s) => s.removeSnapshot)
  const permissions = usePermissions()

  useEffect(() => {
    setSnapshots(initialSnapshots)
  }, [initialSnapshots, setSnapshots])

  function handleDelete(snapshotId: string) {
    removeSnapshot(snapshotId)
  }

  return (
    <div className="space-y-4">
      {snapshots.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border p-8 text-center">
          <p className="text-sm text-muted-foreground">報告履歴はありません</p>
          {permissions.canCreateSnapshot && (
            <p className="text-xs text-muted-foreground mt-1">
              現在の工程表の「報告時点を保存」ボタンから保存できます
            </p>
          )}
        </div>
      ) : (
        <ScrollArea className="h-[calc(100vh-16rem)]">
          <div className="space-y-2 pr-4">
            {snapshots.map((snapshot) => (
              <SnapshotCard
                key={snapshot.id}
                snapshot={snapshot}
                onDelete={() => handleDelete(snapshot.id)}
                canDelete={permissions.canDelete}
              />
            ))}
          </div>
        </ScrollArea>
      )}
    </div>
  )
}
