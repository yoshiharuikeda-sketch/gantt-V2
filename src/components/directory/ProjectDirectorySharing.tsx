'use client'

import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import type { ProjectVendorCompany } from '@/types'
import type { DirectoryContact, GuestLink } from '@/lib/vendor/types'

function auditDescription(value: unknown): string {
  if (!value || typeof value !== 'object') return '—'
  if (Array.isArray(value)) return value.map(auditDescription).join('\n\n')
  const record = value as Record<string, unknown>
  const fields = [['name', 'タスク'], ['description', '説明'], ['start_date', '開始'], ['end_date', '終了'], ['progress', '進捗'], ['status', '状態']]
  const statuses: Record<string, string> = { not_started: '未着手', in_progress: '進行中', completed: '完了', blocked: '保留' }
  const lines = fields.filter(([key]) => key in record).map(([key, label]) => `${label}：${key === 'status' ? statuses[String(record[key])] || record[key] : record[key] ?? '—'}${key === 'progress' ? '%' : ''}`)
  return lines.length ? lines.join('\n') : '削除後の親工程を記録しています。'
}

export function ProjectDirectorySharing({ projectId, companies, endDate, onMembersChanged }: {
  projectId: string; companies: ProjectVendorCompany[]; endDate: string | null; onMembersChanged: () => Promise<void>
}) {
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
  const chosen = contacts.filter(c => selected.includes(c.id))
  const hasExternal = chosen.some(c => c.kind === 'external')
  const hasInternal = chosen.some(c => c.kind === 'internal')
  async function issue(contact: DirectoryContact) {
    const res = await fetch('/api/vendor-links', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'issue', project_id: projectId, contact_id: contact.id, company_id: companyId, expires_at: new Date(expires).toISOString(), send_email: sendEmail }) })
    const json = await res.json()
    if (!res.ok) throw new Error(json.error)
    return { name: contact.name, url: json.url as string, notice: json.mailed ? '招待メールを送信しました。' : json.notice as string }
  }
  return <Dialog open={open} onOpenChange={next => { if (!busy) setOpen(next) }}>
    <DialogTrigger render={<Button size="sm" />}>台帳からメンバーを追加・共有</DialogTrigger>
    <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-3xl">
      <DialogHeader className="pr-8">
        <DialogTitle>台帳からメンバーを追加・共有</DialogTitle>
        <DialogDescription>社内はアカウントで参加、社外は専用リンクで参加します。会社名で自動的に権限を引き継ぐことはありません。</DialogDescription>
      </DialogHeader>
      <section className="space-y-4">
    <div className="flex justify-end"><Link href="/directory" className="text-sm text-indigo-600 underline">メンバー管理・CSV取り込み</Link></div>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    <Input aria-label="台帳のメンバーを検索" placeholder="氏名・メール・会社で検索" value={query} onChange={e => setQuery(e.target.value)} />
    <div className="max-h-56 overflow-auto rounded border">{contacts.filter(c => c.active && `${c.name} ${c.email} ${c.company_name}`.toLowerCase().includes(query.toLowerCase())).map(c => <label key={c.id} className="flex items-center gap-3 border-b p-2 text-sm"><input type="checkbox" disabled={busy || (c.kind === 'internal' && !people.some(p => p.email === c.email && p.status === 'active'))} checked={selected.includes(c.id)} onChange={e => setSelected(prev => e.target.checked ? [...prev, c.id] : prev.filter(id => id !== c.id))} /><span>{c.name} ／ {c.company_name || '会社未入力'} ／ {c.email} ／ {c.kind === 'internal' ? people.some(p => p.email === c.email && p.status === 'active') ? '社内・アプリ参加中' : '社内・アプリ未参加または停止中' : '社外'}{links.some(l => l.contact_id === c.id) && '（発行すると既存リンクを更新）'}</span></label>)}{!contacts.some(c => c.active) && <p className="p-3 text-sm">メンバー管理で連絡先を登録してください。</p>}</div>
    {hasExternal && <div className="flex flex-wrap items-end gap-4">
      <label className="text-sm">社外メンバーの担当会社<select className="mt-1 block rounded border p-2" value={companyId} onChange={e => setCompanyId(e.target.value)}><option value="">会社を選択</option>{companies.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <label className="text-sm">リンクの利用終了日時<input required type="datetime-local" className="mt-1 block rounded border p-2" value={expires} onChange={e => setExpires(e.target.value)} /></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={sendEmail} onChange={e => setSendEmail(e.target.checked)} />招待メールを送信</label>
      <p className="w-full text-xs text-muted-foreground">選択した社外メンバー全員に、この会社の担当・追加閲覧範囲が適用されます。会社の追加は「会社一覧」、担当と追加閲覧は各設定タブで行います。終了日時は工程の日付変更に自動追従しません。</p>
    </div>}
    {hasInternal && <label className="block text-sm">社内メンバーの権限<select className="ml-2 rounded border p-2" value={role} onChange={e => setRole(e.target.value)}><option value="editor">編集者</option><option value="viewer">閲覧者</option><option value="limited_viewer">限定閲覧者</option></select></label>}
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
              completed.push({ name: contact.name, ...(json.pending ? { url: `${window.location.origin}/register` } : {}), notice: json.pending ? '登録待ちとして保存しました。アカウント登録後に参加できます。' : 'プロジェクトに追加しました。' })
            }
          } catch (err) { completed.push({ name: contact.name, notice: err instanceof Error ? err.message : '追加できませんでした。' }) }
          setResults([...completed])
        }
        setSelected([]); await load(); await onMembersChanged()
      } catch (err) { setError(err instanceof Error ? err.message : '一覧を更新できませんでした。') }
      finally { setBusy(false) }
    }}>{busy ? '処理中…' : `${chosen.length}人を追加・リンク発行`}</Button>
    {results.map((result, i) => <div key={i} className="space-y-1 rounded bg-muted p-3 text-sm"><p>{result.name}：{result.notice}</p>{result.url && <div className="flex gap-2"><Input aria-label={`${result.name}の専用リンク`} value={result.url} readOnly /><Button variant="outline" onClick={() => { void navigator.clipboard.writeText(result.url!).catch(() => setError('コピーできませんでした。URLを選択してコピーしてください。')) }}>コピー</Button></div>}</div>)}
    <details><summary className="cursor-pointer text-sm font-medium">発行済みの共有リンク（{links.length}件）</summary><div className="mt-2 space-y-2">{links.map(link => <div key={link.id} className="flex flex-wrap items-center justify-between gap-2 rounded border p-3 text-sm"><span>{link.name} ／ {link.email} ／ {companies.find(c => c.id === link.company_id)?.name}<br />利用終了：{new Date(link.expires_at).toLocaleString('ja-JP')} ／ {link.revoked_at ? '停止済み' : !link.active ? '台帳で無効' : new Date(link.expires_at).getTime() <= now ? '期限切れ' : '有効'}</span><Button variant="outline" size="sm" disabled={busy || !!link.revoked_at} onClick={async () => {
      setBusy(true); setError('')
      try { const res = await fetch('/api/vendor-links', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'revoke', project_id: projectId, id: link.id }) }); const json = await res.json(); if (!res.ok) throw new Error(json.error); await load() }
      catch (err) { setError(err instanceof Error ? err.message : '停止できませんでした。') } finally { setBusy(false) }
    }}>停止</Button></div>)}</div><p className="mt-2 text-xs text-muted-foreground">再発行・再送する場合は台帳から選択して発行してください。古いリンクとログイン状態は無効になります。</p></details>
    <details><summary className="cursor-pointer text-sm font-medium">ベンダーの編集履歴（最新100件）</summary><div className="mt-2 space-y-3">{history.map(item => <div key={item.id} className="space-y-2 rounded border p-3 text-sm"><p>{new Date(item.created_at).toLocaleString('ja-JP')} ／ {item.email} ／ {{ create: '追加', update: '編集', move: '階層変更', delete: '削除', restore: '復元' }[item.operation] || item.operation} ／ {item.task_name}</p><details><summary className="cursor-pointer text-xs text-muted-foreground">変更前後の詳細</summary><div className="grid gap-3 sm:grid-cols-2"><div><p className="font-medium">変更前</p><p className="whitespace-pre-wrap text-xs">{auditDescription(item.before_data)}</p></div><div><p className="font-medium">変更後</p><p className="whitespace-pre-wrap text-xs">{auditDescription(item.after_data)}</p></div></div></details>{item.operation === 'delete' && !item.restored_at && <Button variant="outline" size="sm" disabled={busy} onClick={async () => {
      setBusy(true); setError('')
      try { const response = await fetch('/api/vendor-links', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'restore', project_id: projectId, id: item.id }) }); const json = await response.json(); if (!response.ok) throw new Error(json.error); await load() }
      catch (err) { setError(err instanceof Error ? err.message : '復元できませんでした。') } finally { setBusy(false) }
    }}>削除したタスクを復元</Button>}</div>)}</div></details>
      </section>
    </DialogContent>
  </Dialog>
}
