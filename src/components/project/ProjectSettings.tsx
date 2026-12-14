'use client'

import { taskRequest } from '@/lib/taskMutationClient'
import Link from 'next/link'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { ProjectDirectorySharing } from '@/components/directory/ProjectDirectorySharing'
import { VendorViewMatrix } from '@/components/vendor/VendorViewMatrix'
import { VendorTaskAssignment } from '@/components/vendor/VendorTaskAssignment'
import { VendorCompanyEditor } from '@/components/vendor/VendorCompanyEditor'
import { VendorMemberSheet } from '@/components/vendor/VendorMemberSheet'
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogTrigger } from '@/components/ui/dialog'
import { useTaskStore } from '@/store/taskStore'
import { useProjectStore } from '@/store/projectStore'
import { useLocale, useT } from '@/components/i18n/LocaleController'
import { formatLocalizedDate } from '@/lib/i18n/locale'
import { roleLabel } from '@/lib/i18n/messages'
import { applyCompanyDeletionToState, isVendorCompanyDeletionBlocked } from '@/lib/utils/vendorCompanyCleanup'
import type {
  Project,
  ProjectVendorCompany,
  MemberWithProfile,
  Task,
  Phase,
  UserPermissions,
  UserRole,
} from '@/types'

interface ProjectSettingsProps {
  project: Project
  companyManagementAvailable: boolean
  companies: ProjectVendorCompany[]
  guestCompanyIds?: string[]
  members: MemberWithProfile[]
  tasks: Task[]
  pendingInvites: { id: string; email: string; role: string }[]
  phases: Phase[]
  currentUserId: string
  permissions: UserPermissions
}

const CHANGEABLE_ROLES: UserRole[] = ['owner', 'editor', 'viewer']

