'use client'

import { useMemo } from 'react'
import { useProjectStore } from '@/store/projectStore'
import { useTaskStore } from '@/store/taskStore'
import { taskCompanyAssignments } from '@/lib/utils/taskCompanyAssignment'
import type { Task } from '@/types'

export function TaskResponsibleName({ task }: { task: Task }) {
  const tasks = useTaskStore(state => state.tasks)
  const companies = useProjectStore(state => state.vendorCompanies)
  const members = useProjectStore(state => state.members)
  const assignments = useMemo(() => taskCompanyAssignments(tasks), [tasks])
  const assignment = assignments.get(task.id)
  const company = companies.find(item => item.id === assignment?.companyId)
  const name = company?.name ?? members.find(member => member.user_id === task.vendor_id)?.profiles?.display_name ?? ''
  return <span className={`block truncate text-xs ${assignment?.inherited ? 'text-muted-foreground/60' : ''}`} title={name}>{name}</span>
}
