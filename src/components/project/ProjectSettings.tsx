'use client'

import { taskRequest } from '@/lib/taskMutationClient'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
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
  members: MemberWithProfile[]
  tasks: Task[]
  pendingInvites: { id: string; email: string; role: string }[]
  phases: Phase[]
  currentUserId: string
  permissions: UserPermissions
}

const CHANGEABLE_ROLES: UserRole[] = ['owner', 'editor', 'viewer']

const ROLE_LABELS: Record<UserRole, string> = {
  owner: 'オーナー',
  editor: '編集者',
  viewer: '閲覧者',
  limited_viewer: '限定閲覧者',
  vendor: 'ベンダー',
}

export function ProjectSettings({
  project,
  members: initialMembers,
  companies: initialCompanies,
  companyManagementAvailable,
  pendingInvites: initialPending,
  tasks: initialTasks,
  currentUserId,
  permissions,
}: ProjectSettingsProps) {
  const router = useRouter()

  const [infoName, setInfoName] = useState(project.name)
  const [infoDescription, setInfoDescription] = useState(project.description ?? '')
  const [infoColor, setInfoColor] = useState(project.color)
  const [infoClientName, setInfoClientName] = useState(project.client_name ?? '')
  const [infoProjectNumber, setInfoProjectNumber] = useState(project.project_number ?? '')
  const [infoStartDate, setInfoStartDate] = useState(project.start_date ?? '')
  const [infoEndDate, setInfoEndDate] = useState(project.end_date ?? '')
  const [infoLoading, setInfoLoading] = useState(false)
  const [infoError, setInfoError] = useState<string | null>(null)
  const [infoSuccess, setInfoSuccess] = useState<string | null>(null)

  const [companies, setCompanies] = useState(initialCompanies)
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

  // ベンダー招待フォーム
  const [vendorEmail, setVendorEmail] = useState('')
  const [vendorInviting, setVendorInviting] = useState(false)
  const [vendorError, setVendorError] = useState<string | null>(null)
  const [vendorSuccess, setVendorSuccess] = useState<string | null>(null)

  const updateTask = useTaskStore((s) => s.updateTask)
  const setStoreMembers = useProjectStore((s) => s.setMembers)

  async function refreshMembers() {
    const res = await fetch(`/api/members?projectId=${project.id}`)
    const json = await res.json()
    if (!res.ok) throw new Error('メンバー一覧を更新できませんでした。画面を再読み込みしてください。')
    setPendingInvites(json.pending ?? [])
    setMembers(json.data)
    setStoreMembers(json.data)
  }

  async function handleVendorInvite() {
    if (!vendorEmail.trim()) return
    setVendorInviting(true)
    setVendorError(null)
    setVendorSuccess(null)
    try {
      // 登録済みユーザーは参加、未登録ユーザーは登録待ちにする。
      const postRes = await fetch('/api/members', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          project_id: project.id,
          email: vendorEmail.trim(),
          role: 'vendor',
        }),
      })
      const postJson = await postRes.json() as { error?: string; pending?: boolean }
      if (!postRes.ok) throw new Error(
        (postJson.error) ?? '招待に失敗しました'
      )

      setVendorEmail('')
      setVendorSuccess(postJson.pending
        ? '登録待ちとして保存しました。同じメールアドレスでアカウント登録すると参加できます。'
        : 'ベンダーを追加しました。「タスク割当」で担当タスクを設定できます。')
      await refreshMembers()
    } catch (err) {
      console.error('Vendor invite failed:', err)
      setVendorError(err instanceof Error ? err.message : '招待に失敗しました')
    } finally {
      setVendorInviting(false)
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
      if (!res.ok) throw new Error(json.error ?? 'ロール変更に失敗しました')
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
      setGlobalError(err instanceof Error ? err.message : 'ロール変更に失敗しました')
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
    const name = member.profiles?.display_name ?? member.profiles?.email ?? 'このメンバー'
    if (!window.confirm(`${name}さんをこのプロジェクトから削除しますか？\n共有が解除され、このプロジェクトにアクセスできなくなります。`)) return
    setDeletingIds((prev) => new Set(prev).add(memberId))
    setGlobalError(null)
    try {
      const res = await fetch(`/api/members?memberId=${memberId}`, {
        method: 'DELETE',
      })
      const json = await res.json() as { error?: string }
      if (!res.ok) throw new Error(json.error ?? 'メンバー削除に失敗しました')
      // DELETE confirms the removal; a second request must not turn it into a failure.
      setMembers((prev) => prev.filter((m) => m.id !== memberId))
      setStoreMembers(useProjectStore.getState().members.filter((m) => m.id !== memberId))
    } catch (err) {
      console.error('Delete failed:', err)
      setGlobalError(err instanceof Error ? err.message : 'メンバー削除に失敗しました')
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
      setInfoError('プロジェクト名は必須です')
      return
    }
    setInfoLoading(true)
    setInfoError(null)
    setInfoSuccess(null)
    try {
      const res = await fetch(`/api/projects/${project.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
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
      if (!res.ok) throw new Error(json.error ?? '保存に失敗しました')
      if (json.data) {
        setInfoName(json.data.name)
        if (useProjectStore.getState().currentProject?.id === project.id) useProjectStore.getState().setCurrentProject(json.data)
        setInfoDescription(json.data.description ?? '')
        setInfoColor(json.data.color)
        setInfoClientName(json.data.client_name ?? '')
        setInfoProjectNumber(json.data.project_number ?? '')
        setInfoStartDate(json.data.start_date ?? '')
        setInfoEndDate(json.data.end_date ?? '')
      }
      setInfoSuccess('保存しました')
      router.refresh()
    } catch (err) {
      setInfoError(err instanceof Error ? err.message : '保存に失敗しました')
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
    if (!res.ok || !json.data) throw new Error(json.error ?? '会社の割当に失敗しました。')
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
    if (!res.ok || !json.data) throw new Error(json.error ?? '会社を保存できませんでした。')
    companySaved(json.data)
  }

  const renderMemberTable = (isVendor: boolean) => {
    const groupMembers = members.filter(member => (member.role === 'vendor') === isVendor)
    return (
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full min-w-[600px] text-sm">
          <thead className="whitespace-nowrap bg-muted/50">
            <tr>
              <th className="text-left p-2 font-medium">名前</th>
              {isVendor && <th className="text-left p-2 font-medium">会社名</th>}
              <th className="text-left p-2 font-medium">メール</th>
              <th className="text-left p-2 font-medium">ロール</th>
              <th className="text-left p-2 font-medium">参加日</th>
              <th className="text-left p-2 font-medium">操作</th>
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
                            {ROLE_LABELS[role]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Badge variant="outline">{ROLE_LABELS[member.role]}</Badge>
                  )}
                  {/* ベンダー行に担当タスク数を表示する */}
                  {member.role === 'vendor' && (
                    <p className="text-xs text-muted-foreground mt-1">
                      担当タスク数: {tasks.filter(t => !!member.vendor_company_id && t.assigned_company_id === member.vendor_company_id).length}件
                    </p>
                  )}
                </td>
                <td className="whitespace-nowrap p-2 text-muted-foreground">
                  {new Date(member.joined_at).toLocaleDateString('ja-JP')}
                </td>
                  <td className="p-2">
                    {member.user_id !== currentUserId && (
                      <Button
                        variant="destructive"
                        size="sm"
                        onClick={() => handleDelete(member.id)}
                        disabled={!permissions.canManageMembers || deletingIds.has(member.id)}
                        title={permissions.canManageMembers ? 'このプロジェクトからメンバーを削除' : '共有の解除はオーナーのみ行えます'}
                      >
                        {deletingIds.has(member.id) ? '削除中...' : '共有を解除'}
                      </Button>
                    )}
                    {member.user_id === currentUserId && <span className="text-xs text-muted-foreground">自分</span>}
                  </td>
              </tr>
            ))}
            {groupMembers.length === 0 && <tr><td colSpan={isVendor ? 6 : 5} className="p-6 text-center text-muted-foreground">{isVendor ? 'ベンダーはまだ参加していません。' : '社内メンバーはまだ参加していません。'}</td></tr>}
          </tbody>
        </table>
      </div>
    )
  }

  return (
    <div className="p-2 sm:p-4 max-w-6xl mx-auto">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={() => router.back()}>
            ← 戻る
          </Button>
          <h1 className="text-xl font-semibold">{project.name} — 設定</h1>
        </div>
      </div>

      {globalError && (
        <div className="mb-4 p-2 rounded-md bg-destructive/10 text-destructive text-sm">
          {globalError}
        </div>
      )}

      {!companyManagementAvailable && <p role="status" className="mb-4 text-sm text-muted-foreground">会社単位の設定はDB反映待ちです。既存の工程表は引き続き利用できます。</p>}

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList>
          <TabsTrigger value="info">基本情報</TabsTrigger>
          <TabsTrigger value="members">メンバー管理</TabsTrigger>
          {permissions.canInviteMembers && companyManagementAvailable && (
            <TabsTrigger value="vendors">タスク割当</TabsTrigger>
          )}
          {permissions.canManageMembers && companyManagementAvailable && <TabsTrigger value="vendor-view">ベンダー閲覧範囲</TabsTrigger>}
        </TabsList>

        {/* 基本情報タブ */}
        <TabsContent value="info">
          <div className="space-y-4 mt-4 max-w-lg">
            <div className="space-y-1.5">
              <Label htmlFor="info-name">プロジェクト名 *</Label>
              <Input
                id="info-name"
                value={infoName}
                onChange={(e) => setInfoName(e.target.value)}
                placeholder="プロジェクト名"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="info-description">説明</Label>
              <Input
                id="info-description"
                value={infoDescription}
                onChange={(e) => setInfoDescription(e.target.value)}
                placeholder="説明（任意）"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="info-color">カラー</Label>
              <input
                id="info-color"
                type="color"
                value={infoColor}
                onChange={(e) => setInfoColor(e.target.value)}
                className="h-8 w-16 cursor-pointer rounded border border-input bg-transparent p-0.5"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="info-client-name">クライアント名</Label>
              <Input
                id="info-client-name"
                value={infoClientName}
                onChange={(e) => setInfoClientName(e.target.value)}
                placeholder="クライアント名（任意）"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="info-project-number">プロジェクト番号</Label>
              <Input
                id="info-project-number"
                value={infoProjectNumber}
                onChange={(e) => setInfoProjectNumber(e.target.value)}
                placeholder="プロジェクト番号（任意）"
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="info-start-date">開始日</Label>
                <Input
                  id="info-start-date"
                  type="date"
                  value={infoStartDate}
                  onChange={(e) => setInfoStartDate(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="info-end-date">終了日</Label>
                <Input
                  id="info-end-date"
                  type="date"
                  value={infoEndDate}
                  min={infoStartDate || undefined}
                  onChange={(e) => setInfoEndDate(e.target.value)}
                />
              </div>
            </div>
            {infoError && (
              <p className="text-sm text-destructive">{infoError}</p>
            )}
            {infoSuccess && (
              <p className="text-sm text-green-600">{infoSuccess}</p>
            )}
            <Button onClick={handleInfoSave} disabled={infoLoading}>
              {infoLoading ? '保存中...' : '保存'}
            </Button>
          </div>
        </TabsContent>

        {/* メンバー管理タブ */}
        <TabsContent value="members">
          <div className="mt-4 space-y-4">
            {!permissions.canManageMembers && (
              <p className="text-sm text-muted-foreground">メンバーの共有解除は、オーナーのアカウントで行ってください。</p>
            )}
            {permissions.canManageMembers && companyManagementAvailable && <div className="flex justify-end">
              <ProjectDirectorySharing projectId={project.id} companies={companies} endDate={project.end_date} onMembersChanged={refreshMembers} />
            </div>}
            <Tabs defaultValue="internal">
              <TabsList aria-label="メンバーの区分">
                <TabsTrigger value="internal">社内（{members.filter(member => member.role !== 'vendor').length}）</TabsTrigger>
                <TabsTrigger value="vendor">ベンダー（{members.filter(member => member.role === 'vendor').length}）</TabsTrigger>
              </TabsList>
              <TabsContent value="internal" className="mt-4 space-y-4">
                {renderMemberTable(false)}
              </TabsContent>
              <TabsContent value="vendor" className="mt-4 space-y-4">
                <div className="flex justify-end">
                  <Dialog>
                    <DialogTrigger render={<Button variant="outline" size="sm" />}>会社一覧</DialogTrigger>
                    <DialogContent className="sm:max-w-xl">
                      <DialogTitle>会社一覧</DialogTitle>
                      <DialogDescription>会社名の変更は、この会社の参加者全員に反映されます。所属・担当・追加閲覧・依頼履歴のない会社だけ削除できます。</DialogDescription>
                      {companyError && <p role="alert" className="text-sm text-destructive">{companyError}</p>}
                      {permissions.canManageMembers && companyManagementAvailable && <form className="flex gap-2" onSubmit={async event => {
                        event.preventDefault(); setCompanyError('')
                        try { await saveCompany(null, newCompanyName); setNewCompanyName('') }
                        catch (cause) { setCompanyError(cause instanceof Error ? cause.message : '会社を登録できませんでした。') }
                      }}><Input aria-label="新しい会社名" placeholder="新しい会社名" required maxLength={200} value={newCompanyName} onChange={event => setNewCompanyName(event.target.value)} /><Button type="submit">会社を追加</Button></form>}
                      <div className="max-h-[60vh] overflow-auto space-y-2">
                        {companies.map(company => <div key={company.id} className="flex items-center justify-between gap-3 border-b py-2">
                          <VendorCompanyEditor name={company.name} value={company.name} canEdit={permissions.canManageMembers && companyManagementAvailable} onSave={name => saveCompany(company.id, name)} />
                          <span className="shrink-0 text-xs text-muted-foreground">{members.filter(member => member.vendor_company_id === company.id).length}人</span>
                          {permissions.canManageMembers && companyManagementAvailable && <Button variant="ghost" size="sm" disabled={companyDeleting !== null || members.some(member => member.vendor_company_id === company.id) || tasks.some(task => task.assigned_company_id === company.id) || !!company.view_task_ids?.length} onClick={async () => {
                            setCompanyDeleting(company.id); setCompanyError('')
                            try {
                              const response = await fetch('/api/vendor-companies', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project_id: project.id, id: company.id }) })
                              const json = await response.json() as { error?: string }
                              if (!response.ok) throw new Error(json.error ?? '会社を削除できませんでした。')
                              setCompanies(previous => previous.filter(item => item.id !== company.id))
                            } catch (cause) { setCompanyError(cause instanceof Error ? cause.message : '削除できませんでした。') }
                            finally { setCompanyDeleting(null) }
                          }}>削除</Button>}
                        </div>)}
                        {!companies.length && <p className="py-4 text-sm text-muted-foreground">会社はまだ登録されていません。一覧の会社セルへ入力すると登録できます。</p>}
                      </div>
                    </DialogContent>
                  </Dialog>
                </div>
                <VendorMemberSheet members={members.filter(member => member.role === 'vendor')} companies={companies}
                  canEdit={permissions.canManageMembers && companyManagementAvailable} onCompany={companySaved}
                  onMember={updated => {
                    setMembers(previous => previous.map(member => member.id === updated.id ? { ...member, ...updated } : member))
                    setStoreMembers(useProjectStore.getState().members.map(member => member.id === updated.id ? { ...member, ...updated } : member))
                  }} onRemove={handleDelete} deletingIds={deletingIds} />
                {permissions.canInviteMembers && (
                <div className="border rounded-lg p-3 space-y-2">
                  <h3 className="font-medium text-sm">ベンダー招待</h3>
                  <form className="flex gap-2" onSubmit={event => { event.preventDefault(); void handleVendorInvite() }}>
                    <Input type="email" required aria-label="ベンダーのメールアドレス"
                      placeholder="メールアドレス" value={vendorEmail}
                      onChange={event => setVendorEmail(event.target.value)} />
                    <Button type="submit" disabled={vendorInviting || !vendorEmail.trim()}>
                      {vendorInviting ? '処理中...' : '招待'}
                    </Button>
                  </form>
                  <p className="text-xs text-muted-foreground">
                    登録済みの方はすぐに参加します。未登録の方は登録待ちになります。メールは自動送信されません。
                  </p>
                  <Button variant="outline" size="sm" onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(`${window.location.origin}/register`)
                      setVendorSuccess('登録用URLをコピーしました。相手に共有してください。')
                    } catch { setVendorError('URLをコピーできませんでした。') }
                  }}>登録用URLをコピー</Button>
                  {pendingInvites.filter(i => i.role === 'vendor').map(invite => (
                    <div key={invite.id} className="flex items-center justify-between gap-2 text-sm">
                      <span className="truncate">{invite.email}</span><Badge variant="secondary">登録待ち</Badge>
                    </div>
                  ))}
                  {vendorError && (
                    <p className="text-sm text-destructive">{vendorError}</p>
                  )}
                  {vendorSuccess && (
                    <p className="text-sm text-green-600">{vendorSuccess}</p>
                  )}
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
