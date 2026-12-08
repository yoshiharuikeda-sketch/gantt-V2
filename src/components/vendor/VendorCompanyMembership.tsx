'use client'

import { useState } from 'react'
import { useT } from '@/components/i18n/LocaleController'
import type { MemberWithProfile, ProjectVendorCompany } from '@/types'

export function VendorCompanyMembership({ member, companies, canEdit, onSaved }: {
  member: MemberWithProfile
  companies: ProjectVendorCompany[]
  canEdit: boolean
  onSaved: (member: MemberWithProfile) => void
}) {
  const t = useT()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const company = companies.find(c => c.id === member.vendor_company_id)
  async function save(id: string) {
    setBusy(true); setError('')
    try {
      const response = await fetch(`/api/members/${member.id}/company`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ company_id: id || null }),
      })
      const json = await response.json() as { data?: MemberWithProfile; error?: string }
      if (!response.ok || !json.data) throw new Error(json.error ?? t('所属会社を保存できませんでした。', 'Failed to save company assignment.'))
      onSaved({ ...member, ...json.data })
    } catch (error) { setError(error instanceof Error ? error.message : t('保存できませんでした。', 'Failed to save.')) }
    finally { setBusy(false) }
  }
  return <div className="min-w-40 space-y-1">
    {canEdit ? <select aria-label={t(`${member.profiles?.display_name || 'ベンダー'}の所属会社`, `Company for ${member.profiles?.display_name || 'vendor'}`)} value={member.vendor_company_id ?? ''}
      disabled={busy} onChange={event => void save(event.target.value)} className="w-full rounded border bg-background p-2 text-sm">
      <option value="">{t('会社未設定', 'Unassigned')}</option>
      {companies.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
    </select> : <span>{company?.name ?? t('会社未設定', 'Unassigned')}</span>}
    {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
  </div>
}
