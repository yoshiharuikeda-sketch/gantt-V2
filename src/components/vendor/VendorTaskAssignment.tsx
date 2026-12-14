'use client'

import { useMemo, useState } from 'react'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { Task, ProjectVendorCompany } from '@/types'
import { taskCompanyAssignments } from '@/lib/utils/taskCompanyAssignment'
import { orderHierarchy } from '@/lib/utils/taskHierarchy'
import { useT } from '@/components/i18n/LocaleController'

interface VendorTaskAssignmentProps {
  tasks: Task[]
  companies: ProjectVendorCompany[]
  onAssign: (taskId: string, companyId: string | null) => Promise<void>
}

export function VendorTaskAssignment({
  tasks,
  companies,
  onAssign,
}: VendorTaskAssignmentProps) {
  const t = useT()
  const [loadingTaskIds, setLoadingTaskIds] = useState<Set<string>>(new Set())
  const [errorTaskIds, setErrorTaskIds] = useState<Map<string, string>>(new Map())

  const assignments = useMemo(() => taskCompanyAssignments(tasks), [tasks])

  async function handleAssign(taskId: string, value: string | null) {
    const companyId = value === '__none__' || value === null ? null : value
    setLoadingTaskIds((prev) => new Set(prev).add(taskId))
    setErrorTaskIds((prev) => {
      const next = new Map(prev)
      next.delete(taskId)
      return next
    })
    try {
      await onAssign(taskId, companyId)
    } catch (err) {
      console.error('Failed to assign vendor to task:', err)
      const message = err instanceof Error ? err.message : t('割当に失敗しました', 'Failed to assign company')
      setErrorTaskIds((prev) => new Map(prev).set(taskId, message))
    } finally {
      setLoadingTaskIds((prev) => {
        const next = new Set(prev)
        next.delete(taskId)
        return next
      })
    }
  }

  return (
    <div className="overflow-hidden rounded-lg border bg-background">
      <Table className="min-w-[480px] table-fixed">
        <TableHeader className="bg-muted/60">
          <TableRow>
            <TableHead className="px-3">{t('タスク名', 'Task Name')}</TableHead>
            <TableHead className="w-64 border-l px-3 sm:w-80">{t('担当会社', 'Assigned Company')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {orderHierarchy(tasks).map((task) => {
            const assignment = assignments.get(task.id)
            const company = companies.find(company => company.id === assignment?.companyId)
            const parentCompany = companies.find(company => company.id === assignments.get(task.parent_task_id ?? '')?.companyId)
            return (
              <TableRow key={task.id}>
                <TableCell className="whitespace-normal break-words px-3 py-1.5 font-medium">
                  <div style={{ paddingLeft: task.depth * 16 }}>{task.name}</div>
                </TableCell>
                <TableCell className="border-l px-3 py-1.5">
                  <div className="space-y-1">
                    <Select
                      value={task.assigned_company_id ?? (task.assignee_id ? '__legacy__' : '__none__')}
                      onValueChange={(value) => handleAssign(task.id, value as string | null)}
                      disabled={loadingTaskIds.has(task.id)}
                    >
                      <SelectTrigger size="sm" className="w-full bg-background" aria-label={t(`${task.name}の担当会社`, `Assigned company for ${task.name}`)}>
                        <SelectValue className={assignment?.inherited ? 'text-muted-foreground' : undefined}>{company
                          ? company.name
                          : task.assignee_id ? t('個人担当（会社に変更可能）', 'Individual assignee (can change to company)') : t('未割当', 'Unassigned')}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none__"><span className={parentCompany ? 'text-muted-foreground' : undefined}>{parentCompany?.name ?? t('未割当', 'Unassigned')}</span></SelectItem>
                        {task.assignee_id && <SelectItem value="__legacy__" disabled>{t('個人担当（会社に変更可能）', 'Individual assignee (can change to company)')}</SelectItem>}
                        {companies.map(company => <SelectItem key={company.id} value={company.id}>{company.name}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    {errorTaskIds.get(task.id) && (
                      <p className="text-xs text-destructive">{errorTaskIds.get(task.id)}</p>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            )
          })}
          {tasks.length === 0 && (
            <TableRow>
              <TableCell colSpan={2} className="text-center text-muted-foreground py-6">
                {t('タスクがありません', 'No tasks found')}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  )
}
