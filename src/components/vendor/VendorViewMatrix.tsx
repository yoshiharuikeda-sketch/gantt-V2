'use client'

import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { orderHierarchy } from '@/lib/utils/taskHierarchy'
import { ancestorIds, companyViewScopeState } from '@/lib/utils/vendorViewMatrix'
import type { ProjectVendorCompany, Task } from '@/types'

type Props = { projectId: string; companies: ProjectVendorCompany[]; tasks: Task[]; onSaved: (member: ProjectVendorCompany) => void }
const nameOf = (member: ProjectVendorCompany) => member.name

export function VendorViewMatrix({ projectId, companies, tasks, onSaved }: Props) {
  const [drafts, setDrafts] = useState<Record<string, string[] | null>>({})
  const [query, setQuery] = useState('')
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const vendors = companies
  const visibleVendors = vendors.filter(member => nameOf(member).toLowerCase().includes(query.toLowerCase()))
  const byId = useMemo(() => new Map(tasks.map(task => [task.id, task])), [tasks])
  const parents = new Set(tasks.map(task => task.parent_task_id))
  const rows = orderHierarchy(tasks).filter(task => !ancestorIds(task.parent_task_id, byId).some(id => collapsed.has(id)))
  const valueOf = (member: ProjectVendorCompany) => Object.hasOwn(drafts, member.id) ? drafts[member.id] : member.view_task_ids ?? null
  const changed = vendors.filter(member => {
    const saved = member.view_task_ids ?? null
    const draft = valueOf(member)
    return JSON.stringify(saved?.slice().sort()) !== JSON.stringify(draft?.slice().sort())
  })
  const changedIds = new Set(changed.map(member => member.id))

  function update(member: ProjectVendorCompany, ids: string[] | null) {
    setDrafts(prev => ({ ...prev, [member.id]: ids }))
    setMessage(''); setError('')
  }

  async function save() {
    setBusy(true); setMessage(''); setError('')
    const failures: string[] = []
    let savedCount = 0
    // Each company is an independent API update; keep failed drafts for retry.
    for (const member of changed) {
      const draft = valueOf(member)
      const ids = draft?.filter(id => byId.has(id) && companyViewScopeState(id, member.id, [], byId) !== 'assigned') ?? null
      try {
        const response = await fetch('/api/vendor-companies', { method: 'PATCH', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ project_id: projectId, id: member.id, view_task_ids: ids }) })
        const json = await response.json() as { data?: ProjectVendorCompany; error?: string }
        if (!response.ok || !json.data) throw new Error(json.error ?? '保存できませんでした。')
        onSaved({ ...member, ...json.data })
        setDrafts(prev => { const next = { ...prev }; delete next[member.id]; return next })
        savedCount++
      } catch (err) { failures.push(`${nameOf(member)}：${err instanceof Error ? err.message : '保存できませんでした。'}`) }
    }
    setBusy(false)
    if (savedCount) setMessage(`${savedCount}社の閲覧範囲を保存しました。`)
    if (failures.length) setError(`未保存の変更があります。${failures.join(' / ')}`)
  }

  return <section className="mt-4 space-y-4">
    <div>
      <h3 className="font-medium">ベンダーの閲覧範囲</h3>
      <p className="mt-1 text-sm text-muted-foreground">会社の参加者全員に、工程とその配下への追加閲覧を設定します。担当範囲は固定です。閲覧を追加しても編集権限は増えません。</p>
    </div>
    <div className="flex flex-wrap items-center gap-3">
      <Input aria-label="会社を検索" placeholder="会社名で検索" value={query} onChange={event => setQuery(event.target.value)} className="max-w-xs" />
      <span className="text-sm text-muted-foreground">{visibleVendors.length} / {vendors.length}社</span>
      <Button disabled={busy || !changed.length} onClick={() => void save()}>{busy ? '保存中…' : `変更を保存${changed.length ? `（${changed.length}件）` : ''}`}</Button>
      <Button variant="outline" disabled={busy || !changed.length} onClick={() => { setDrafts({}); setError(''); setMessage('') }}>変更を取り消す</Button>
    </div>
    <p className="text-xs text-muted-foreground">担当：変更不可 ／ 追加閲覧：直接選択 ／ 配下として閲覧：上位工程から継承。淡い黄色は未保存の列です。検索で隠れた変更も保存対象です。</p>
    {!vendors.length ? <p className="text-sm text-muted-foreground">会社を追加すると閲覧範囲を設定できます。</p> : !visibleVendors.length ? <p className="text-sm text-muted-foreground">該当する会社がありません。</p> :
      <div className="max-h-[65vh] overflow-auto rounded-lg border">
        <table className="w-full border-separate border-spacing-0 text-sm">
          <thead className="sticky top-0 z-20">
            <tr><th scope="col" className="sticky left-0 z-30 min-w-64 border-b border-r bg-slate-100 p-3 text-left">工程</th>
              {visibleVendors.map(member => <th scope="col" key={member.id} className={`min-w-44 max-w-56 border-b border-r p-3 text-left align-top ${changedIds.has(member.id) ? 'bg-amber-50' : 'bg-slate-100'}`}>
                <div className="break-words">{nameOf(member)}</div>
                <button type="button" className="mt-2 text-xs font-normal text-indigo-600 underline disabled:opacity-50" disabled={busy || member.view_task_ids === undefined} onClick={() => update(member, null)}>追加閲覧をすべて解除</button>
              </th>)}
            </tr>
          </thead>
          <tbody>{rows.map(task => <tr key={task.id}>
            <th scope="row" className="sticky left-0 z-10 min-w-64 border-b border-r bg-white p-2 text-left font-normal">
              <div className="flex items-center gap-1" style={{ paddingLeft: task.depth * 16 }}>
                {parents.has(task.id) ? <button type="button" className="h-7 w-7 shrink-0 rounded hover:bg-slate-100" aria-label={`${task.name || '名称未設定'}を${collapsed.has(task.id) ? '展開' : '折りたたむ'}`} aria-expanded={!collapsed.has(task.id)} onClick={() => setCollapsed(prev => { const next = new Set(prev); if (next.has(task.id)) next.delete(task.id); else next.add(task.id); return next })}>{collapsed.has(task.id) ? '▸' : '▾'}</button> : <span className="w-7 shrink-0" />}
                <span>{task.name || '名称未設定'}</span>
              </div>
            </th>
            {visibleVendors.map(member => {
              const ids = valueOf(member) ?? []
              const state = companyViewScopeState(task.id, member.id, ids, byId)
              const savedState = companyViewScopeState(task.id, member.id, member.view_task_ids ?? [], byId)
              const label = state === 'assigned' ? '担当' : state === 'explicit' ? '追加閲覧' : state === 'inherited' ? '配下として閲覧' : '未選択'
              return <td key={member.id} className={`border-b border-r p-2 ${changedIds.has(member.id) ? 'bg-amber-50/50' : ''}`}>
                <label className={`flex min-h-8 items-center justify-center gap-2 rounded px-2 ${state !== savedState ? 'bg-amber-100' : ''}`}>
                  <input type="checkbox" aria-label={`${nameOf(member)}：${task.name || '名称未設定'}：${label}`} checked={state !== 'none'} disabled={busy || state === 'assigned' || state === 'inherited' || member.view_task_ids === undefined}
                    onChange={event => update(member, event.target.checked ? [...ids, task.id] : ids.filter(id => id !== task.id))} />
                  <span className={`text-xs ${state === 'assigned' ? 'text-slate-600' : state === 'none' ? 'text-muted-foreground' : 'text-indigo-700'}`}>{label}</span>
                </label>
                {member.view_task_ids === undefined && <span className="text-xs text-muted-foreground">機能未有効</span>}
              </td>
            })}
          </tr>)}</tbody>
        </table>
        {!rows.length && <p className="p-4 text-sm text-muted-foreground">工程がありません。</p>}
      </div>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {message && <p role="status" className="text-sm text-green-700">{message}</p>}
  </section>
}
