'use client'

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { MemberWithProfile, ProjectVendorCompany, VendorUpdateRequestWithRecipients } from '@/types'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { useLocale, useT } from '@/components/i18n/LocaleController'
import { formatLocalizedDate, formatLocalizedDateTime } from '@/lib/i18n/locale'
import { useTaskStore } from '@/store/taskStore'
import { buildTaskPanelWbs } from '@/lib/utils/taskRowWbs'
import { orderHierarchy } from '@/lib/utils/taskHierarchy'
import { useProjectStore } from '@/store/projectStore'
import { canDeleteVendorUpdateHistory, pendingCompanyUpdates } from '@/lib/utils/vendorUpdateRequest'
import { VendorUpdateBanner } from '@/components/vendor/VendorUpdateBanner'
import { ProjectMenuActions } from '@/components/layout/HeaderActionsMenu'
import { useVendorUpdateStore } from '@/store/vendorUpdateStore'
import { taskEditSession } from '@/lib/taskMutationClient'
import { useBarAppearanceStore } from '@/store/barAppearanceStore'
import { Send } from 'lucide-react'
import Script from 'next/script'
import { saveGmailDraft } from '@/lib/utils/gmailDraft'


const idle = { pending: 0, error: null }
const idleSnapshot = () => idle
const subscribeIdle = () => () => {}

interface Props {
  projectId: string
  projectName: string
  userId: string
  role: string
  members: MemberWithProfile[]
}

