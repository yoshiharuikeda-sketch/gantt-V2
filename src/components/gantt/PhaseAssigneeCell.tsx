'use client'

import { useState } from 'react'
import { useTaskStore } from '@/store/taskStore'
import { useProjectStore } from '@/store/projectStore'
import type { Task } from '@/types'

export function PhaseAssigneeCell({ task }: { task: Task }) {
  const upsertTask = useTaskStore(s => s.upsertTask)
  const members = useProjectStore(s => s.members)
  const role = useProjectStore(s => s.currentUserRole)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const admin = role === 'owner' || role === 'editor'

  async function save(assigneeId: string) {
    setBusy(true); setError('')
    try {
      const res = await fetch('/api/tasks', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: task.id, version: task.version, assignee_id: assigneeId || null }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error ?? '担当を保存できませんでした。')
      upsertTask(json.data)
    } catch (err) { setError(err instanceof Error ? err.message : '保存に失敗しました。') }
    finally { setBusy(false) }
  }

  const selected = members.find(m => m.user_id === task.assignee_id)
  return <div className="w-full min-w-0" onMouseDown={e => e.stopPropagation()}
    onClick={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()}>
    <div className="flex items-center gap-1">
      {admin ? <select aria-label={`${task.name}の担当`} value={task.assignee_id ?? ''}
        disabled={busy} onChange={e => void save(e.target.value)} className="min-w-0 w-full text-xs bg-transparent">
        <option value="">未設定</option>
        {task.assignee_id && !selected && <option value={task.assignee_id}>以前の担当者</option>}
        {members.map(m => <option key={m.user_id} value={m.user_id}>
          {m.profiles?.display_name || m.profiles?.email || '参加者'}{m.role === 'vendor' ? '（ベンダー）' : ''}
        </option>)}
      </select> : <span className="truncate text-xs" title={selected?.profiles?.display_name ?? ''}>
        {selected?.profiles?.display_name || selected?.profiles?.email || (task.assignee_id ? '担当者' : '未設定')}
      </span>}
    </div>
    {error && <span role="alert" className="block truncate text-[10px] text-red-600" title={error}>{error}</span>}
  </div>
}
