'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { inAssignedScope } from '@/lib/utils/taskResponsibility'
import { orderHierarchy } from '@/lib/utils/taskHierarchy'
import type { MemberWithProfile, Task } from '@/types'

export function VendorViewScope({ member, tasks, onSaved }: {
  member: MemberWithProfile
  tasks: Task[]
  onSaved: (member: MemberWithProfile) => void
}) {
  const [custom, setCustom] = useState(member.vendor_view_task_ids != null)
  const [ids, setIds] = useState<string[]>(member.vendor_view_task_ids ?? [])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const rows = orderHierarchy(tasks).map(task => ({ ...task, assigned: inAssignedScope(task.id, member.user_id, tasks) }))
  const selectableTasks = rows.filter(task => !task.assigned)
  const selectableIds = new Set(selectableTasks.map(task => task.id))
  const available = member.vendor_view_task_ids !== undefined
  async function save() {
    if (!available) return
    setBusy(true); setError(''); setMessage('')
    try {
      const response = await fetch('/api/members', { method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: member.id, vendor_view_task_ids: custom ? ids.filter(id => selectableIds.has(id)) : null }) })
      const json = await response.json()
      if (!response.ok) throw new Error(json.error ?? '閲覧範囲を保存できませんでした。')
      onSaved({ ...member, ...json.data })
      setMessage('閲覧範囲を保存しました。')
    } catch (error) { setError(error instanceof Error ? error.message : '保存できませんでした。') }
    finally { setBusy(false) }
  }
  return <div className="rounded-lg border p-4 space-y-3">
    <h4 className="text-sm font-medium">{member.profiles?.display_name ?? member.profiles?.email ?? 'ベンダー'}</h4>
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={custom} disabled={busy} onChange={event => { setCustom(event.target.checked); setMessage('') }} />
      担当外の工程に閲覧権限を追加する
    </label>
    {!custom && <p className="text-xs text-muted-foreground">担当タスクとその配下は常に閲覧できます。</p>}
    {custom && <>
      <p className="text-xs text-muted-foreground">選択した工程とその配下を追加で閲覧できます。担当タスクとその配下はチェック済みで固定され、変更できません。編集権限は増えません。</p>
      {selectableTasks.length === 0 && <p className="text-xs text-muted-foreground">追加できる担当外の工程はありません。</p>}
      <div className="max-h-64 overflow-auto space-y-1">
        {rows.map(task => <label key={task.id} className="flex items-center gap-2 text-sm py-1" style={{ paddingLeft: task.depth * 16 }}>
          <input type="checkbox" disabled={busy || task.assigned} checked={task.assigned || ids.includes(task.id)} onChange={event => {
            setIds(prev => event.target.checked ? [...prev, task.id] : prev.filter(id => id !== task.id)); setMessage('')
          }} />{task.name || '名称未設定'}
          {task.assigned && <span className="text-xs text-muted-foreground">担当範囲（変更不可）</span>}
        </label>)}
      </div>
    </>}
    <Button size="sm" disabled={busy || !available} onClick={() => void save()}>{busy ? '保存中…' : '閲覧範囲を保存'}</Button>
    {!available && <p className="text-xs text-muted-foreground">閲覧範囲の保存は、機能の有効化後に利用できます。</p>}
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    {message && <p role="status" className="text-sm text-green-600">{message}</p>}
  </div>
}
