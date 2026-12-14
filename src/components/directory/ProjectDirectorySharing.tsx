'use client'

import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { useLocale, useT } from '@/components/i18n/LocaleController'
import { formatLocalizedDateTime, type Locale } from '@/lib/i18n/locale'
import { roleLabel, statusLabel } from '@/lib/i18n/messages'
import type { ProjectVendorCompany } from '@/types'
import type { DirectoryContact, GuestLink } from '@/lib/vendor/types'

function auditDescription(value: unknown, locale: Locale): string {
  if (!value || typeof value !== 'object') return '—'
  if (Array.isArray(value)) return value.map(item => auditDescription(item, locale)).join('\n\n')
  const record = value as Record<string, unknown>
  const fields = locale === 'en'
    ? [['name', 'Task'], ['description', 'Description'], ['start_date', 'Start'], ['end_date', 'End'], ['progress', 'Progress'], ['status', 'Status']]
    : [['name', 'タスク'], ['description', '説明'], ['start_date', '開始'], ['end_date', '終了'], ['progress', '進捗'], ['status', '状態']]
  const sep = locale === 'en' ? ': ' : '：'
  const lines = fields.filter(([key]) => key in record).map(([key, label]) => `${label}${sep}${key === 'status' ? statusLabel(String(record[key]), locale) : record[key] ?? '—'}${key === 'progress' ? '%' : ''}`)
  return lines.length ? lines.join('\n') : (locale === 'en' ? 'Recorded parent task after deletion.' : '削除後の親工程を記録しています。')
}

