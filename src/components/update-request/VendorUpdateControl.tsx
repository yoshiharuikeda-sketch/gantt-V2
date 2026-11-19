'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { MemberWithProfile, ProjectVendorCompany, VendorUpdateRequestWithRecipients } from '@/types'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { useProjectStore } from '@/store/projectStore'


interface Props {
  projectId: string
  userId: string
  role: string
  members: MemberWithProfile[]
}

export function VendorUpdateControl({ projectId, role, members }: Props) {
  const [open, setOpen] = useState(false)
  const [companies, setCompanies] = useState<ProjectVendorCompany[]>([])
  const [guestCompanyIds, setGuestCompanyIds] = useState<string[]>([])
  const [companyId, setCompanyId] = useState<string | null>(null)
  const [requests, setRequests] = useState<VendorUpdateRequestWithRecipients[]>([])
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [name, setName] = useState('')
  const [message, setMessage] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const signature = useRef('')
  const canManage = role === 'owner' || role === 'editor'
  const enabled = canManage || role === 'vendor'

  const refresh = useCallback(async (signal?: AbortSignal) => {
    const res = await fetch(`/api/vendor-update-requests?projectId=${encodeURIComponent(projectId)}`, { signal })
    const json = await res.json() as { data?: VendorUpdateRequestWithRecipients[]; companies?: ProjectVendorCompany[]; companyId?: string | null; guestCompanyIds?: string[]; error?: string }
    if (!res.ok || !json.data) throw new Error(json.error ?? '更新リクエストを取得できませんでした。')
    if (signal?.aborted) return
    setGuestCompanyIds(json.guestCompanyIds ?? [])
    setRequests(json.data)
    setCompanies(json.companies ?? [])
    setCompanyId(json.companyId ?? null)
    useProjectStore.getState().setVendorCompanies(json.companies ?? [])
    setError('')
    setLoaded(true)
    const next = JSON.stringify(json.data.map(r => [r.id, json.companyId, r.recipients.map(v => [v.id, v.status])]))
    if (next !== signature.current) {
      signature.current = next
      window.dispatchEvent(new Event('vendor-update-change'))
    }
  }, [projectId])

  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    const run = () => { void refresh(controller.signal).catch(err => {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : '取得に失敗しました。')
    }) }
    run()
    const timer = window.setInterval(run, 15000)
    window.addEventListener('focus', run)
    return () => { controller.abort(); window.clearInterval(timer); window.removeEventListener('focus', run) }
  }, [enabled, refresh])

  if (!enabled) return null
  const recipients = requests.flatMap(request => request.recipients)
  const pending = recipients.filter(recipient => recipient.status === 'pending')
  const pendingVendorIds = new Set(pending.map(recipient => recipient.company_id))
  const ownPending = pending.some(recipient => recipient.company_id !== null && recipient.company_id === companyId)
  const hasParticipants = (id: string) => members.some(m => m.role === 'vendor' && m.vendor_company_id === id) || guestCompanyIds.includes(id)
  const companyName = (id: string) => companies.find(c => c.id === id)?.name ?? '会社'
  const vendorName = (id: string | null) => {
    const profile = members.find(member => member.user_id === id)?.profiles
    return profile?.display_name || profile?.email || '退会済みベンダー'
  }

  async function createRequest(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true); setError(''); setNotice('')
    try {
      const res = await fetch('/api/vendor-update-requests', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ project_id: projectId, name, message, company_ids: selected, due_date: dueDate || undefined }),
      })
      const json = await res.json() as { error?: string }
      if (!res.ok) throw new Error(json.error ?? '依頼に失敗しました。')
      setName(''); setMessage(''); setDueDate(''); setSelected([])
      setNotice('更新リクエストを送信しました。')
      await refresh()
    } catch (err) { setError(err instanceof Error ? err.message : '依頼に失敗しました。') }
    finally { setBusy(false) }
  }

  async function finish(id: string, action: 'complete' | 'cancel') {
    setBusy(true); setError(''); setNotice('')
    try {
      const res = await fetch('/api/vendor-update-requests', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, action }),
      })
      const json = await res.json() as { error?: string }
      if (!res.ok) throw new Error(json.error ?? '処理に失敗しました。')
      window.dispatchEvent(new Event('vendor-update-change'))
      setNotice(action === 'complete' ? '会社の更新完了を通知しました。引き続き編集できます。' : '依頼を取り消しました。')
      await refresh()
    } catch (err) { setError(err instanceof Error ? err.message : '処理に失敗しました。') }
    finally { setBusy(false) }
  }

  return <>
    {role === 'vendor' && <span className="text-xs text-slate-500" role="status">
      {!loaded ? '編集権限を確認中' : ownPending ? '会社への更新依頼があります' : '担当範囲はいつでも編集できます'}
    </span>}
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" size="sm">更新{pending.length > 0 ? ` (${pending.length}件)` : ''}</Button>} />
      <DialogContent className="sm:max-w-xl max-h-[85vh] overflow-y-auto">
        <DialogHeader><DialogTitle>更新リクエスト</DialogTitle></DialogHeader>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {notice && <p role="status" className="text-sm text-green-700">{notice}</p>}
        {canManage && <form onSubmit={event => void createRequest(event)} className="space-y-3 border-b pb-4">
          <label className="block text-sm">リクエスト名
            <input required maxLength={100} value={name} onChange={e => setName(e.target.value)} placeholder="例：月次報告" className="mt-1 w-full rounded border px-3 py-2" />
          </label>
          <label className="block text-sm">メッセージ（任意）
            <textarea maxLength={4000} value={message} onChange={e => setMessage(e.target.value)} rows={2} className="mt-1 w-full rounded border px-3 py-2" />
          </label>
          <label className="block text-sm">期限（任意）
            <input type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} className="ml-2 rounded border px-2 py-1" />
          </label>
          <fieldset disabled={busy || !loaded} className="space-y-2">
            <legend className="mb-2 text-sm font-medium">送信先の会社</legend>
            {companies.map(company => <label key={company.id} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={selected.includes(company.id)} disabled={pendingVendorIds.has(company.id) || !hasParticipants(company.id)}
                onChange={e => setSelected(prev => e.target.checked ? [...prev, company.id] : prev.filter(id => id !== company.id))} />
              {company.name}{pendingVendorIds.has(company.id) && <span className="text-xs text-slate-500">依頼中</span>}
              {!hasParticipants(company.id) && <span className="text-xs text-slate-500">参加者なし</span>}
            </label>)}
            {!companies.length && <p className="text-xs text-slate-500">会社が未設定です。設定画面で会社と所属を設定してください。</p>}
          </fieldset>
          <p className="text-xs text-slate-500">依頼は会社単位で管理します。一人が完了すると会社の依頼が完了します。完了後も担当範囲の編集は可能です。</p>
          <Button type="submit" disabled={busy || !loaded || !name.trim() || selected.length === 0 || selected.some(id => pendingVendorIds.has(id))}>
            {busy ? '処理中…' : '更新を依頼する'}
          </Button>
        </form>}
        <div className="space-y-3">
          {!loaded && !error && <p className="text-sm text-slate-500">読み込み中…</p>}
          {loaded && requests.length === 0 && <p className="text-sm text-slate-500">更新リクエストはありません。</p>}
          {requests.map(request => <article key={request.id} className="space-y-2 rounded border p-3">
            <h3 className="text-sm font-semibold">{request.name}</h3>
            {request.message && <p className="whitespace-pre-wrap text-sm text-slate-600">{request.message}</p>}
            <p className="text-xs text-slate-500">依頼日：{new Date(request.created_at).toLocaleDateString('ja-JP')}{request.due_date && ` ／ 期限：${request.due_date}`}</p>
            {request.recipients.map(recipient => <div key={recipient.id} className="flex flex-wrap items-center gap-2 text-sm">
              <span>{recipient.company_id ? companyName(recipient.company_id) : `${vendorName(recipient.vendor_id)}（旧個人宛）`}</span>
              <span className={recipient.status === 'pending' ? 'text-amber-700' : 'text-slate-500'}>
                {recipient.status === 'pending' ? '未完了' : recipient.status === 'completed' ? '完了' : '取消済み'}
              </span>
              {recipient.responded_email && <span className="text-xs text-slate-500">操作：{recipient.responded_email}</span>}
              {recipient.responded_by && <span className="text-xs text-slate-500">操作：{vendorName(recipient.responded_by)}</span>}
              {recipient.responded_at && <time className="text-xs text-slate-500">{new Date(recipient.responded_at).toLocaleString('ja-JP')}</time>}
              {recipient.status === 'pending' && (canManage
                ? <Button size="sm" variant="outline" disabled={busy} onClick={() => void finish(recipient.id, 'cancel')}>依頼を取り消す</Button>
                : recipient.company_id !== null && recipient.company_id === companyId && <Button size="sm" disabled={busy} onClick={() => void finish(recipient.id, 'complete')}>編集完了を通知</Button>)}
            </div>)}
          </article>)}
        </div>
      </DialogContent>
    </Dialog>
  </>
}
