'use client'

import { normalizeProgressReport } from '@/lib/utils/progressReporting'
import { aggregateTaskStatuses } from '@/lib/utils/taskStatus'
import { sideTaskInput } from '@/lib/utils/sideTasks'

import { parseDelayDays } from '@/lib/utils/delayDays'
import { taskRequest } from '@/lib/taskMutationClient'
import { useState, useEffect } from 'react'
import { canEditAssignedTask } from '@/lib/utils/taskResponsibility'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useTaskStore } from '@/store/taskStore'
import { useProjectStore } from '@/store/projectStore'
import { useLocale, useT } from '@/components/i18n/LocaleController'
import type { Task, TaskStatus } from '@/types/database'

const STATUS_LABELS: Record<TaskStatus, { ja: string; en: string }> = {
  not_started: { ja: '未着手', en: 'Not Started' },
  in_progress: { ja: '進行中', en: 'In Progress' },
  completed: { ja: '完了', en: 'Completed' },
  blocked: { ja: 'ブロック中', en: 'Blocked' },
}

const STATUS_OPTIONS: TaskStatus[] = ['not_started', 'in_progress', 'completed', 'blocked']

interface TaskDetailModalProps {
  task: Task
  open: boolean
  onClose: () => void
}

type FormState = {
  name: string
  description: string
  status: TaskStatus
  start_date: string
  end_date: string
  delay_days: string
  progress: number
  phase_id: string
  assignee_id: string
  assigned_company_id: string
}

function toFormState(task: Task): FormState {
  return {
    name: task.name,
    description: task.description ?? '',
    status: task.status,
    start_date: task.start_date ?? '',
    end_date: task.end_date ?? '',
    delay_days: task.delay_days == null ? '' : String(task.delay_days),
    progress: task.progress,
    phase_id: task.phase_id ?? '',
    assignee_id: task.assignee_id ?? '',
    assigned_company_id: task.assigned_company_id ?? '',
  }
}