export function ProjectSettings({
  project,
  members: initialMembers,
  companies: initialCompanies,
  guestCompanyIds: initialGuestCompanyIds = [],
  companyManagementAvailable,
  pendingInvites: initialPending,
  tasks: initialTasks,
  currentUserId,
  permissions,
}: ProjectSettingsProps) {
  const router = useRouter()
  const locale = useLocale()
  const t = useT()

  const [infoName, setInfoName] = useState(project.name)
  const [infoDescription, setInfoDescription] = useState(project.description ?? '')
  const [infoColor, setInfoColor] = useState(project.color)
  const [infoClientName, setInfoClientName] = useState(project.client_name ?? '')
  const [infoProjectNumber, setInfoProjectNumber] = useState(project.project_number ?? '')
  const [infoStartDate, setInfoStartDate] = useState(project.start_date ?? '')
  const [reviewDays, setReviewDays] = useState(project.progress_review_days === null ? '' : String(project.progress_review_days ?? 7))
  const [infoEndDate, setInfoEndDate] = useState(project.end_date ?? '')
  const [infoLoading, setInfoLoading] = useState(false)
  const [infoError, setInfoError] = useState<string | null>(null)
  const [infoSuccess, setInfoSuccess] = useState<string | null>(null)

  const [companies, setCompanies] = useState(initialCompanies)
  const [guestCompanyIds, setGuestCompanyIds] = useState(initialGuestCompanyIds)
  const [companyDeleting, setCompanyDeleting] = useState<string | null>(null)
  const [newCompanyName, setNewCompanyName] = useState('')
  const [companyError, setCompanyError] = useState('')
  const [tasks, setTasks] = useState(initialTasks)
  const [activeTab, setActiveTab] = useState('members')

  const [pendingInvites, setPendingInvites] = useState(initialPending)
  const [members, setMembers] = useState<MemberWithProfile[]>(initialMembers)
  const [roleChangingIds, setRoleChangingIds] = useState<Set<string>>(new Set())
  const [deletingIds, setDeletingIds] = useState<Set<string>>(new Set())
  const [globalError, setGlobalError] = useState<string | null>(null)

  const updateTask = useTaskStore((s) => s.updateTask)
  const setStoreMembers = useProjectStore((s) => s.setMembers)
  const setStoreCompanies = useProjectStore((s) => s.setVendorCompanies)

  function applyDeletedCompany(deletedCompanyId: string | null | undefined) {
    if (!deletedCompanyId) return
    setCompanies((prev) => {
      const next = prev.filter((item) => item.id !== deletedCompanyId)
      setStoreCompanies(next)
      return next
    })
    setGuestCompanyIds((prev) => prev.filter((id) => id !== deletedCompanyId))
    setTasks((prev) => applyCompanyDeletionToState([], prev, deletedCompanyId).tasks)
    const taskState = useTaskStore.getState()
    if (taskState.tasks.some((task) => task.project_id === project.id && task.assigned_company_id === deletedCompanyId)) {
      taskState.setTasks(
        taskState.tasks.map((task) =>
          task.project_id === project.id && task.assigned_company_id === deletedCompanyId
            ? { ...task, assigned_company_id: null }
            : task,
        ),
      )
    }
  }

  async function refreshMembers() {
    const [membersRes, companiesRes] = await Promise.all([
      fetch(`/api/members?projectId=${project.id}`),
      companyManagementAvailable
        ? fetch(`/api/vendor-companies?projectId=${project.id}`)
        : Promise.resolve(null),
    ])
    const json = await membersRes.json()
    if (!membersRes.ok) throw new Error(t('メンバー一覧を更新できませんでした。画面を再読み込みしてください。', 'Failed to refresh the member list. Please reload the page.'))
    setPendingInvites(json.pending ?? [])
    setMembers(json.data)
    setStoreMembers(json.data)
    if (companiesRes && companiesRes.ok) {
      const compJson = await companiesRes.json() as { data?: ProjectVendorCompany[]; guestCompanyIds?: string[] }
      if (Array.isArray(compJson.data)) {
        const currentIds = new Set(compJson.data.map((item) => item.id))
        setCompanies(compJson.data)
        setStoreCompanies(compJson.data)
        setGuestCompanyIds(compJson.guestCompanyIds ?? [])
        setTasks((prev) =>
          prev.map((task) =>
            task.assigned_company_id && !currentIds.has(task.assigned_company_id)
              ? { ...task, assigned_company_id: null }
              : task,
          ),
        )
      }
    }
  }

  async function handleRoleChange(memberId: string, newRole: UserRole) {
    // Capture the current role before optimistic update so we can revert accurately
    // even in long-lived sessions where initialMembers may be stale
    const previousRole = members.find((m) => m.id === memberId)?.role
    if (!previousRole || previousRole === 'vendor') return

    setRoleChangingIds((prev) => new Set(prev).add(memberId))
    setGlobalError(null)
    // Optimistic update
    setMembers((prev) =>
      prev.map((m) => (m.id === memberId ? { ...m, role: newRole } : m))
    )
    try {
      const res = await fetch('/api/members', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: memberId, role: newRole }),
      })
      const json = await res.json() as { error?: string; data?: MemberWithProfile }
      if (!res.ok) throw new Error(json.error ?? t('ロール変更に失敗しました', 'Failed to update role'))
      if (json.data) {
        setMembers((prev) =>
          prev.map((m) => (m.id === memberId ? { ...m, ...json.data } : m))
        )
        // Read the latest list so concurrent member changes are preserved.
        setStoreMembers(useProjectStore.getState().members.map((m) =>
          m.id === memberId ? { ...m, ...json.data } : m
        ))
      }
    } catch (err) {
      console.error('Role change failed:', err)
      setGlobalError(err instanceof Error ? err.message : t('ロール変更に失敗しました', 'Failed to update role'))
      // Revert to the role that was current at the time of this call, not the initial prop value
      setMembers((prev) =>
        prev.map((m) => (m.id === memberId ? { ...m, role: previousRole } : m))
      )
    } finally {
      setRoleChangingIds((prev) => {
        const next = new Set(prev)
        next.delete(memberId)
        return next
      })
    }
  }

  async function handleDelete(memberId: string) {
    const member = members.find(m => m.id === memberId)
    if (!member) return
    const name = member.profiles?.display_name ?? member.profiles?.email ?? t('このメンバー', 'this member')
    if (!window.confirm(t(
      `${name}さんをこのプロジェクトから削除しますか？\n共有が解除され、このプロジェクトにアクセスできなくなります。`,
      `Remove ${name} from this project?\nSharing will be revoked and they will lose access to this project.`,
    ))) return
    setDeletingIds((prev) => new Set(prev).add(memberId))
    setGlobalError(null)
    try {
      const res = await fetch(`/api/members?memberId=${memberId}`, {
        method: 'DELETE',
      })
      const json = await res.json() as { error?: string; deletedCompanyId?: string | null }
      if (!res.ok) throw new Error(json.error ?? t('メンバー削除に失敗しました', 'Failed to remove member'))
      // DELETE confirms the removal; a second request must not turn it into a failure.
      setMembers((prev) => prev.filter((m) => m.id !== memberId))
      setStoreMembers(useProjectStore.getState().members.filter((m) => m.id !== memberId))
      applyDeletedCompany(json.deletedCompanyId)
    } catch (err) {
      console.error('Delete failed:', err)
      setGlobalError(err instanceof Error ? err.message : t('メンバー削除に失敗しました', 'Failed to remove member'))
    } finally {
      setDeletingIds((prev) => {
        const next = new Set(prev)
        next.delete(memberId)
        return next
      })
    }
  }

  async function handleInfoSave() {
    if (!infoName.trim()) {
      setInfoError(t('プロジェクト名は必須です', 'Project name is required'))
      return
    }
    if (reviewDays !== '' && (!Number.isInteger(Number(reviewDays)) || Number(reviewDays) < 1 || Number(reviewDays) > 3650)) { setInfoError(t('再確認日数は1〜3650日で入力してください。', 'Enter 1–3650 days.')); return }
    setInfoLoading(true)
    setInfoError(null)
    setInfoSuccess(null)
    try {
      const res = await fetch(`/api/projects/${project.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          progress_review_days: reviewDays === '' ? null : Number(reviewDays),
          name: infoName.trim(),
          description: infoDescription || null,
          color: infoColor,
          client_name: infoClientName || null,
          project_number: infoProjectNumber || null,
          start_date: infoStartDate || null,
          end_date: infoEndDate || null,
        }),
      })
      const json = await res.json() as { error?: string; data?: Project }
      if (!res.ok) throw new Error(json.error ?? t('保存に失敗しました', 'Failed to save'))
      if (json.data) {
        setReviewDays(json.data.progress_review_days === null ? '' : String(json.data.progress_review_days ?? 7))
        setInfoName(json.data.name)
        if (useProjectStore.getState().currentProject?.id === project.id) useProjectStore.getState().setCurrentProject(json.data)
        setInfoDescription(json.data.description ?? '')
        setInfoColor(json.data.color)
        setInfoClientName(json.data.client_name ?? '')
        setInfoProjectNumber(json.data.project_number ?? '')
        setInfoStartDate(json.data.start_date ?? '')
        setInfoEndDate(json.data.end_date ?? '')
      }
      setInfoSuccess(t('保存しました', 'Saved'))
      router.refresh()
    } catch (err) {
      setInfoError(err instanceof Error ? err.message : t('保存に失敗しました', 'Failed to save'))
    } finally {
      setInfoLoading(false)
    }
  }

  async function handleVendorAssign(taskId: string, companyId: string | null) {
    const task = tasks.find((t) => t.id === taskId)
    if (!task) return
    const res = await taskRequest('/api/tasks', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: taskId, assigned_company_id: companyId, assignee_id: null, version: task.version }),
    })
    const json = await res.json() as { error?: string; data?: Task }
    if (!res.ok || !json.data) throw new Error(json.error ?? t('会社の割当に失敗しました。', 'Failed to assign company.'))
    const saved = json.data
    setTasks(prev => prev.map(t => t.id === taskId ? saved : t))
    updateTask(taskId, saved)
  }

  function companySaved(company: ProjectVendorCompany) {
    setCompanies(prev => prev.some(c => c.id === company.id) ? prev.map(c => c.id === company.id ? company : c) : [...prev, company])
  }

  async function saveCompany(id: string | null, name: string) {
    const res = await fetch('/api/vendor-companies', {
      method: id ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project_id: project.id, ...(id ? { id } : {}), name }),
    })
    const json = await res.json() as { data?: ProjectVendorCompany; error?: string }
    if (!res.ok || !json.data) throw new Error(json.error ?? t('会社を保存できませんでした。', 'Failed to save company.'))
    companySaved(json.data)
  }

  const renderMemberTable = (isVendor: boolean) => {
    const groupMembers = members.filter(member => (member.role === 'vendor') === isVendor)
    return (
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full min-w-[600px] text-sm">
          <thead className="whitespace-nowrap bg-muted/50">
            <tr>
              <th className="text-left p-2 font-medium">{t('名前', 'Name')}</th>
              {isVendor && <th className="text-left p-2 font-medium">{t('会社名', 'Company')}</th>}
              <th className="text-left p-2 font-medium">{t('メール', 'Email')}</th>
              <th className="text-left p-2 font-medium">{t('ロール', 'Role')}</th>
              <th className="text-left p-2 font-medium">{t('参加日', 'Joined')}</th>
              <th className="text-left p-2 font-medium">{t('操作', 'Actions')}</th>
            </tr>
          </thead>
          <tbody>
            {groupMembers.map((member) => (
              <tr key={member.id} className="border-t">
                <td className="min-w-28 whitespace-nowrap p-2">
                  {member.profiles?.display_name ?? '—'}
                </td>
                <td className="p-2 text-muted-foreground">
                  {member.profiles?.email ?? '—'}
                </td>
                <td className="p-2">
                  {permissions.canManageMembers && member.user_id !== currentUserId && member.role !== 'vendor' ? (
                    <Select
                      value={member.role}
                      onValueChange={(v) => handleRoleChange(member.id, v as UserRole)}
                      disabled={roleChangingIds.has(member.id)}
                    >
                      <SelectTrigger size="sm" className="w-36">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {CHANGEABLE_ROLES.map((role) => (
                          <SelectItem key={role} value={role}>
                            {roleLabel(role, locale)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Badge variant="outline">{roleLabel(member.role, locale)}</Badge>
                  )}
                  {/* ベンダー行に担当タスク数を表示する */}
                  {member.role === 'vendor' && (() => {
                    const count = tasks.filter(t => !!member.vendor_company_id && t.assigned_company_id === member.vendor_company_id).length
                    return (
                      <p className="text-xs text-muted-foreground mt-1">
                        {t(`担当タスク数: ${count}件`, `Assigned tasks: ${count}`)}
                      </p>
                    )
                  })()}
                </td>
                <td className="whitespace-nowrap p-2 text-muted-foreground">
                  {formatLocalizedDate(member.joined_at, locale)}
                </td>
                  <td className="p-2">
                    {member.user_id !== currentUserId && (
                      <Button
                        variant="destructive"
                        size="sm"
                        onClick={() => handleDelete(member.id)}
                        disabled={!permissions.canManageMembers || deletingIds.has(member.id)}
                        title={permissions.canManageMembers ? t('このプロジェクトからメンバーを削除', 'Remove member from this project') : t('共有の解除はオーナーのみ行えます', 'Only owners can revoke access')}
                      >
                        {deletingIds.has(member.id) ? t('削除中...', 'Removing...') : t('共有を解除', 'Revoke Access')}
                      </Button>
                    )}
                    {member.user_id === currentUserId && <span className="text-xs text-muted-foreground">{t('自分', 'You')}</span>}
                  </td>
              </tr>
            ))}
            {groupMembers.length === 0 && <tr><td colSpan={isVendor ? 6 : 5} className="p-6 text-center text-muted-foreground">{isVendor ? t('ベンダーはまだ参加していません。', 'No vendors have joined yet.') : t('社内メンバーはまだ参加していません。', 'No internal members have joined yet.')}</td></tr>}
          </tbody>
        </table>
      </div>
    )
  }

  return (
    <div className="p-2 sm:p-4 max-w-6xl mx-auto">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Link
            href={`/projects/${project.id}`}
            className={buttonVariants({ variant: 'ghost', size: 'sm' })}
          >
            {t('← 戻る', '← Back')}
          </Link>
          <h1 className="text-xl font-semibold">{t(`${project.name} — 設定`, `${project.name} — Settings`)}</h1>
        </div>
      </div>

      {globalError && (
        <div className="mb-4 p-2 rounded-md bg-destructive/10 text-destructive text-sm">
          {globalError}
        </div>
      )}

      {!companyManagementAvailable && <p role="status" className="mb-4 text-sm text-muted-foreground">{t('会社単位の設定はDB反映待ちです。既存の工程表は引き続き利用できます。', 'Company-level settings are pending database migration. Existing schedules remain available.')}</p>}

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList>
          <TabsTrigger value="info">{t('基本情報', 'General')}</TabsTrigger>
          <TabsTrigger value="members">{t('メンバー管理', 'Members')}</TabsTrigger>
          {permissions.canInviteMembers && companyManagementAvailable && (
            <TabsTrigger value="vendors">{t('タスク割当', 'Task Assignment')}</TabsTrigger>
          )}
          {permissions.canManageMembers && companyManagementAvailable && <TabsTrigger value="vendor-view">{t('ベンダー閲覧範囲', 'Vendor View Scope')}</TabsTrigger>}
        </TabsList>

        {/* 基本情報タブ */}
        <TabsContent value="info">
          <div className="space-y-4 mt-4 max-w-lg">
            <div className="space-y-1.5">
              <Label htmlFor="info-name">{t('プロジェクト名 *', 'Project Name *')}</Label>
              <Input
                id="info-name"
                value={infoName}
                onChange={(e) => setInfoName(e.target.value)}
                placeholder={t('プロジェクト名', 'Project name')}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="info-description">{t('説明', 'Description')}</Label>
              <Input
                id="info-description"
                value={infoDescription}
                onChange={(e) => setInfoDescription(e.target.value)}
                placeholder={t('説明（任意）', 'Description (optional)')}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="info-color">{t('カラー', 'Color')}</Label>
              <input
                id="info-color"
                type="color"
                value={infoColor}
                onChange={(e) => setInfoColor(e.target.value)}
                className="h-8 w-16 cursor-pointer rounded border border-input bg-transparent p-0.5"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="info-client-name">{t('クライアント名', 'Client Name')}</Label>
              <Input
                id="info-client-name"
                value={infoClientName}
                onChange={(e) => setInfoClientName(e.target.value)}
                placeholder={t('クライアント名（任意）', 'Client name (optional)')}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="info-project-number">{t('プロジェクト番号', 'Project Number')}</Label>
              <Input
                id="info-project-number"
                value={infoProjectNumber}
                onChange={(e) => setInfoProjectNumber(e.target.value)}
                placeholder={t('プロジェクト番号（任意）', 'Project number (optional)')}
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="info-start-date">{t('開始日', 'Start Date')}</Label>
                <Input
                  id="info-start-date"
                  type="date"
                  value={infoStartDate}
                  onChange={(e) => setInfoStartDate(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="info-end-date">{t('終了日', 'End Date')}</Label>
                <Input
                  id="info-end-date"
                  type="date"
                  value={infoEndDate}
                  min={infoStartDate || undefined}
                  onChange={(e) => setInfoEndDate(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="progress-review-days">{t('進捗の再確認までの日数', 'Days before progress review')}</Label>
              <Input id="progress-review-days" type="number" min={1} max={3650} step={1} value={reviewDays} onChange={event => setReviewDays(event.target.value)} placeholder={t('通知しない', 'Disabled')} />
              <p className="text-xs text-muted-foreground">{t('初期値は7日。空欄にすると通知しません。未完了タスクの進捗率・遅延日数を薄字で表示し、再確認を促します。', 'Default: 7 days. Leave blank to disable. Old progress and delay reports for unfinished tasks appear dimmed with a review indicator.')}</p>
            </div>
            {infoError && (
              <p className="text-sm text-destructive">{infoError}</p>
            )}
            {infoSuccess && (
              <p className="text-sm text-green-600">{infoSuccess}</p>
            )}
            <Button onClick={handleInfoSave} disabled={infoLoading}>
              {infoLoading ? t('保存中...', 'Saving...') : t('保存', 'Save')}
            </Button>
          </div>
        </TabsContent>

        {/* メンバー管理タブ */}
        <TabsContent value="members">
          <div className="mt-4 space-y-4">
            {!permissions.canManageMembers && (
              <p className="text-sm text-muted-foreground">{t('メンバーの共有解除は、オーナーのアカウントで行ってください。', 'Only project owners can revoke member access.')}</p>
            )}
            {permissions.canManageMembers && companyManagementAvailable && <div className="flex justify-end">
              <ProjectDirectorySharing projectId={project.id} companies={companies} endDate={project.end_date} onMembersChanged={refreshMembers} />
            </div>}
            <Tabs defaultValue="internal">
              <TabsList aria-label={t('メンバーの区分', 'Member type')}>
                <TabsTrigger value="internal">{t(`社内（${members.filter(member => member.role !== 'vendor').length}）`, `Internal (${members.filter(member => member.role !== 'vendor').length})`)}</TabsTrigger>
                <TabsTrigger value="vendor">{t(`ベンダー（${members.filter(member => member.role === 'vendor').length}）`, `Vendors (${members.filter(member => member.role === 'vendor').length})`)}</TabsTrigger>
              </TabsList>
              <TabsContent value="internal" className="mt-4 space-y-4">
                {renderMemberTable(false)}
              </TabsContent>
              <TabsContent value="vendor" className="mt-4 space-y-4">
                <div className="flex justify-end">
                  <Dialog>
                    <DialogTrigger render={<Button variant="outline" size="sm" />}>{t('会社一覧', 'Companies')}</DialogTrigger>
                    <DialogContent className="sm:max-w-xl">
                      <DialogTitle>{t('会社一覧', 'Companies')}</DialogTitle>
                      <DialogDescription>{t('会社名の変更は、この会社の参加者全員に反映されます。所属メンバーと有効な共有リンクがない会社は削除でき、削除時は担当タスクと追加閲覧設定も解除されます。', 'Renaming a company updates it for all members in that company. Companies with no members or active share links can be deleted, which also clears their task assignments and view scopes.')}</DialogDescription>
                      {companyError && <p role="alert" className="text-sm text-destructive">{companyError}</p>}
                      {permissions.canManageMembers && companyManagementAvailable && <form className="flex gap-2" onSubmit={async event => {
                        event.preventDefault(); setCompanyError('')
                        try { await saveCompany(null, newCompanyName); setNewCompanyName('') }
                        catch (cause) { setCompanyError(cause instanceof Error ? cause.message : t('会社を登録できませんでした。', 'Failed to add company.')) }
                      }}><Input aria-label={t('新しい会社名', 'New company name')} placeholder={t('新しい会社名', 'New company name')} required maxLength={200} value={newCompanyName} onChange={event => setNewCompanyName(event.target.value)} /><Button type="submit">{t('会社を追加', 'Add Company')}</Button></form>}
                      <div className="max-h-[calc(var(--app-vh)*60)] overflow-auto space-y-2">
                        {companies.map(company => {
                          const memberCount = members.filter(member => member.vendor_company_id === company.id).length
                          const hasActiveGuest = guestCompanyIds.includes(company.id)
                          const assignedCount = tasks.filter(task => task.assigned_company_id === company.id).length
                          const hasViewScope = !!company.view_task_ids?.length
                          const deleteBlocked = isVendorCompanyDeletionBlocked({
                            memberCount,
                            hasActiveGuest,
                            deleting: companyDeleting !== null,
                          })
                          const disabledReason = memberCount > 0
                            ? t('所属メンバーがいる会社は削除できません', 'Cannot delete a company that still has members')
                            : hasActiveGuest
                              ? t('有効な共有リンクがある会社は削除できません', 'Cannot delete a company with active share links')
                              : undefined
                          return <div key={company.id} className="flex items-center justify-between gap-3 border-b py-2">
                          <VendorCompanyEditor name={company.name} value={company.name} canEdit={permissions.canManageMembers && companyManagementAvailable} onSave={name => saveCompany(company.id, name)} />
                          <span className="shrink-0 text-xs text-muted-foreground">{t(`${memberCount}人`, `${memberCount} ${memberCount === 1 ? 'member' : 'members'}`)}</span>
                          {permissions.canManageMembers && companyManagementAvailable && <Button variant="ghost" size="sm" aria-label={t(`${company.name}を削除`, `Delete ${company.name}`)} title={disabledReason} disabled={deleteBlocked} onClick={async () => {
                            if ((assignedCount > 0 || hasViewScope) && !window.confirm(t(
                              `「${company.name}」を削除しますか？\n設定されている担当タスク（${assignedCount}件）および追加閲覧範囲も解除されます。`,
                              `Delete "${company.name}"?\nIts assigned tasks (${assignedCount}) and additional view scopes will also be cleared.`,
                            ))) return
                            setCompanyDeleting(company.id); setCompanyError('')
                            try {
                              const response = await fetch('/api/vendor-companies', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project_id: project.id, id: company.id }) })
                              const json = await response.json() as { error?: string }
                              if (!response.ok) throw new Error(json.error ?? t('会社を削除できませんでした。', 'Failed to delete company.'))
                              applyDeletedCompany(company.id)
                            } catch (cause) { setCompanyError(cause instanceof Error ? cause.message : t('削除できませんでした。', 'Failed to delete.')) }
                            finally { setCompanyDeleting(null) }
                          }}>{t('削除', 'Delete')}</Button>}
                        </div>
                        })}
                        {!companies.length && <p className="py-4 text-sm text-muted-foreground">{t('会社はまだ登録されていません。一覧の会社セルへ入力すると登録できます。', 'No companies registered yet. You can add one here or by typing in a company cell in the table.')}</p>}
                      </div>
                    </DialogContent>
                  </Dialog>
                </div>
                <VendorMemberSheet members={members.filter(member => member.role === 'vendor')} companies={companies}
                  canEdit={permissions.canManageMembers && companyManagementAvailable} onCompany={companySaved}
                  onMember={(updated, deletedCompanyId) => {
                    setMembers(previous => previous.map(member => member.id === updated.id ? { ...member, ...updated } : member))
                    setStoreMembers(useProjectStore.getState().members.map(member => member.id === updated.id ? { ...member, ...updated } : member))
                    applyDeletedCompany(deletedCompanyId)
                  }} onRemove={handleDelete} deletingIds={deletingIds} />
                {permissions.canManageMembers && companyManagementAvailable && (
                  <div className="border rounded-lg p-3 space-y-2">
                    <ProjectDirectorySharing vendorOnly projectId={project.id} companies={companies} endDate={project.end_date} onMembersChanged={refreshMembers} />
                    <p className="text-xs text-muted-foreground">{t('ベンダーは専用リンクで参加します。アカウント登録・サインインは不要です。台帳の社外メンバーを選び、担当会社と利用終了日時を指定してください。', 'Vendors join via a dedicated link without registering or signing in. Select an external directory contact, assigned company, and expiration.')}</p>
                    {pendingInvites.filter(i => i.role === 'vendor').map(invite => (
                      <p key={invite.id} className="text-xs text-muted-foreground">{invite.email} {t('：旧方式の登録待ち。専用リンクで招待し直してください。', ': Pending legacy invitation. Invite again using a dedicated link.')}</p>
                    ))}
                  </div>
                )}
              </TabsContent>
            </Tabs>
          </div>
        </TabsContent>

        {/* タスク割当タブ */}
        {permissions.canInviteMembers && companyManagementAvailable && (
          <TabsContent value="vendors" className="mt-4">
            <VendorTaskAssignment
              tasks={tasks}
              companies={companies}
              onAssign={handleVendorAssign}
            />
          </TabsContent>
        )}
        {permissions.canManageMembers && companyManagementAvailable && (
          <TabsContent value="vendor-view" keepMounted>
            <VendorViewMatrix projectId={project.id} companies={companies} tasks={tasks} onSaved={companySaved} />
          </TabsContent>
        )}
      </Tabs>
    </div>
  )
}
