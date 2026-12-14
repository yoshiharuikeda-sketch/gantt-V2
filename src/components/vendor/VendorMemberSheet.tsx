'use client'

import { useRef, useState } from 'react'
import type { MemberWithProfile, ProjectVendorCompany } from '@/types'
import { Button } from '@/components/ui/button'
import { parseCompanyName } from '@/lib/utils/projectVendorCompany'
import { companyPasteValues } from '@/lib/utils/companyClipboard'
import { useLocale, useT } from '@/components/i18n/LocaleController'
import { formatLocalizedDate } from '@/lib/i18n/locale'
import { roleLabel } from '@/lib/i18n/messages'

export function VendorMemberSheet({ members, companies, canEdit, onCompany, onMember, onRemove, deletingIds }: {
  members: MemberWithProfile[]
  companies: ProjectVendorCompany[]
  canEdit: boolean
  onCompany: (company: ProjectVendorCompany) => void
  onMember: (member: MemberWithProfile, deletedCompanyId?: string | null) => void
  onRemove: (id: string) => void
  deletingIds: Set<string>
}) {
  const locale = useLocale()
  const t = useT()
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
      if (start + values.length > members.length) throw new Error(t('貼り付ける行数がベンダーの人数を超えています。', 'Pasted rows exceed the number of vendors.'))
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
          if (!company) throw new Error(json.error ?? t('会社を登録できませんでした。', 'Failed to add company.'))
          known.push(company); onCompany(company)
        }
        const companyId = company?.id ?? null
        if (member.vendor_company_id !== companyId) {
          const response = await fetch(`/api/members/${member.id}/company`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ company_id: companyId }) })
          const json = await response.json() as { data?: MemberWithProfile; deletedCompanyId?: string | null; error?: string }
          if (!response.ok || !json.data) throw new Error(json.error ?? t('所属会社を保存できませんでした。', 'Failed to save company assignment.'))
          onMember({ ...member, ...json.data }, json.deletedCompanyId)
        }
        completed++
      }
    } catch (cause) {
      setError(`${completed ? t(`${completed}行を保存済みです。残りは保存していません。`, `Saved ${completed} ${completed === 1 ? 'row' : 'rows'}. The remaining rows were not saved. `) : ''}${cause instanceof Error ? cause.message : t('保存できませんでした。', 'Failed to save.')}`)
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
  const headers = locale === 'en'
    ? ['Name', 'Company', 'Email', 'Role', 'Joined', 'Actions']
    : ['名前', '会社', 'メール', 'ロール', '参加日', '操作']
  return <div className="space-y-2">
    {canEdit && <p className="text-xs text-muted-foreground">{t('会社セルは直接入力・候補選択できます。Shiftで範囲選択、コピー・貼り付け、Deleteで所属をクリア。所属会社の権限と進行中の依頼を共有します。', 'Type directly or pick from suggestions in company cells. Use Shift to select a range, copy/paste, or Delete to clear. Members share their company permissions and active update requests.')}</p>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {busy && <p role="status" className="text-xs text-muted-foreground">{t('保存中...', 'Saving...')}</p>}
    <datalist id="vendor-company-options">{companies.map(company => <option key={company.id} value={company.name} />)}</datalist>
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full min-w-[760px] text-sm" aria-label={t('ベンダー一覧', 'Vendor list')} aria-busy={busy}>
        <thead className="bg-muted/50 text-left"><tr>{headers.map(label => <th key={label} className="border-r px-2 py-2 font-medium last:border-r-0">{label}</th>)}</tr></thead>
        <tbody>{members.map((member, index) => <tr key={member.id} className="border-t hover:bg-muted/20">
          <td className="whitespace-nowrap px-2 py-1.5">{member.profiles?.display_name ?? '—'}</td>
          <td ref={element => { cells.current[index] = element }} tabIndex={canEdit ? 0 : undefined}
            aria-label={t(`${member.profiles?.display_name || 'ベンダー'}の所属会社`, `Company for ${member.profiles?.display_name || 'vendor'}`)}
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
              catch (cause) { setError(cause instanceof Error ? cause.message : t('貼り付けできませんでした。', 'Failed to paste.')) }
            }}
            onKeyDown={event => {
              if (editing !== null || !canEdit || busy || event.nativeEvent.isComposing) return
              if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'a') { event.preventDefault(); setSelection({ anchor: 0, end: members.length - 1 }) }
              else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); move(selection.end + (event.key === 'ArrowDown' ? 1 : -1), event.shiftKey) }
              else if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); void save(first, Array.from({ length: last - first + 1 }, () => '')) }
              else if (event.key === 'Enter' || event.key === 'F2') { event.preventDefault(); edit(index) }
              else if (event.key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey) { event.preventDefault(); edit(index, event.key) }
            }}>
            {editing === index ? <input autoFocus list="vendor-company-options" maxLength={200} aria-label={t('所属会社を編集', 'Edit company')} className="h-8 w-full bg-background px-2 outline-none ring-2 ring-inset ring-primary" value={draft}
              onChange={event => setDraft(event.target.value)}
              onPaste={event => {
                const text = event.clipboardData.getData('text/plain')
                if (!/[\r\n\t]/.test(text)) return
                event.preventDefault(); event.stopPropagation()
                try { void save(index, companyPasteValues(text, 1)) }
                catch (cause) { setError(cause instanceof Error ? cause.message : t('貼り付けできませんでした。', 'Failed to paste.')) }
              }}
              onBlur={() => { if (!cancelled.current) void save(index, [draft]) }}
              onKeyDown={event => {
                event.stopPropagation()
                if (event.nativeEvent.isComposing) return
                if (event.key === 'Escape') { event.preventDefault(); cancelled.current = true; setEditing(null); cells.current[index]?.focus() }
                if (event.key === 'Enter' || event.key === 'Tab') { event.preventDefault(); void save(index, [draft]); move(index + (event.shiftKey ? -1 : 1), false) }
              }} /> : <div className="min-h-8 px-2 py-1.5">{companyName(member) || <span className="text-muted-foreground">{t('未設定', 'Unassigned')}</span>}</div>}
          </td>
          <td className="px-2 py-1.5 text-muted-foreground">{member.profiles?.email ?? '—'}</td>
          <td className="whitespace-nowrap px-2 py-1.5">{roleLabel('vendor', locale)}</td>
          <td className="whitespace-nowrap px-2 py-1.5 text-muted-foreground">{formatLocalizedDate(member.joined_at, locale)}</td>
          <td className="px-2 py-1.5"><Button variant="ghost" size="sm" disabled={!canEdit || busy || deletingIds.has(member.id)} onClick={() => onRemove(member.id)}>{t('共有を解除', 'Revoke Access')}</Button></td>
        </tr>)}{!members.length && <tr><td colSpan={6} className="p-6 text-center text-muted-foreground">{t('ベンダーはまだ参加していません。', 'No vendors have joined yet.')}</td></tr>}</tbody>
      </table>
    </div>
  </div>
}
