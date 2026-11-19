'use client'

import { useRef, useState } from 'react'
import type { MemberWithProfile, ProjectVendorCompany } from '@/types'
import { Button } from '@/components/ui/button'
import { parseCompanyName } from '@/lib/utils/projectVendorCompany'
import { companyPasteValues } from '@/lib/utils/companyClipboard'

export function VendorMemberSheet({ members, companies, canEdit, onCompany, onMember, onRemove, deletingIds }: {
  members: MemberWithProfile[]
  companies: ProjectVendorCompany[]
  canEdit: boolean
  onCompany: (company: ProjectVendorCompany) => void
  onMember: (member: MemberWithProfile) => void
  onRemove: (id: string) => void
  deletingIds: Set<string>
}) {
  const [selection, setSelection] = useState({ anchor: 0, end: 0 })
  const [editing, setEditing] = useState<number | null>(null)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const saving = useRef(false)
  const cancelled = useRef(false)
  const [error, setError] = useState('')
  const cells = useRef<(HTMLTableCellElement | null)[]>([])
  const first = Math.min(selection.anchor, selection.end)
  const last = Math.max(selection.anchor, selection.end)
  const companyName = (member: MemberWithProfile) => companies.find(company => company.id === member.vendor_company_id)?.name ?? ''

  async function save(start: number, values: string[]) {
    if (!canEdit || saving.current) return
    saving.current = true; setBusy(true); setError(''); setEditing(null)
    let completed = 0
    const known = [...companies]
    try {
      if (start + values.length > members.length) throw new Error('貼り付ける行数がベンダーの人数を超えています。')
      values.forEach(value => { if (value.trim()) parseCompanyName(value) })
      for (const [offset, value] of values.entries()) {
        const member = members[start + offset]
        const name = value.trim()
        let company = known.find(item => item.name === name)
        if (name && !company) {
          const response = await fetch('/api/vendor-companies', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project_id: member.project_id, name }) })
          const json = await response.json() as { data?: ProjectVendorCompany; error?: string }
          if (response.status === 409) {
            const list = await fetch(`/api/vendor-companies?projectId=${member.project_id}`)
            const result = await list.json() as { data?: ProjectVendorCompany[] }
            company = list.ok ? result.data?.find(item => item.name === name) : undefined
          } else if (response.ok) company = json.data
          if (!company) throw new Error(json.error ?? '会社を登録できませんでした。')
          known.push(company); onCompany(company)
        }
        const companyId = company?.id ?? null
        if (member.vendor_company_id !== companyId) {
          const response = await fetch(`/api/members/${member.id}/company`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ company_id: companyId }) })
          const json = await response.json() as { data?: MemberWithProfile; error?: string }
          if (!response.ok || !json.data) throw new Error(json.error ?? '所属会社を保存できませんでした。')
          onMember({ ...member, ...json.data })
        }
        completed++
      }
    } catch (cause) {
      setError(`${completed ? `${completed}行を保存済みです。残りは保存していません。` : ''}${cause instanceof Error ? cause.message : '保存できませんでした。'}`)
    } finally { saving.current = false; setBusy(false) }
  }
  function edit(index: number, value = companyName(members[index])) {
    if (!canEdit || busy) return
    cancelled.current = false
    setSelection({ anchor: index, end: index }); setDraft(value); setEditing(index)
  }
  function move(index: number, extend: boolean) {
    const next = Math.max(0, Math.min(members.length - 1, index))
    setSelection(previous => ({ anchor: extend ? previous.anchor : next, end: next }))
    cells.current[next]?.focus()
  }
  return <div className="space-y-2">
    {canEdit && <p className="text-xs text-muted-foreground">会社セルは直接入力・候補選択できます。Shiftで範囲選択、コピー・貼り付け、Deleteで所属をクリア。所属会社の権限と進行中の依頼を共有します。</p>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {busy && <p role="status" className="text-xs text-muted-foreground">保存中...</p>}
    <datalist id="vendor-company-options">{companies.map(company => <option key={company.id} value={company.name} />)}</datalist>
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full min-w-[760px] text-sm" aria-label="ベンダー一覧" aria-busy={busy}>
        <thead className="bg-muted/50 text-left"><tr>{['名前', '会社', 'メール', 'ロール', '参加日', '操作'].map(label => <th key={label} className="border-r px-2 py-2 font-medium last:border-r-0">{label}</th>)}</tr></thead>
        <tbody>{members.map((member, index) => <tr key={member.id} className="border-t hover:bg-muted/20">
          <td className="whitespace-nowrap px-2 py-1.5">{member.profiles?.display_name ?? '—'}</td>
          <td ref={element => { cells.current[index] = element }} tabIndex={canEdit ? 0 : undefined}
            aria-label={`${member.profiles?.display_name || 'ベンダー'}の所属会社`}
            className={`min-w-48 border-x p-0 outline-none focus:ring-2 focus:ring-inset focus:ring-primary ${canEdit && index >= first && index <= last ? 'bg-primary/10' : ''}`}
            onPointerDown={event => {
              if (editing !== null || busy || event.target instanceof HTMLInputElement) return
              event.preventDefault(); setSelection(previous => ({ anchor: event.shiftKey ? previous.anchor : index, end: index })); event.currentTarget.focus()
            }}
            onFocus={event => {
              if (event.target === event.currentTarget && !cells.current.includes(event.relatedTarget as HTMLTableCellElement | null)) setSelection({ anchor: index, end: index })
            }}
            onDoubleClick={() => edit(index)}
            onCopy={event => {
              if (editing !== null) return
              event.preventDefault()
              const values = members.slice(first, last + 1).map(companyName)
              event.clipboardData.setData('text/plain', values.join('\n') + (values.length > 1 ? '\n' : ''))
            }}
            onPaste={event => {
              if (editing !== null || !canEdit) return
              event.preventDefault()
              try { void save(first, companyPasteValues(event.clipboardData.getData('text/plain'), last - first + 1)) }
              catch (cause) { setError(cause instanceof Error ? cause.message : '貼り付けできませんでした。') }
            }}
            onKeyDown={event => {
              if (editing !== null || !canEdit || busy || event.nativeEvent.isComposing) return
              if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'a') { event.preventDefault(); setSelection({ anchor: 0, end: members.length - 1 }) }
              else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); move(selection.end + (event.key === 'ArrowDown' ? 1 : -1), event.shiftKey) }
              else if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); void save(first, Array.from({ length: last - first + 1 }, () => '')) }
              else if (event.key === 'Enter' || event.key === 'F2') { event.preventDefault(); edit(index) }
              else if (event.key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey) { event.preventDefault(); edit(index, event.key) }
            }}>
            {editing === index ? <input autoFocus list="vendor-company-options" maxLength={200} aria-label="所属会社を編集" className="h-8 w-full bg-background px-2 outline-none ring-2 ring-inset ring-primary" value={draft}
              onChange={event => setDraft(event.target.value)}
              onPaste={event => {
                const text = event.clipboardData.getData('text/plain')
                if (!/[\r\n\t]/.test(text)) return
                event.preventDefault(); event.stopPropagation()
                try { void save(index, companyPasteValues(text, 1)) }
                catch (cause) { setError(cause instanceof Error ? cause.message : '貼り付けできませんでした。') }
              }}
              onBlur={() => { if (!cancelled.current) void save(index, [draft]) }}
              onKeyDown={event => {
                event.stopPropagation()
                if (event.nativeEvent.isComposing) return
                if (event.key === 'Escape') { event.preventDefault(); cancelled.current = true; setEditing(null); cells.current[index]?.focus() }
                if (event.key === 'Enter' || event.key === 'Tab') { event.preventDefault(); void save(index, [draft]); move(index + (event.shiftKey ? -1 : 1), false) }
              }} /> : <div className="min-h-8 px-2 py-1.5">{companyName(member) || <span className="text-muted-foreground">未設定</span>}</div>}
          </td>
          <td className="px-2 py-1.5 text-muted-foreground">{member.profiles?.email ?? '—'}</td>
          <td className="whitespace-nowrap px-2 py-1.5">ベンダー</td>
          <td className="whitespace-nowrap px-2 py-1.5 text-muted-foreground">{new Date(member.joined_at).toLocaleDateString('ja-JP')}</td>
          <td className="px-2 py-1.5"><Button variant="ghost" size="sm" disabled={!canEdit || busy || deletingIds.has(member.id)} onClick={() => onRemove(member.id)}>共有を解除</Button></td>
        </tr>)}{!members.length && <tr><td colSpan={6} className="p-6 text-center text-muted-foreground">ベンダーはまだ参加していません。</td></tr>}</tbody>
      </table>
    </div>
  </div>
}
