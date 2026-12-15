'use client'
import { useCallback, useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useLocale, useT } from '@/components/i18n/LocaleController'
import { formatLocalizedDate, formatLocalizedDateTime } from '@/lib/i18n/locale'

type Member = { user_id: string; name: string; email: string; kind: string; role: string; status: string; joined_at: string }
type Invitation = { id: string; email: string; role: string; status: string; expires_at: string }
type Overview = { current_user_id?: string; members: Member[]; invitations: Invitation[]; orphaned_projects: { id: string; name: string; owner_id: string }[]; pending_projects: { id: string; email: string; role: string; project_id: string }[]; events: { id: string; operation: string; actor_id: string; target_id: string; after_data?: { name?: string; email?: string } | null; created_at: string }[] }
export function AppMembers() {
  const locale = useLocale()
  const t = useT()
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
      setNotice(json.notice || t('更新しました。', 'Updated.')); setUrl(json.url || '')
      await load()
    } catch (e) { setError(e instanceof Error ? e.message : t('更新できませんでした。', 'Failed to update.')) }
    finally { setBusy(false) }
  }
  const roleName = (value: string) => value === 'admin' ? t('管理者', 'Admin') : t('一般社員', 'Member')
  const headers = locale === 'en'
    ? ['Name / Email', 'Role', 'Status', 'Joined', 'Actions']
    : ['氏名・メール', 'ロール', '状態', '参加日', '操作']
  const eventLabels: Record<string, string> = locale === 'en'
    ? { bootstrap_admin: 'Initial admin setup', invite: 'Invited', accept: 'Joined', revoke: 'Invitation revoked', update: 'Membership updated', transfer: 'Ownership transferred', delete: 'Member deleted' }
    : { bootstrap_admin: '初期管理者設定', invite: '招待', accept: '参加', revoke: '招待取消', update: '参加情報変更', transfer: 'オーナー引継ぎ', delete: 'メンバー削除' }
  const members = data?.members.filter(m => m.kind === 'internal') || []
  const currentUserId = data?.current_user_id
  return <div className="mx-auto max-w-6xl space-y-6 p-6"><div><h1 className="text-xl font-semibold">{t('アプリ参加者', 'App Members')}</h1><p className="mt-2 text-sm text-muted-foreground">{t('社内アカウントの参加・管理者権限・利用停止を管理します。プロジェクトへの参加は案件ごとに設定します。', 'Manage internal account access, admin privileges, and suspensions. Project membership is configured per project.')}</p></div>
    {error && <p role="alert" className="text-red-700">{error}</p>}{notice && <p role="status">{notice}</p>}
    {url && <div className="space-y-2 rounded border p-3"><label className="text-sm">{t('招待リンク（7日間有効）', 'Invitation Link (valid for 7 days)')}<Input readOnly value={url} onFocus={e => e.target.select()} /></label><Button variant="outline" onClick={async () => { try { await navigator.clipboard.writeText(url); setNotice(t('コピーしました。', 'Copied.')) } catch { setError(t('リンクを選択してコピーしてください。', 'Please select and copy the link manually.')) } }}>{t('コピー', 'Copy')}</Button></div>}
    <form className="flex flex-wrap items-end gap-3 rounded-lg border p-4" onSubmit={e => { e.preventDefault(); void mutate({ action: 'invite', email, role }) }}><label className="text-sm">{t('招待先メール', 'Invitee Email')}<Input type="email" required value={email} onChange={e => setEmail(e.target.value)} /></label><label className="text-sm">{t('アプリロール', 'App Role')}<select className="block rounded border p-2" value={role} onChange={e => setRole(e.target.value)}><option value="member">{t('一般社員', 'Member')}</option><option value="admin">{t('管理者', 'Admin')}</option></select></label><Button disabled={busy} type="submit">{t('アプリに招待', 'Invite to App')}</Button></form>
    <div className="overflow-auto rounded-lg border"><table className="w-full whitespace-nowrap text-left text-sm"><thead className="bg-muted"><tr>{headers.map(h => <th className="p-3" key={h}>{h}</th>)}</tr></thead><tbody>{members.map(m => { const isSelf = currentUserId === m.user_id; const selfDisabledTitle = isSelf ? t('自分自身は停止・削除できません', 'You cannot suspend or delete yourself') : undefined; return <tr key={m.user_id} className="border-t"><td className="p-3">{m.name}<br /><span className="text-muted-foreground">{m.email}</span></td><td className="p-3">{roleName(m.role)}</td><td className="p-3">{m.status === 'active' ? t('参加中', 'Active') : t('利用停止中', 'Suspended')}</td><td className="p-3">{formatLocalizedDate(m.joined_at, locale)}</td><td className="space-x-2 p-3"><Button variant="outline" size="sm" disabled={busy} onClick={() => { void mutate({ action: 'update', user_id: m.user_id, role: m.role === 'admin' ? 'member' : 'admin' }) }}>{m.role === 'admin' ? t('一般社員に変更', 'Change to Member') : t('管理者に変更', 'Make Admin')}</Button><Button variant="outline" size="sm" title={selfDisabledTitle} disabled={busy || isSelf} onClick={() => { if (m.status === 'active' && !window.confirm(t(`${m.name} のアプリ利用を停止します。参加案件と共通台帳へのアクセスも停止します。`, `Suspend app access for ${m.name}? They will also lose access to projects and the shared directory.`))) return; void mutate({ action: 'update', user_id: m.user_id, status: m.status === 'active' ? 'suspended' : 'active' }) }}>{m.status === 'active' ? t('利用停止', 'Suspend') : t('利用再開', 'Reactivate')}</Button><Button variant="destructive" size="sm" title={selfDisabledTitle} disabled={busy || isSelf} onClick={() => { if (!window.confirm(t(`${m.name} (${m.email}) をアプリ参加者から削除しますか？\n参加中のプロジェクトからも削除され、再招待するまでアクセスできなくなります。`, `Delete ${m.name} (${m.email}) from app members?\nThey will also be removed from all projects and lose access until reinvited.`))) return; void mutate({ action: 'delete', user_id: m.user_id }) }}>{t('削除', 'Delete')}</Button></td></tr> })}</tbody></table></div>
    <section className="space-y-3"><h2 className="font-semibold">{t('招待', 'Invitations')}</h2>{data?.invitations.map(i => <div key={i.id} className="flex flex-wrap items-center gap-3 rounded border p-3 text-sm"><span className="flex-1">{i.email} {t('／', '/')} {roleName(i.role)} {t('／', '/')} {i.status === 'accepted' ? t('参加済み', 'Accepted') : i.status === 'revoked' ? t('取消済み', 'Revoked') : new Date(i.expires_at).getTime() <= now ? t('期限切れ', 'Expired') : t('招待待ち', 'Pending')} {t('／', '/')} {formatLocalizedDateTime(i.expires_at, locale)}</span>{i.status === 'pending' && <><Button variant="outline" size="sm" disabled={busy} onClick={() => { void mutate({ action: 'invite', email: i.email, role: i.role }) }}>{t('再発行・再送', 'Reissue / Resend')}</Button><Button variant="ghost" size="sm" disabled={busy} onClick={() => { void mutate({ action: 'revoke', id: i.id }) }}>{t('取消', 'Revoke')}</Button></>}</div>)}</section>
    {!!data?.orphaned_projects.length && <section className="space-y-3"><h2 className="font-semibold">{t('有効なオーナーがいないプロジェクト', 'Projects Without an Active Owner')}</h2>{data.orphaned_projects.map(p => <div key={p.id} className="flex flex-wrap items-center gap-3 rounded border p-3"><span>{p.name}</span><select aria-label={t(`${p.name} の引継ぎ先`, `New owner for ${p.name}`)} className="rounded border p-2" value={targets[p.id] || ''} onChange={e => setTargets({ ...targets, [p.id]: e.target.value })}><option value="">{t('引継ぎ先を選択', 'Select new owner')}</option>{members.filter(m => m.status === 'active').map(m => <option key={m.user_id} value={m.user_id}>{m.name} ({m.email})</option>)}</select><Button disabled={busy || !targets[p.id]} onClick={() => { void mutate({ action: 'transfer', project_id: p.id, user_id: targets[p.id] }) }}>{t('オーナーを引継ぐ', 'Transfer Ownership')}</Button></div>)}</section>}
    {!!data?.pending_projects.length && <section className="space-y-2"><h2 className="font-semibold">{t('従来のプロジェクト招待（保留中）', 'Legacy Project Invitations (Pending)')}</h2><p className="text-sm text-muted-foreground">{t('アプリ未参加の方は、先にアプリに招待してください。参加後に案件のオーナーが追加できます。', 'Invite users who have not joined the app yet first. Once they join, the project owner can add them.')}</p>{data.pending_projects.map(i => <p className="text-sm" key={i.id}>{i.email} {t('／', '/')} {i.role} {t('／', '/')} {t(`案件ID ${i.project_id}`, `Project ID ${i.project_id}`)}</p>)}</section>}
    <details><summary className="cursor-pointer">{t('操作履歴（最新100件）', 'Activity Log (Latest 100)')}</summary>{data?.events.map(e => <p className="mt-2 text-sm" key={e.id}>{formatLocalizedDateTime(e.created_at, locale)} {t('／', '/')} {eventLabels[e.operation] || e.operation} {t('／', '/')} {members.find(m => m.user_id === e.target_id)?.name || e.after_data?.name || e.after_data?.email || e.target_id}</p>)}</details>
  </div>
}
