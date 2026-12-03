'use client'

import { taskRequest } from '@/lib/taskMutationClient'
import { useState } from 'react'
import { useTaskStore } from '@/store/taskStore'
import { useProjectStore } from '@/store/projectStore'
import type { Task } from '@/types'

export function PhaseAssigneeCell({ task, emptyLabel = '未設定' }: { task: Task; emptyLabel?: string }) {
  const upsertTask = useTaskStore(s => s.upsertTask)
  const companies = useProjectStore(s => s.vendorCompanies)
  const members = useProjectStore(s => s.members)
  const role = useProjectStore(s => s.currentUserRole)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const admin = task.assigned_company_id !== undefined && (role === 'owner' || role === 'editor')

  async function save(value: string) {
    setBusy(true); setError('')
    upsertTask({ ...task, assignee_id: value.startsWith('person:') ? value.slice(7) : null, assigned_company_id: value.startsWith('company:') ? value.slice(8) : null })
    try {
      const res = await taskRequest('/api/tasks', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: task.id, version: task.version, assignee_id: value.startsWith('person:') ? value.slice(7) : null, assigned_company_id: value.startsWith('company:') ? value.slice(8) : null }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error ?? '担当を保存できませんでした。')
      upsertTask(json.data)
    } catch (err) { upsertTask(task); setError(err instanceof Error ? err.message : '保存に失敗しました。') }
    finally { setBusy(false) }
  }

  const company = companies.find(c => c.id === task.assigned_company_id)
  const selected = members.find(m => m.user_id === task.assignee_id)
  return <div className="w-full min-w-0" onMouseDown={e => e.stopPropagation()}
    onClick={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()}>
    <div className="flex items-center gap-1">
      {admin ? <select aria-label={`${task.name}の担当`} value={task.assigned_company_id ? `company:${task.assigned_company_id}` : task.assignee_id ? `person:${task.assignee_id}` : ''}
        disabled={busy} onChange={e => void save(e.target.value)} className="min-w-0 w-full text-xs bg-transparent">
        <option value="">{emptyLabel}</option>
        {task.assignee_id && !selected && <option value={`person:${task.assignee_id}`}>以前の担当者</option>}
        {companies.map(c => <option key={c.id} value={`company:${c.id}`}>{c.name}（会社）</option>)}
        {selected?.role === 'vendor' && <option value={`person:${selected.user_id}`} disabled>旧個人担当（会社を再設定）</option>}
        {members.filter(m => m.role !== 'vendor').map(m => <option key={m.user_id} value={`person:${m.user_id}`}>
          {m.profiles?.display_name || m.profiles?.email || '参加者'}
        </option>)}
      </select> : <span className="truncate text-xs" title={company?.name ?? selected?.profiles?.display_name ?? ''}>
        {company?.name || selected?.profiles?.display_name || selected?.profiles?.email || (task.assignee_id ? '担当者' : emptyLabel)}
      </span>}
    </div>
    {error && <span role="alert" className="block truncate text-[10px] text-red-600" title={error}>{error}</span>}
  </div>
}