export function ProjectDirectorySharing({ projectId, companies, endDate, onMembersChanged, vendorOnly = false }: {
  vendorOnly?: boolean; projectId: string; companies: ProjectVendorCompany[]; endDate: string | null; onMembersChanged: () => Promise<void>
}) {
  const locale = useLocale()
  const t = useT()
  const [open, setOpen] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const [contacts, setContacts] = useState<DirectoryContact[]>([])
  const [history, setHistory] = useState<{ id: string; email: string; operation: string; task_name: string; before_data: unknown; after_data: unknown; restored_at: string | null; created_at: string }[]>([])
  const [links, setLinks] = useState<GuestLink[]>([])
  const [selected, setSelected] = useState<string[]>([])
  const [people, setPeople] = useState<{ user_id: string; email: string; name: string; status: string }[]>([])
  const [query, setQuery] = useState('')
  const [companyId, setCompanyId] = useState(companies[0]?.id ?? '')
  const [role, setRole] = useState('editor')
  const [expires, setExpires] = useState(endDate ? `${endDate}T23:59` : '')
  const [sendEmail, setSendEmail] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [results, setResults] = useState<{ name: string; url?: string; notice: string }[]>([])
  const load = useCallback(async () => {
    const responses = await Promise.all([fetch('/api/directory'), fetch(`/api/vendor-links?projectId=${projectId}`), fetch(`/api/vendor-links?projectId=${projectId}&view=history`)])
    const [directory, sharing, audit] = await Promise.all(responses.map(response => response.json()))
    if (!responses[0].ok || !responses[1].ok) throw new Error(directory.error || sharing.error)
    const employees = (directory.people || []) as { user_id: string; email: string; name: string; status: string }[]
    const rows = directory.data as DirectoryContact[]
    const missing: DirectoryContact[] = employees.filter(p => p.status === 'active' && !rows.some(c => c.kind === 'internal' && c.active && c.email === p.email))
      .map(p => ({ id: `app:${p.user_id}`, owner_id: '', name: p.name, email: p.email, company_name: '', kind: 'internal', active: true, created_at: '' }))
    const selectable = directory.membershipReady === false ? rows.filter(c => c.kind === 'internal').map(c => ({ user_id: '', email: c.email, name: c.name, status: 'active' })) : employees
    setNow(Date.now()); setContacts([...rows, ...missing]); setPeople(selectable); setLinks(sharing.data); if (responses[2].ok) setHistory(audit.data)
  }, [projectId])
  useEffect(() => { if (!open) return; const timer = window.setTimeout(() => { void load().catch(err => setError(err.message)) }, 0); return () => window.clearTimeout(timer) }, [load, open])
  const availableContacts = vendorOnly ? contacts.filter(c => c.kind === 'external') : contacts
  const chosen = availableContacts.filter(c => selected.includes(c.id))
  const hasExternal = chosen.some(c => c.kind === 'external')
  const hasInternal = chosen.some(c => c.kind === 'internal')
  async function issue(contact: DirectoryContact) {
    const res = await fetch('/api/vendor-links', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'issue', project_id: projectId, contact_id: contact.id, company_id: companyId, expires_at: new Date(expires).toISOString(), send_email: sendEmail }) })
    const json = await res.json()
    if (!res.ok) throw new Error(json.error)
    return { name: contact.name, url: json.url as string, notice: json.mailed ? t('招待メールを送信しました。', 'Invitation email sent.') : json.notice as string }
  }
  const opLabels: Record<string, string> = locale === 'en'
    ? { create: 'Created', update: 'Updated', move: 'Moved', delete: 'Deleted', restore: 'Restored' }
    : { create: '追加', update: '編集', move: '階層変更', delete: '削除', restore: '復元' }
  return <Dialog open={open} onOpenChange={next => { if (!busy) setOpen(next) }}>
    <DialogTrigger render={<Button size="sm" />}>{vendorOnly ? t('ベンダーを招待', 'Invite Vendor') : t('台帳からメンバーを追加・共有', 'Add / Share from Directory')}</DialogTrigger>
    <DialogContent className="max-h-[calc(var(--app-vh)*85)] overflow-y-auto sm:max-w-3xl">
      <DialogHeader className="pr-8">
        <DialogTitle>{vendorOnly ? t('ベンダーを招待', 'Invite Vendor') : t('台帳からメンバーを追加・共有', 'Add / Share from Directory')}</DialogTitle>
        <DialogDescription>{t('社内はアカウントで参加、ベンダーは登録・サインイン不要の専用リンクで参加します。会社名で自動的に権限を引き継ぐことはありません。', 'Internal members join with their account; vendors join via a dedicated link without registering or signing in. Permissions are never automatically inherited by company name.')}</DialogDescription>
      </DialogHeader>
      <section className="space-y-4">
    <div className="flex justify-end"><Link href="/directory" className="text-sm text-indigo-600 underline">{t('メンバー管理・CSV取り込み', 'Member Directory & CSV Import')}</Link></div>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    <Input aria-label={t('台帳のメンバーを検索', 'Search directory members')} placeholder={t('氏名・メール・会社で検索', 'Search by name, email, or company')} value={query} onChange={e => setQuery(e.target.value)} />
    <div className="max-h-56 overflow-auto rounded border">{availableContacts.filter(c => c.active && `${c.name} ${c.email} ${c.company_name}`.toLowerCase().includes(query.toLowerCase())).map(c => <label key={c.id} className="flex items-center gap-3 border-b p-2 text-sm"><input type="checkbox" disabled={busy || (c.kind === 'internal' && !people.some(p => p.email === c.email && p.status === 'active'))} checked={selected.includes(c.id)} onChange={e => setSelected(prev => e.target.checked ? [...prev, c.id] : prev.filter(id => id !== c.id))} /><span>{c.name} {t('／', '/')} {c.company_name || t('会社未入力', 'No company')} {t('／', '/')} {c.email} {t('／', '/')} {c.kind === 'internal' ? people.some(p => p.email === c.email && p.status === 'active') ? t('社内・アプリ参加中', 'Internal · Active') : t('社内・アプリ未参加または停止中', 'Internal · Not joined or suspended') : t('社外', 'External')}{links.some(l => l.contact_id === c.id) && t('（発行すると既存リンクを更新）', ' (issuing will replace existing link)')}</span></label>)}{!availableContacts.some(c => c.active) && <p className="p-3 text-sm">{t('メンバー管理で連絡先を登録してください。', 'Add contacts in the Member Directory first.')}</p>}</div>
    {hasExternal && <div className="flex flex-wrap items-end gap-4">
      <label className="text-sm">{t('社外メンバーの担当会社', 'Assigned Company for External Members')}<select className="mt-1 block rounded border p-2" value={companyId} onChange={e => setCompanyId(e.target.value)}><option value="">{t('会社を選択', 'Select company')}</option>{companies.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <label className="text-sm">{t('リンクの利用終了日時', 'Link Expiration')}<input required type="datetime-local" className="mt-1 block rounded border p-2" value={expires} onChange={e => setExpires(e.target.value)} /></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={sendEmail} onChange={e => setSendEmail(e.target.checked)} />{t('招待メールを送信', 'Send invitation email')}</label>
      <p className="w-full text-xs text-muted-foreground">{t('選択した社外メンバー全員に、この会社の担当・追加閲覧範囲が適用されます。会社の追加は「会社一覧」、担当と追加閲覧は各設定タブで行います。終了日時は工程の日付変更に自動追従しません。', "All selected external members receive this company's assigned tasks and additional view scope. Add companies in \"Companies\", and configure assignments and view scopes in their respective tabs. Link expiration does not update automatically when task dates change.")}</p>
    </div>}
    {hasInternal && <label className="block text-sm">{t('社内メンバーの権限', 'Internal Member Role')}<select className="ml-2 rounded border p-2" value={role} onChange={e => setRole(e.target.value)}><option value="editor">{roleLabel('editor', locale)}</option><option value="viewer">{roleLabel('viewer', locale)}</option><option value="limited_viewer">{roleLabel('limited_viewer', locale)}</option></select></label>}
    <Button disabled={busy || !chosen.length || (hasExternal && (!companyId || !expires || new Date(expires).getTime() <= now))} onClick={async () => {
      setBusy(true); setError(''); setResults([])
      const completed: typeof results = []
      try {
        for (const contact of chosen) {
          try {
            if (contact.kind === 'external') completed.push(await issue(contact))
            else {
              const res = await fetch('/api/members', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project_id: projectId, email: contact.email, role }) })
              const json = await res.json()
              if (!res.ok) throw new Error(json.error)
              completed.push({ name: contact.name, ...(json.pending ? { url: `${window.location.origin}/register` } : {}), notice: json.pending ? t('登録待ちとして保存しました。アカウント登録後に参加できます。', 'Saved as pending. They can join after creating an account.') : t('プロジェクトに追加しました。', 'Added to the project.') })
            }
          } catch (err) { completed.push({ name: contact.name, notice: err instanceof Error ? err.message : t('追加できませんでした。', 'Failed to add.') }) }
          setResults([...completed])
        }
        setSelected([]); await load(); await onMembersChanged()
      } catch (err) { setError(err instanceof Error ? err.message : t('一覧を更新できませんでした。', 'Failed to refresh list.')) }
      finally { setBusy(false) }
    }}>{busy ? t('処理中…', 'Processing…') : t(`${chosen.length}人を追加・リンク発行`, `Add / Issue Links (${chosen.length})`)}</Button>
    {results.map((result, i) => <div key={i} className="space-y-1 rounded bg-muted p-3 text-sm"><p>{t(`${result.name}：${result.notice}`, `${result.name}: ${result.notice}`)}</p>{result.url && <div className="flex gap-2"><Input aria-label={t(`${result.name}の専用リンク`, `Dedicated link for ${result.name}`)} value={result.url} readOnly /><Button variant="outline" onClick={() => { void navigator.clipboard.writeText(result.url!).catch(() => setError(t('コピーできませんでした。URLを選択してコピーしてください。', 'Failed to copy. Please select and copy the URL manually.'))) }}>{t('コピー', 'Copy')}</Button></div>}</div>)}
    <details><summary className="cursor-pointer text-sm font-medium">{t(`発行済みの共有リンク（${links.length}件）`, `Issued Share Links (${links.length})`)}</summary><div className="mt-2 space-y-2">{links.map(link => <div key={link.id} className="flex flex-wrap items-center justify-between gap-2 rounded border p-3 text-sm"><span>{link.name} {t('／', '/')} {link.email} {t('／', '/')} {companies.find(c => c.id === link.company_id)?.name}<br />{t('利用終了：', 'Expires: ')}{formatLocalizedDateTime(link.expires_at, locale)} {t('／', '/')} {link.revoked_at ? t('停止済み', 'Revoked') : !link.active ? t('台帳で無効', 'Inactive in directory') : new Date(link.expires_at).getTime() <= now ? t('期限切れ', 'Expired') : t('有効', 'Active')}</span><Button variant="outline" size="sm" disabled={busy || !!link.revoked_at} onClick={async () => {
      setBusy(true); setError('')
      try { const res = await fetch('/api/vendor-links', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'revoke', project_id: projectId, id: link.id }) }); const json = await res.json(); if (!res.ok) throw new Error(json.error); await load(); await onMembersChanged() }
      catch (err) { setError(err instanceof Error ? err.message : t('停止できませんでした。', 'Failed to revoke link.')) } finally { setBusy(false) }
    }}>{t('停止', 'Revoke')}</Button></div>)}</div><p className="mt-2 text-xs text-muted-foreground">{t('再発行・再送する場合は台帳から選択して発行してください。古いリンクとログイン状態は無効になります。', 'To reissue or resend, select the contact from the directory and issue again. Previous links and active sessions will be invalidated.')}</p></details>
    <details><summary className="cursor-pointer text-sm font-medium">{t('ベンダーの編集履歴（最新100件）', 'Vendor Edit History (Latest 100)')}</summary><div className="mt-2 space-y-3">{history.map(item => <div key={item.id} className="space-y-2 rounded border p-3 text-sm"><p>{formatLocalizedDateTime(item.created_at, locale)} {t('／', '/')} {item.email} {t('／', '/')} {opLabels[item.operation] || item.operation} {t('／', '/')} {item.task_name}</p><details><summary className="cursor-pointer text-xs text-muted-foreground">{t('変更前後の詳細', 'Before & After Details')}</summary><div className="grid gap-3 sm:grid-cols-2"><div><p className="font-medium">{t('変更前', 'Before')}</p><p className="whitespace-pre-wrap text-xs">{auditDescription(item.before_data, locale)}</p></div><div><p className="font-medium">{t('変更後', 'After')}</p><p className="whitespace-pre-wrap text-xs">{auditDescription(item.after_data, locale)}</p></div></div></details>{item.operation === 'delete' && !item.restored_at && <Button variant="outline" size="sm" disabled={busy} onClick={async () => {
      setBusy(true); setError('')
      try { const response = await fetch('/api/vendor-links', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'restore', project_id: projectId, id: item.id }) }); const json = await response.json(); if (!response.ok) throw new Error(json.error); await load() }
      catch (err) { setError(err instanceof Error ? err.message : t('復元できませんでした。', 'Failed to restore task.')) } finally { setBusy(false) }
    }}>{t('削除したタスクを復元', 'Restore Deleted Task')}</Button>}</div>)}</div></details>
      </section>
    </DialogContent>
  </Dialog>
}
