'use client'

import { useState } from 'react'
import { Pencil, X, Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useT } from '@/components/i18n/LocaleController'

export function VendorCompanyEditor({ name, value, canEdit, onSave }: {
  name: string
  value: string | null
  canEdit: boolean
  onSave: (company: string) => Promise<void>
}) {
  const t = useT()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (!editing) return <div className="flex min-w-28 items-center gap-2">
    <span className="break-words">{value?.trim() || '—'}</span>
    {canEdit && <Button type="button" variant="ghost" size="icon-sm" aria-label={t(`${name}の会社名を編集`, `Edit company name for ${name}`)} title={t('会社名を編集', 'Edit company name')}
      onClick={() => { setDraft(value ?? ''); setError(null); setEditing(true) }}><Pencil className="size-3.5" aria-hidden="true" /></Button>}
  </div>
  return <form className="min-w-52 space-y-2" onSubmit={async event => {
    event.preventDefault()
    if (saving) return
    setSaving(true); setError(null)
    try { await onSave(draft); setEditing(false) }
    catch (error) { setError(error instanceof Error ? error.message : t('保存できませんでした。', 'Failed to save.')) }
    finally { setSaving(false) }
  }}>
    <div className="flex items-center gap-1">
      <Input autoFocus aria-label={t(`${name}の会社名`, `Company name for ${name}`)} value={draft} maxLength={200} disabled={saving}
        placeholder={t('会社名を入力', 'Enter company name')} onChange={event => setDraft(event.target.value)}
        onKeyDown={event => { if (event.key === 'Escape' && !saving) { event.preventDefault(); setEditing(false) } }} />
      <Button type="submit" size="icon-sm" variant="outline" disabled={saving} aria-label={t('会社名を保存', 'Save company name')} title={t('保存', 'Save')}><Check className="size-3.5" aria-hidden="true" /></Button>
      <Button type="button" size="icon-sm" variant="ghost" disabled={saving} aria-label={t('会社名の編集をキャンセル', 'Cancel editing company name')} title={t('キャンセル', 'Cancel')} onClick={() => setEditing(false)}><X className="size-3.5" aria-hidden="true" /></Button>
    </div>
    {saving && <p role="status" className="text-xs text-muted-foreground">{t('保存中...', 'Saving...')}</p>}
    {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
  </form>
}
