'use client'

import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { orderHierarchy } from '@/lib/utils/taskHierarchy'
import { ancestorIds, companyViewScopeState } from '@/lib/utils/vendorViewMatrix'
import { useT } from '@/components/i18n/LocaleController'
import type { ProjectVendorCompany, Task } from '@/types'

type Props = { projectId: string; companies: ProjectVendorCompany[]; tasks: Task[]; onSaved: (member: ProjectVendorCompany) => void }
const nameOf = (member: ProjectVendorCompany) => member.name

export function VendorViewMatrix({ projectId, companies, tasks, onSaved }: Props) {
  const t = useT()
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
        if (!response.ok || !json.data) throw new Error(json.error ?? t('保存できませんでした。', 'Failed to save.'))
        onSaved({ ...member, ...json.data })
        setDrafts(prev => { const next = { ...prev }; delete next[member.id]; return next })
        savedCount++
      } catch (err) { failures.push(t(`${nameOf(member)}：${err instanceof Error ? err.message : '保存できませんでした。'}`, `${nameOf(member)}: ${err instanceof Error ? err.message : 'Failed to save.'}`)) }
    }
    setBusy(false)
    if (savedCount) setMessage(t(`${savedCount}社の閲覧範囲を保存しました。`, `Saved view scope for ${savedCount} ${savedCount === 1 ? 'company' : 'companies'}.`))
    if (failures.length) setError(t(`未保存の変更があります。${failures.join(' / ')}`, `Unsaved changes remain. ${failures.join(' / ')}`))
  }

  return <section className="mt-4 space-y-4">
    <div>
      <h3 className="font-medium">{t('ベンダーの閲覧範囲', 'Vendor View Scope')}</h3>
      <p className="mt-1 text-sm text-muted-foreground">{t('会社の参加者全員に、工程とその配下への追加閲覧を設定します。担当範囲は固定です。閲覧を追加しても編集権限は増えません。', 'Grant all members of a company additional view access to tasks and their subtasks. Assigned scopes are fixed, and adding view access does not grant edit permissions.')}</p>
    </div>
    <div className="flex flex-wrap items-center gap-3">
      <Input aria-label={t('会社を検索', 'Search companies')} placeholder={t('会社名で検索', 'Search by company name')} value={query} onChange={event => setQuery(event.target.value)} className="max-w-xs" />
      <span className="text-sm text-muted-foreground">{t(`${visibleVendors.length} / ${vendors.length}社`, `${visibleVendors.length} / ${vendors.length} companies`)}</span>
      <Button disabled={busy || !changed.length} onClick={() => void save()}>{busy ? t('保存中…', 'Saving…') : t(`変更を保存${changed.length ? `（${changed.length}件）` : ''}`, `Save Changes${changed.length ? ` (${changed.length})` : ''}`)}</Button>
      <Button variant="outline" disabled={busy || !changed.length} onClick={() => { setDrafts({}); setError(''); setMessage('') }}>{t('変更を取り消す', 'Discard Changes')}</Button>
    </div>
    <p className="text-xs text-muted-foreground">{t('担当：変更不可 ／ 追加閲覧：直接選択 ／ 配下として閲覧：上位工程から継承。淡い黄色は未保存の列です。検索で隠れた変更も保存対象です。', 'Assigned: fixed / Additional View: directly selected / Inherited: inherited from a parent task. Highlighted yellow columns have unsaved changes; changes hidden by search will also be saved.')}</p>
    {!vendors.length ? <p className="text-sm text-muted-foreground">{t('会社を追加すると閲覧範囲を設定できます。', 'Add a company to configure view scopes.')}</p> : !visibleVendors.length ? <p className="text-sm text-muted-foreground">{t('該当する会社がありません。', 'No matching companies.')}</p> :
      <div className="max-h-[calc(var(--app-vh)*65)] overflow-auto rounded-lg border">
        <table className="w-full border-separate border-spacing-0 text-sm">
          <thead className="sticky top-0 z-20">
            <tr><th scope="col" className="sticky left-0 z-30 min-w-64 border-b border-r bg-slate-100 p-3 text-left">{t('工程', 'Task')}</th>
              {visibleVendors.map(member => <th scope="col" key={member.id} className={`min-w-44 max-w-56 border-b border-r p-3 text-left align-top ${changedIds.has(member.id) ? 'bg-amber-50' : 'bg-slate-100'}`}>
                <div className="break-words">{nameOf(member)}</div>
                <button type="button" className="mt-2 text-xs font-normal text-indigo-600 underline disabled:opacity-50" disabled={busy || member.view_task_ids === undefined} onClick={() => update(member, null)}>{t('追加閲覧をすべて解除', 'Clear all additional view')}</button>
              </th>)}
            </tr>
          </thead>
          <tbody>{rows.map(task => {
            const taskTitle = task.name || t('名称未設定', 'Untitled')
            return <tr key={task.id}>
            <th scope="row" className="sticky left-0 z-10 min-w-64 border-b border-r bg-white p-2 text-left font-normal">
              <div className="flex items-center gap-1" style={{ paddingLeft: task.depth * 16 }}>
                {parents.has(task.id) ? <button type="button" className="h-7 w-7 shrink-0 rounded hover:bg-slate-100" aria-label={collapsed.has(task.id) ? t(`${taskTitle}を展開`, `Expand ${taskTitle}`) : t(`${taskTitle}を折りたたむ`, `Collapse ${taskTitle}`)} aria-expanded={!collapsed.has(task.id)} onClick={() => setCollapsed(prev => { const next = new Set(prev); if (next.has(task.id)) next.delete(task.id); else next.add(task.id); return next })}>{collapsed.has(task.id) ? '▸' : '▾'}</button> : <span className="w-7 shrink-0" />}
                <span>{taskTitle}</span>
              </div>
            </th>
            {visibleVendors.map(member => {
              const ids = valueOf(member) ?? []
              const state = companyViewScopeState(task.id, member.id, ids, byId)
              const savedState = companyViewScopeState(task.id, member.id, member.view_task_ids ?? [], byId)
              const label = state === 'assigned' ? t('担当', 'Assigned') : state === 'explicit' ? t('追加閲覧', 'Additional View') : state === 'inherited' ? t('配下として閲覧', 'Inherited') : t('未選択', 'Not Selected')
              return <td key={member.id} className={`border-b border-r p-2 ${changedIds.has(member.id) ? 'bg-amber-50/50' : ''}`}>
                <label className={`flex min-h-8 items-center justify-center gap-2 rounded px-2 ${state !== savedState ? 'bg-amber-100' : ''}`}>
                  <input type="checkbox" aria-label={t(`${nameOf(member)}：${taskTitle}：${label}`, `${nameOf(member)}: ${taskTitle}: ${label}`)} checked={state !== 'none'} disabled={busy || state === 'assigned' || state === 'inherited' || member.view_task_ids === undefined}
                    onChange={event => update(member, event.target.checked ? [...ids, task.id] : ids.filter(id => id !== task.id))} />
                  <span className={`text-xs ${state === 'assigned' ? 'text-slate-600' : state === 'none' ? 'text-muted-foreground' : 'text-indigo-700'}`}>{label}</span>
                </label>
                {member.view_task_ids === undefined && <span className="text-xs text-muted-foreground">{t('機能未有効', 'Feature disabled')}</span>}
              </td>
            })}
          </tr>
          })}</tbody>
        </table>
        {!rows.length && <p className="p-4 text-sm text-muted-foreground">{t('工程がありません。', 'No tasks found.')}</p>}
      </div>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {message && <p role="status" className="text-sm text-green-700">{message}</p>}
  </section>
}
