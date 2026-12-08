'use client'

import { usePermissions } from '@/hooks/usePermissions'
import { useProjectStore } from '@/store/projectStore'
import { CreateSnapshotDialog } from '@/components/snapshot/CreateSnapshotDialog'

export function BaselineToggle() {
  const permissions = usePermissions()
  const currentProject = useProjectStore((s) => s.currentProject)
  if (!currentProject || !permissions.canCreateSnapshot) return null
  return <CreateSnapshotDialog projectId={currentProject.id} onCreated={() => {}} />
}
