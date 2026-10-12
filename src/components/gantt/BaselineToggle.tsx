'use client'

import Link from 'next/link'
import { ChevronDown, History } from 'lucide-react'
import { usePermissions } from '@/hooks/usePermissions'
import { useProjectStore } from '@/store/projectStore'
import { CreateSnapshotDialog } from '@/components/snapshot/CreateSnapshotDialog'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from '@/components/ui/dropdown-menu'

export function BaselineToggle() {
  const permissions = usePermissions()
  const currentProject = useProjectStore((s) => s.currentProject)
  if (!currentProject || !permissions.canCreateSnapshot) return null
  return <div className="inline-flex" role="group" aria-label="工程表の保存">
    <CreateSnapshotDialog projectId={currentProject.id} onCreated={() => {}} triggerClassName="rounded-r-none" />
    <DropdownMenu>
      <DropdownMenuTrigger aria-label="保存メニューを開く" render={<Button size="sm" className="rounded-l-none border-l border-white/25 px-2" />}>
        <ChevronDown className="h-4 w-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-36">
        <DropdownMenuItem render={<Link href={`/projects/${currentProject.id}/snapshots`} />}>
          <History className="h-4 w-4" />報告履歴
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  </div>
}