export function TaskDetailModal({ task, open, onClose }: TaskDetailModalProps) {
  const locale = useLocale()
  const t = useT()
  const allTasks = useTaskStore(s => s.tasks)
  const currentUserId = useProjectStore(s => s.currentUserId)
  const companies = useProjectStore(s => s.vendorCompanies)
  const members = useProjectStore((s) => s.members)
  const permissions = useProjectStore((s) => s.permissions)
  const updateTask = useTaskStore((s) => s.updateTask)

  const [form, setForm] = useState<FormState>(() => toFormState(task))
  const [reportSource, setReportSource] = useState<'progress' | 'delay_days' | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setForm(toFormState(task))
    setReportSource(null)
    setError(null)
  }, [task])

  const isPhase = allTasks.some(child => child.parent_task_id === task.id)
  const admin = permissions?.role === 'owner' || permissions?.role === 'editor'
  const canEdit = !!permissions && canEditAssignedTask(permissions.role, currentUserId, task, allTasks)
  const resolvedStatus = isPhase ? (aggregateTaskStatuses(allTasks).find(t => t.id === task.id)?.status ?? task.status) : form.status

  function isDisabled(field: 'name' | 'description' | 'status' | 'dates' | 'progress' | 'delay_days' | 'phase_id' | 'assignee_id' | 'assigned_company_id'): boolean {
    if ((field === 'dates' || field === 'status' || field === 'progress' || field === 'delay_days') && isPhase) return true
    if (field === 'assignee_id') return !admin
    if (field === 'assigned_company_id' || field === 'phase_id') return !admin
    if (!canEdit) return true
    return false
  }


  function setField<K extends keyof FormState>(key: K, value: FormState[K]) {
    if (key === 'progress' || key === 'delay_days') setReportSource(key)
    setForm(prev => {
      const next = { ...prev, [key]: value }
      const patch = key === 'progress' ? { progress: next.progress } : key === 'delay_days' ? { delay_days: parseDelayDays(next.delay_days) } : {}
      const report = normalizeProgressReport({ ...task, start_date: next.start_date || null, end_date: next.end_date || null }, patch)
      return { ...next, progress: report.progress ?? next.progress, delay_days: report.delay_days === undefined ? next.delay_days : report.delay_days === null ? '' : String(report.delay_days) }
    })
  }


  async function handleSave() {
    const delayDays = parseDelayDays(form.delay_days)
    if (!isPhase && delayDays === undefined) { setError(t('遅延日数は整数で入力してください。', 'Enter whole days.')); return }
    setLoading(true)
    setError(null)

    let nameInput: { name: string; is_side_task?: boolean }
    try { nameInput = sideTaskInput({ name: form.name }) }
    catch (error) { setLoading(false); setError(error instanceof Error ? error.message : '入力内容を確認してください。'); return }
    const updates: Partial<Task> = {
      ...nameInput,
      description: form.description || null,
      ...(!isPhase ? { status: form.status } : {}),
      start_date: form.start_date || null,
      end_date: form.end_date || null,
      ...(!isPhase && reportSource ? normalizeProgressReport({ ...task, start_date: form.start_date || null, end_date: form.end_date || null }, reportSource === 'progress' ? { progress: form.progress } : { delay_days: delayDays }) : {}),
      assignee_id: form.assignee_id || null,
      ...(task.assigned_company_id !== undefined ? { assigned_company_id: form.assigned_company_id || null } : {}),
    }

    // Optimistic update
    updateTask(task.id, updates)

    try {
      const res = await taskRequest('/api/tasks', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: task.id, version: task.version, ...updates }),
      })

      if (!res.ok) {
        const body = await res.json() as { error?: string }
        throw new Error(body.error ?? t('保存に失敗しました', 'Failed to save'))
      }

      const body = await res.json() as { data: Task }
      updateTask(task.id, body.data)
      onClose()
    } catch (err) {
      updateTask(task.id, {
        name: task.name,
        is_side_task: task.is_side_task,
        description: task.description,
        status: task.status,
        start_date: task.start_date,
        end_date: task.end_date,
        delay_days: task.delay_days,
        progress: task.progress,
        phase_id: task.phase_id,
        assignee_id: task.assignee_id,
        assigned_company_id: task.assigned_company_id,
      })
      setError(err instanceof Error ? err.message : t('エラーが発生しました', 'An error occurred'))
    } finally {
      setLoading(false)
    }
  }

  const readOnly = !canEdit

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose() }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('タスク詳細', 'Task Details')}</DialogTitle>
        </DialogHeader>

        <div className="grid gap-4 py-2">
          <div className="grid gap-1.5">
            <Label htmlFor="task-name">{t('タスク名', 'Task Name')}</Label>
            <Input
              id="task-name"
              value={form.name}
              onChange={(e) => setField('name', e.target.value)}
              disabled={isDisabled('name') || loading}
            />
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="task-description">{t('説明', 'Description')}</Label>
            <textarea
              id="task-description"
              value={form.description}
              onChange={(e) => setField('description', e.target.value)}
              disabled={isDisabled('description') || loading}
              rows={3}
              className="w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 resize-none"
            />
          </div>

          <div className="grid gap-1.5">
            <Label>{t('ステータス', 'Status')}</Label>
            <Select
              value={resolvedStatus}
              onValueChange={(v) => { if (v !== null) setField('status', v as TaskStatus) }}
              disabled={isDisabled('status') || loading}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STATUS_OPTIONS.map((s) => (
                  <SelectItem key={s} value={s}>{STATUS_LABELS[s][locale]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="grid gap-1.5">
              <Label htmlFor="task-start">{t('開始日', 'Start Date')}</Label>
              <input
                id="task-start"
                type="date"
                value={form.start_date}
                onChange={(e) => setField('start_date', e.target.value)}
                disabled={isDisabled('dates') || loading}
                className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="task-end">{t('終了日', 'End Date')}</Label>
              <input
                id="task-end"
                type="date"
                value={form.end_date}
                onChange={(e) => setField('end_date', e.target.value)}
                disabled={isDisabled('dates') || loading}
                className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
              />
            </div>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="task-delay-days">{t('遅延日数（＋遅延／−前倒し）', 'Delay days (+ late / − early)')}</Label>
            <Input id="task-delay-days" value={isPhase ? '' : form.delay_days}
              onChange={event => setField('delay_days', event.target.value)}
              placeholder={isPhase ? t('対象外', 'N/A') : t('空欄：未報告、0：予定どおり', 'Blank: unreported, 0: on schedule')}
              disabled={isDisabled('delay_days') || loading} />
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="task-progress">{t('進捗率（0〜100）', 'Progress (0–100)')}</Label>
            <Input
              id="task-progress"
              type="number"
              min={0}
              max={100}
              value={isPhase ? '' : form.progress}
              placeholder={isPhase ? t('対象外', 'N/A') : undefined}
              onChange={(e) => setField('progress', Math.min(100, Math.max(0, parseInt(e.target.value, 10) || 0)))}
              disabled={isDisabled('progress') || loading}
            />
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="task-assignment">{t('担当', 'Assignee')}</Label>
            <select id="task-assignment" className="w-full rounded border bg-background p-2 text-sm"
              value={form.assigned_company_id ? `company:${form.assigned_company_id}` : form.assignee_id ? `person:${form.assignee_id}` : ''}
              disabled={!admin || loading || task.assigned_company_id === undefined} onChange={event => {
                const value = event.target.value
                setForm(prev => ({ ...prev, assignee_id: value.startsWith('person:') ? value.slice(7) : '',
                  assigned_company_id: value.startsWith('company:') ? value.slice(8) : '' }))
              }}>
              <option value="">{t('未設定', 'Unassigned')}</option>
              {companies.map(company => <option key={company.id} value={`company:${company.id}`}>{t(`${company.name}（会社）`, `${company.name} (Company)`)}</option>)}
              {form.assignee_id && !members.some(m => m.user_id === form.assignee_id && m.role !== 'vendor') &&
                <option value={`person:${form.assignee_id}`} disabled>{t('旧個人担当（会社を再設定）', 'Legacy individual (reassign company)')}</option>}
              {members.filter(m => m.role !== 'vendor').map(member => <option key={member.user_id} value={`person:${member.user_id}`}>
                {member.profiles?.display_name || member.profiles?.email || t('参加者', 'Member')}
              </option>)}
            </select>
          </div>

          {error && (
            <p role="alert" className="text-sm text-destructive">{error}</p>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={loading}>
            {t('キャンセル', 'Cancel')}
          </Button>
          {!readOnly && (
            <Button onClick={handleSave} disabled={loading}>
              {loading ? t('保存中...', 'Saving...') : t('保存', 'Save')}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
