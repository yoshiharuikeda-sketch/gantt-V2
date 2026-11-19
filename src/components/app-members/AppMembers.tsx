'use client'
import { useCallback, useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

type Member = { user_id: string; name: string; email: string; kind: string; role: string; status: string; joined_at: string }
type Invitation = { id: string; email: string; role: string; status: string; expires_at: string }
type Overview = { members: Member[]; invitations: Invitation[]; orphaned_projects: { id: string; name: string; owner_id: string }[]; pending_projects: { id: string; email: string; role: string; project_id: string }[]; events: { id: string; operation: string; actor_id: string; target_id: string; created_at: string }[] }
export function AppMembers() {
  const [now, setNow] = useState(() => Date.now())
  const [data, setData] = useState<Overview | null>(null)
  const [email, setEmail] = useState('')
  const [role, setRole] = useState('member')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [url, setUrl] = useState('')
  const [targets, setTargets] = useState<Record<string, string>>({})
  const load = useCallback(async () => {
    const res = await fetch('/api/app-members', { cache: 'no-store' })
    const json = await res.json()
    if (!res.ok) throw new Error(json.error)
    setNow(Date.now()); setData(json.data)
  }, [])
  useEffect(() => { const timer = window.setTimeout(() => { void load().catch(e => setError(e.message)) }, 0); return () => window.clearTimeout(timer) }, [load])
  async function mutate(body: Record<string, string>) {
    setBusy(true); setError(''); setNotice(''); setUrl('')
    try {
      const res = await fetch('/api/app-members', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error)
      setNotice(json.notice || '更新しました。'); setUrl(json.url || '')
      await load()
    } catch (e) { setError(e instanceof Error ? e.message : '更新できませんでした。') }
    finally { setBusy(false) }
  }
  const roleName = (value: string) => value === 'admin' ? '管理者' : '一般社員'
  const members = data?.members.filter(m => m.kind === 'internal') || []
  return <div className="mx-auto max-w-6xl space-y-6 p-6"><div><h1 className="text-xl font-semibold">アプリ参加者</h1><p className="mt-2 text-sm text-muted-foreground">社内アカウントの参加・管理者権限・利用停止を管理します。プロジェクトへの参加は案件ごとに設定します。</p></div>
    {error && <p role="alert" className="text-red-700">{error}</p>}{notice && <p role="status">{notice}</p>}
    {url && <div className="space-y-2 rounded border p-3"><label className="text-sm">招待リンク（7日間有効）<Input readOnly value={url} onFocus={e => e.target.select()} /></label><Button variant="outline" onClick={async () => { try { await navigator.clipboard.writeText(url); setNotice('コピーしました。') } catch { setError('リンクを選択してコピーしてください。') } }}>コピー</Button></div>}
    <form className="flex flex-wrap items-end gap-3 rounded-lg border p-4" onSubmit={e => { e.preventDefault(); void mutate({ action: 'invite', email, role }) }}><label className="text-sm">招待先メール<Input type="email" required value={email} onChange={e => setEmail(e.target.value)} /></label><label className="text-sm">アプリロール<select className="block rounded border p-2" value={role} onChange={e => setRole(e.target.value)}><option value="member">一般社員</option><option value="admin">管理者</option></select></label><Button disabled={busy} type="submit">アプリに招待</Button></form>
    <div className="overflow-auto rounded-lg border"><table className="w-full whitespace-nowrap text-left text-sm"><thead className="bg-muted"><tr>{['氏名・メール','ロール','状態','参加日','操作'].map(t => <th className="p-3" key={t}>{t}</th>)}</tr></thead><tbody>{members.map(m => <tr key={m.user_id} className="border-t"><td className="p-3">{m.name}<br /><span className="text-muted-foreground">{m.email}</span></td><td className="p-3">{roleName(m.role)}</td><td className="p-3">{m.status === 'active' ? '参加中' : '利用停止中'}</td><td className="p-3">{new Date(m.joined_at).toLocaleDateString('ja-JP')}</td><td className="space-x-2 p-3"><Button variant="outline" size="sm" disabled={busy} onClick={() => { void mutate({ action: 'update', user_id: m.user_id, role: m.role === 'admin' ? 'member' : 'admin' }) }}>{m.role === 'admin' ? '一般社員に変更' : '管理者に変更'}</Button><Button variant="outline" size="sm" disabled={busy} onClick={() => { if (m.status === 'active' && !window.confirm(`${m.name} のアプリ利用を停止します。参加案件と共通台帳へのアクセスも停止します。`)) return; void mutate({ action: 'update', user_id: m.user_id, status: m.status === 'active' ? 'suspended' : 'active' }) }}>{m.status === 'active' ? '利用停止' : '利用再開'}</Button></td></tr>)}</tbody></table></div>
    <section className="space-y-3"><h2 className="font-semibold">招待</h2>{data?.invitations.map(i => <div key={i.id} className="flex flex-wrap items-center gap-3 rounded border p-3 text-sm"><span className="flex-1">{i.email} ／ {roleName(i.role)} ／ {i.status === 'accepted' ? '参加済み' : i.status === 'revoked' ? '取消済み' : new Date(i.expires_at).getTime() <= now ? '期限切れ' : '招待待ち'} ／ {new Date(i.expires_at).toLocaleString('ja-JP')}</span>{i.status === 'pending' && <><Button variant="outline" size="sm" disabled={busy} onClick={() => { void mutate({ action: 'invite', email: i.email, role: i.role }) }}>再発行・再送</Button><Button variant="ghost" size="sm" disabled={busy} onClick={() => { void mutate({ action: 'revoke', id: i.id }) }}>取消</Button></>}</div>)}</section>
    {!!data?.orphaned_projects.length && <section className="space-y-3"><h2 className="font-semibold">有効なオーナーがいないプロジェクト</h2>{data.orphaned_projects.map(p => <div key={p.id} className="flex flex-wrap items-center gap-3 rounded border p-3"><span>{p.name}</span><select aria-label={`${p.name} の引継ぎ先`} className="rounded border p-2" value={targets[p.id] || ''} onChange={e => setTargets({ ...targets, [p.id]: e.target.value })}><option value="">引継ぎ先を選択</option>{members.filter(m => m.status === 'active').map(m => <option key={m.user_id} value={m.user_id}>{m.name} ({m.email})</option>)}</select><Button disabled={busy || !targets[p.id]} onClick={() => { void mutate({ action: 'transfer', project_id: p.id, user_id: targets[p.id] }) }}>オーナーを引継ぐ</Button></div>)}</section>}
    {!!data?.pending_projects.length && <section className="space-y-2"><h2 className="font-semibold">従来のプロジェクト招待（保留中）</h2><p className="text-sm text-muted-foreground">アプリ未参加の方は、先にアプリに招待してください。参加後に案件のオーナーが追加できます。</p>{data.pending_projects.map(i => <p className="text-sm" key={i.id}>{i.email} ／ {i.role} ／ 案件ID {i.project_id}</p>)}</section>}
    <details><summary className="cursor-pointer">操作履歴（最新100件）</summary>{data?.events.map(e => <p className="mt-2 text-sm" key={e.id}>{new Date(e.created_at).toLocaleString('ja-JP')} ／ {({ bootstrap_admin: '初期管理者設定', invite: '招待', accept: '参加', revoke: '招待取消', update: '参加情報変更', transfer: 'オーナー引継ぎ' } as Record<string, string>)[e.operation] || e.operation} ／ {members.find(m => m.user_id === e.target_id)?.name || e.target_id}</p>)}</details>
  </div>
}