export function VendorUpdateControl({ projectId, projectName, userId, role, members }: Props) {
  const locale = useLocale()
  const t = useT()
  const tasks = useTaskStore(state => state.tasks)
  const companyTasks = useMemo(() => {
    const rows = orderHierarchy(tasks.filter(task => task.project_id === projectId))
    const numbers = buildTaskPanelWbs(rows)
    const parents = new Set(rows.flatMap(task => task.parent_task_id ? [task.parent_task_id] : []))
    return rows.filter(task => task.assigned_company_id).map(task => ({ id: task.id, companyId: task.assigned_company_id, name: task.name, wbs: numbers.get(task.id) ?? '', hasChildren: parents.has(task.id) }))
  }, [tasks, projectId])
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
  const [selectedRequestIds, setSelectedRequestIds] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [gmailReady, setGmailReady] = useState(false)
  const [gmailSaving, setGmailSaving] = useState(false)
  const [gmailSaved, setGmailSaved] = useState(false)
  const [gmailError, setGmailError] = useState('')
  const gmailClientId = process.env.NEXT_PUBLIC_GMAIL_CLIENT_ID
  const canDeleteHistory = canDeleteVendorUpdateHistory(role)
  const session = taskEditSession(projectId)
  const saveStatus = useSyncExternalStore(session?.subscribe ?? subscribeIdle, session?.snapshot ?? idleSnapshot, idleSnapshot)
  const appearance = useBarAppearanceStore(state => state.status[projectId])
  const unsaved = saveStatus.pending > 0 || !!saveStatus.error || !!appearance?.saving || !!appearance?.error
  const signature = useRef('')
  const canManage = role === 'owner' || role === 'editor'
  const enabled = canManage || role === 'vendor'

  const refresh = useCallback(async (signal?: AbortSignal) => {
    const res = await fetch(`/api/vendor-update-requests?projectId=${encodeURIComponent(projectId)}`, { signal })
    const json = await res.json() as { data?: VendorUpdateRequestWithRecipients[]; companies?: ProjectVendorCompany[]; companyId?: string | null; guestCompanyIds?: string[]; error?: string }
    if (!res.ok || !json.data) throw new Error(json.error ?? t('更新リクエストを取得できませんでした。', 'Failed to load update requests.'))
    if (signal?.aborted) return
    setGuestCompanyIds(json.guestCompanyIds ?? [])
    setRequests(json.data)
    setSelectedRequestIds(prev => prev.filter(id => json.data!.some(req => req.id === id)))
    useVendorUpdateStore.getState().setRequests(projectId, userId, json.data)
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
  }, [projectId, userId, t])

  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    const run = () => { void refresh(controller.signal).catch(err => {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : t('取得に失敗しました。', 'Failed to load.'))
    }) }
    run()
    const timer = window.setInterval(run, 15000)
    window.addEventListener('focus', run)
    return () => { controller.abort(); window.clearInterval(timer); window.removeEventListener('focus', run) }
  }, [enabled, refresh, t])

  if (!enabled) return null
  const recipients = requests.flatMap(request => request.recipients)
  const pending = recipients.filter(recipient => recipient.status === 'pending')
  const pendingVendorIds = new Set(pending.map(recipient => recipient.company_id))
  const ownPending = pending.some(recipient => recipient.company_id !== null && recipient.company_id === companyId)
  const hasParticipants = (id: string) => members.some(m => m.role === 'vendor' && m.vendor_company_id === id) || guestCompanyIds.includes(id)
  const companyName = (id: string) => companies.find(c => c.id === id)?.name ?? t('会社', 'Company')
  const vendorName = (id: string | null) => {
    const profile = members.find(member => member.user_id === id)?.profiles
    return profile?.display_name || profile?.email || t('退会済みベンダー', 'Removed vendor')
  }

  function requestEmail(request: VendorUpdateRequestWithRecipients, recipientCompanyId: string) {
    const company = companyName(recipientCompanyId)
    const emails = [...new Set(members.flatMap(member => {
      const email = member.profiles?.email?.trim()
      return member.role === 'vendor' && member.vendor_company_id === recipientCompanyId
        && email && /^[^\s@,;<>]+@[^\s@,;<>]+$/.test(email) ? [email] : []
    }))]
    const subject = t(`【更新依頼】${projectName}｜${request.name}`, `[Update request] ${projectName} | ${request.name}`)
      .replace(/[\r\n]+/g, ' ')
    const projectUrl = new URL(`/projects/${projectId}`, window.location.origin).href
    const body = [
      t(`${company} ご担当者様`, `Hello ${company} team,`),
      t(`「${projectName}」の工程表の更新をお願いします。`, `Please update the schedule for “${projectName}”.`),
      [
        t(`依頼名：${request.name}`, `Request: ${request.name}`),
        request.due_date && t(`期限：${request.due_date}`, `Due: ${request.due_date}`),
        request.message,
      ].filter(Boolean).join('\r\n'),
      emails.length > 0 && t(`工程表（ログイン）：${projectUrl}`, `Schedule (sign in): ${projectUrl}`),
      guestCompanyIds.includes(recipientCompanyId) && t('ゲストの方は、共有済みの専用リンクから工程表を開いてください。', 'Guests can open the schedule using the dedicated link already shared with them.'),
    ].filter(Boolean).join('\r\n\r\n')
    return { emails, subject, body }
  }

  async function copyRequestEmail(request: VendorUpdateRequestWithRecipients, recipientCompanyId: string) {
    const { body } = requestEmail(request, recipientCompanyId)
    setError(''); setNotice('')
    try {
      await navigator.clipboard.writeText(body)
      setNotice(t('依頼文をコピーしました。', 'Request text copied.'))
    } catch {
      setError(t('コピーできませんでした。「メールを作成」から依頼文を開けます。', 'Could not copy. Open the request text using Compose Email.'))
    }
  }

  async function createGmailDraft(request: VendorUpdateRequestWithRecipients, recipientCompanyId: string) {
    if (!gmailClientId || gmailSaving) return
    setGmailSaving(true)
    setGmailSaved(false)
    setGmailError('')
    try {
      await saveGmailDraft(gmailClientId, requestEmail(request, recipientCompanyId))
      setGmailSaved(true)
    } catch {
      setGmailError(t('Gmailの下書き保存を確認できませんでした。Gmailの下書きを確認し、必要に応じて再試行してください。', 'Could not confirm that the Gmail draft was saved. Check your drafts before retrying.'))
    } finally {
      setGmailSaving(false)
    }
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
      if (!res.ok) throw new Error(json.error ?? t('依頼に失敗しました。', 'Failed to send request.'))
      setName(''); setMessage(''); setDueDate(''); setSelected([])
      setNotice(t('更新リクエストを登録しました。会社ごとの「メールを作成」から連絡できます。', 'Update request registered. Use Compose Email for each company to contact them.'))
      await refresh()
    } catch (err) { setError(err instanceof Error ? err.message : t('依頼に失敗しました。', 'Failed to send request.')) }
    finally { setBusy(false) }
  }

  async function finish(id: string, action: 'complete' | 'cancel') {
    const currentSave = taskEditSession(projectId)?.snapshot()
    if (busy || (action === 'complete' && (unsaved || (currentSave?.pending ?? 0) > 0 || currentSave?.error))) return
    setBusy(true); setError(''); setNotice('')
    try {
      const res = await fetch('/api/vendor-update-requests', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, action }),
      })
      const json = await res.json() as { error?: string }
      if (!res.ok) throw new Error(json.error ?? t('処理に失敗しました。', 'Action failed.'))
      window.dispatchEvent(new Event('vendor-update-change'))
      setNotice(action === 'complete' ? t('更新完了を通知しました。現在は閲覧のみです。', 'Completion notified. The schedule is now read-only.') : t('依頼を取り消しました。', 'Request cancelled.'))
      await refresh()
    } catch (err) { setError(err instanceof Error ? err.message : t('処理に失敗しました。', 'Action failed.')) }
    finally { setBusy(false) }
  }

  async function deleteSelectedRequests() {
    if (!canDeleteHistory || busy || selectedRequestIds.length === 0) return
    if (!window.confirm(t(
      `選択した${selectedRequestIds.length}件の更新依頼履歴を削除しますか？`,
      `Delete ${selectedRequestIds.length} selected update request(s)?`,
    ))) return
    setBusy(true); setError(''); setNotice('')
    try {
      const res = await fetch('/api/vendor-update-requests', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId, requestIds: selectedRequestIds }),
      })
      const json = await res.json() as { error?: string; deletedCount?: number }
      if (!res.ok) throw new Error(json.error ?? t('更新依頼履歴を削除できませんでした。', 'Failed to delete update request history.'))
      setSelectedRequestIds([])
      window.dispatchEvent(new Event('vendor-update-change'))
      setNotice(t(`${json.deletedCount ?? 0}件の更新依頼履歴を削除しました。`, `Deleted ${json.deletedCount ?? 0} update request(s).`))
      await refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : t('更新依頼履歴を削除できませんでした。', 'Failed to delete update request history.'))
    } finally {
      setBusy(false)
    }
  }

  return <>
    {canManage && gmailClientId && <Script src="https://accounts.google.com/gsi/client"
      strategy="afterInteractive" onReady={() => setGmailReady(true)}
      onError={() => setGmailError(t('Google認証を読み込めませんでした。', 'Google authorization could not be loaded.'))} />}
    {role === 'vendor' && <ProjectMenuActions targetId={`vendor-update-banner-${projectId}`}><VendorUpdateBanner
      requests={pendingCompanyUpdates(requests, companyId)}
      disabled={busy || !loaded} unsaved={unsaved} notice={notice} error={error} onComplete={id => { void finish(id, 'complete') }}
    /></ProjectMenuActions>}
    {role === 'vendor' && <span className="text-xs text-slate-500" role="status">
      {!loaded ? t('編集権限を確認中', 'Checking edit permissions') : ownPending ? t('会社への更新依頼があります', 'Your company has a pending update request') : t('現在は閲覧のみです。更新リクエストをお待ちください', 'Read-only. Please wait for an update request')}
    </span>}
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" size="sm"><Send aria-hidden="true" className="size-4" />{t('更新リクエスト', 'Update Requests')}{pending.length > 0 ? t(` (${pending.length}件)`, ` (${pending.length})`) : ''}</Button>} />
      <DialogContent className="sm:max-w-xl max-h-[calc(var(--app-vh)*85)] overflow-y-auto">
        <DialogHeader><DialogTitle>{t('更新リクエスト', 'Update Requests')}</DialogTitle></DialogHeader>
        {gmailError && <p role="alert" className="text-sm text-destructive">{gmailError}</p>}
        {gmailSaved && <p role="status" className="text-sm text-green-700">{t('Gmailに下書きを保存しました。', 'Draft saved to Gmail.')}{' '}
          <a href="https://mail.google.com/mail/#drafts" target="_blank" rel="noopener noreferrer" className="underline">{t('下書きを開く', 'Open Drafts')}</a>
        </p>}
        {canManage && !gmailClientId && <p className="text-xs text-muted-foreground">{t('Gmailへの下書き保存には、Gmail連携の初期設定が必要です。', 'Saving Gmail drafts requires initial Gmail integration setup.')}</p>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {notice && <p role="status" className="text-sm text-green-700">{notice}</p>}
        {canManage && <form onSubmit={event => void createRequest(event)} className="space-y-3 border-b pb-4">
          <label className="block text-sm">{t('リクエスト名', 'Request Title')}
            <input required maxLength={100} value={name} onChange={e => setName(e.target.value)} placeholder={t('例：月次報告', 'e.g. Monthly report')} className="mt-1 w-full rounded border px-3 py-2" />
          </label>
          <label className="block text-sm">{t('メッセージ（任意）', 'Message (optional)')}
            <textarea maxLength={4000} value={message} onChange={e => setMessage(e.target.value)} rows={2} className="mt-1 w-full rounded border px-3 py-2" />
          </label>
          <label className="block text-sm">{t('期限（任意）', 'Due Date (optional)')}
            <input type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} className="ml-2 rounded border px-2 py-1" />
          </label>
          <fieldset disabled={busy || !loaded} className="space-y-2">
            <legend className="mb-2 text-sm font-medium">{t('送信先の会社', 'Recipient Companies')}</legend>
            {companies.map(company => {
              const assignedTasks = companyTasks.filter(task => task.companyId === company.id)
              return <label key={company.id} className="flex items-start gap-2 rounded-md border border-border p-3 text-sm">
                <input type="checkbox" className="mt-1 shrink-0" checked={selected.includes(company.id)} disabled={pendingVendorIds.has(company.id) || !hasParticipants(company.id)}
                  onChange={e => setSelected(prev => e.target.checked ? [...prev, company.id] : prev.filter(id => id !== company.id))} />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">{company.name}
                    {pendingVendorIds.has(company.id) && <span className="text-xs text-slate-500">{t('依頼中', 'Pending')}</span>}
                    {!hasParticipants(company.id) && <span className="text-xs text-slate-500">{t('参加者なし', 'No members')}</span>}
                  </span>
                  <span className="mt-1 block space-y-1 text-xs text-muted-foreground">
                    {assignedTasks.length ? assignedTasks.map(task => <span key={task.id} className="block break-words">
                      {task.wbs && <span className="mr-2 whitespace-nowrap tabular-nums">{task.wbs}</span>}{task.name || t('名称未設定', 'Untitled')}{task.hasChildren && <span className="ml-1">{t('（配下を含む）', '(including subtasks)')}</span>}
                    </span>) : <span>{t('担当タスク未設定', 'No tasks assigned')}</span>}
                  </span>
                </span>
              </label>
            })}
            {!companies.length && <p className="text-xs text-slate-500">{t('会社が未設定です。設定画面で会社と所属を設定してください。', 'No companies configured. Set up companies and memberships in Project Settings.')}</p>}
          </fieldset>
          <p className="text-xs text-slate-500">{t('依頼は会社単位で管理します。一人が完了すると会社の依頼が完了します。完了後は閲覧のみになります。', 'Requests are tracked per company. When one member marks it complete, it completes for the company. After completion, the schedule becomes read-only.')}</p>
          <Button type="submit" disabled={busy || !loaded || !name.trim() || selected.length === 0 || selected.some(id => pendingVendorIds.has(id))}>
            {busy ? t('処理中…', 'Working…') : t('更新リクエストを登録', 'Register Update Request')}
          </Button>
        </form>}
        <div className="space-y-3">
          {!loaded && !error && <p className="text-sm text-slate-500">{t('読み込み中…', 'Loading…')}</p>}
          {loaded && requests.length === 0 && <p className="text-sm text-slate-500">{t('更新リクエストはありません。', 'No update requests.')}</p>}
          {canDeleteHistory && loaded && requests.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/30 px-3 py-2">
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <span>{t(`選択中：${selectedRequestIds.length} / ${requests.length}件`, `Selected: ${selectedRequestIds.length} / ${requests.length}`)}</span>
                <Button type="button" size="xs" variant="outline" disabled={busy || selectedRequestIds.length === requests.length}
                  onClick={() => setSelectedRequestIds(requests.map(req => req.id))}>
                  {t('すべて選択', 'Select All')}
                </Button>
                <Button type="button" size="xs" variant="outline" disabled={busy || selectedRequestIds.length === 0}
                  onClick={() => setSelectedRequestIds([])}>
                  {t('すべて解除', 'Clear All')}
                </Button>
              </div>
              <Button type="button" size="xs" variant="destructive" disabled={busy || selectedRequestIds.length === 0}
                onClick={() => void deleteSelectedRequests()}>
                {t('選択した履歴を削除', 'Delete Selected History')}
              </Button>
            </div>
          )}
          {requests.map(request => <article key={request.id} className="space-y-2 rounded border p-3">
            <div className="flex items-start gap-2">
              {canDeleteHistory && (
                <input
                  type="checkbox"
                  className="mt-0.5 shrink-0 accent-indigo-600"
                  aria-label={t(`${request.name}を選択`, `Select ${request.name}`)}
                  disabled={busy}
                  checked={selectedRequestIds.includes(request.id)}
                  onChange={e => setSelectedRequestIds(prev => e.target.checked ? [...prev, request.id] : prev.filter(id => id !== request.id))}
                />
              )}
              <h3 className="text-sm font-semibold">{request.name}</h3>
            </div>
            {request.message && <p className="whitespace-pre-wrap text-sm text-slate-600">{request.message}</p>}
            <p className="text-xs text-slate-500">{t('依頼日：', 'Requested: ')}{formatLocalizedDate(request.created_at, locale)}{request.due_date && t(` ／ 期限：${request.due_date}`, ` / Due: ${request.due_date}`)}</p>
            {request.recipients.map(recipient => <div key={recipient.id} className="flex flex-wrap items-center gap-2 text-sm">
              <span>
                {recipient.company_id
                  ? companyName(recipient.company_id)
                  : recipient.company_name
                    ? t(`${recipient.company_name}（削除済み会社）`, `${recipient.company_name} (Deleted company)`)
                    : t(`${vendorName(recipient.vendor_id)}（旧個人宛）`, `${vendorName(recipient.vendor_id)} (legacy individual)`)}
              </span>
              <span className={recipient.status === 'pending' ? 'text-amber-700' : 'text-slate-500'}>
                {recipient.status === 'pending' ? t('未完了', 'Pending') : recipient.status === 'completed' ? t('完了', 'Completed') : t('取消済み', 'Cancelled')}
              </span>
              {recipient.responded_email && <span className="text-xs text-slate-500">{t(`操作：${recipient.responded_email}`, `By: ${recipient.responded_email}`)}</span>}
              {recipient.responded_by && <span className="text-xs text-slate-500">{t(`操作：${vendorName(recipient.responded_by)}`, `By: ${vendorName(recipient.responded_by)}`)}</span>}
              {recipient.responded_at && <time className="text-xs text-slate-500">{formatLocalizedDateTime(recipient.responded_at, locale)}</time>}
              {canManage && recipient.status === 'pending' && recipient.company_id && <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="outline" onClick={() => {
                  const { emails, subject, body } = requestEmail(request, recipient.company_id!)
                  const to = emails.map(email => encodeURIComponent(email).replace('%40', '@')).join(',')
                  window.location.href = `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
                }}>{t('メールを作成', 'Compose Email')}</Button>
                <Button size="sm" variant="outline" onClick={() => {
                  const { emails, subject, body } = requestEmail(request, recipient.company_id!)
                  const url = new URL('https://mail.google.com/mail/')
                  url.searchParams.set('view', 'cm')
                  url.searchParams.set('fs', '1')
                  url.searchParams.set('to', emails.join(','))
                  url.searchParams.set('su', subject)
                  url.searchParams.set('body', body)
                  window.open(url.href, '_blank', 'noopener,noreferrer')
                }}>{t('Gmailで作成', 'Compose in Gmail')}</Button>
                <Button size="sm" variant="outline" disabled={!gmailReady || gmailSaving}
                  title={!gmailClientId ? t('Gmail連携の設定が必要です。', 'Gmail integration must be configured.') : undefined}
                  onClick={() => void createGmailDraft(request, recipient.company_id!)}>
                  {gmailSaving ? t('保存中…', 'Saving…') : t('Gmailに下書きを保存', 'Save Gmail Draft')}
                </Button>
                <Button size="sm" variant="outline" onClick={() => void copyRequestEmail(request, recipient.company_id!)}>
                  {t('依頼文をコピー', 'Copy Request Text')}
                </Button>
                {guestCompanyIds.includes(recipient.company_id) && <span className="basis-full text-xs text-muted-foreground">
                  {t('ゲストに送るときは、宛先を確認し、必要に応じて発行済みの専用リンクを追記してください。', 'For guests, check the recipient and add their existing dedicated link if needed.')}
                </span>}
              </div>}
              {recipient.status === 'pending' && (canManage
                ? <Button size="sm" variant="outline" disabled={busy} onClick={() => void finish(recipient.id, 'cancel')}>{t('依頼を取り消す', 'Cancel Request')}</Button>
                : recipient.company_id !== null && recipient.company_id === companyId && <Button size="sm" disabled={busy || unsaved} onClick={() => { if (window.confirm(t('更新完了を通知します。', 'Notify completion.'))) void finish(recipient.id, 'complete') }}>{t('編集完了を通知', 'Mark Complete')}</Button>)}
            </div>)}
          </article>)}
        </div>
      </DialogContent>
    </Dialog>
  </>
}
