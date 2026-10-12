'use client'

import { useState, useRef } from 'react'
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
import { VendorViewScope } from '@/components/vendor/VendorViewScope'
import { VendorTaskAssignment } from '@/components/vendor/VendorTaskAssignment'
import { useTaskStore } from '@/store/taskStore'
import { useProjectStore } from '@/store/projectStore'
import type {
  Project,
  MemberWithProfile,
  Task,
  Phase,
  UserPermissions,
  UserRole,
} from '@/types'

interface ProjectSettingsProps {
  project: Project
  members: MemberWithProfile[]
  tasks: Task[]
  pendingInvites: { id: string; email: string; role: string }[]
  phases: Phase[]
  currentUserId: string
  permissions: UserPermissions
}

// ロールは招待フォームで選択可能なものに制限する
const INTERNAL_ROLES: UserRole[] = ['editor', 'viewer']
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

  const [tasks, setTasks] = useState(initialTasks)
  const [activeTab, setActiveTab] = useState('members')

  const [pendingInvites, setPendingInvites] = useState(initialPending)
  const [members, setMembers] = useState<MemberWithProfile[]>(initialMembers)
  const [roleChangingIds, setRoleChangingIds] = useState<Set<string>>(new Set())
  const [deletingIds, setDeletingIds] = useState<Set<string>>(new Set())
  const [globalError, setGlobalError] = useState<string | null>(null)

  // 社内メンバー招待フォーム
  const [internalEmail, setInternalEmail] = useState('')
  const [internalEmails, setInternalEmails] = useState<{ name: string; email: string }[]>([])
  const [internalRole, setInternalRole] = useState<UserRole>('viewer')
  const [internalInviting, setInternalInviting] = useState(false)
  const [internalError, setInternalError] = useState<string | null>(null)
  const [internalResults, setInternalResults] = useState<{ email: string; success: boolean; pending?: boolean; message: string }[]>([])
  const [copyLabel, setCopyLabel] = useState('コピー')

  // コンタクトサジェスト
  const [contactSuggestions, setContactSuggestions] = useState<{ name: string; email: string; department: string }[]>([])
  const [showSuggestions, setShowSuggestions] = useState(false)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // ベンダー招待フォーム
  const [vendorEmail, setVendorEmail] = useState('')
  const [vendorInviting, setVendorInviting] = useState(false)
  const [vendorError, setVendorError] = useState<string | null>(null)
  const [vendorSuccess, setVendorSuccess] = useState<string | null>(null)

  const updateTask = useTaskStore((s) => s.updateTask)
  const setStoreMembers = useProjectStore((s) => s.setMembers)

  async function handleInternalInvite() {
    // Build the list of targets: chips take priority; fall back to typed text
    const targets: { name: string; email: string }[] =
      internalEmails.length > 0
        ? internalEmails
        : internalEmail.trim()
          ? [{ name: internalEmail.trim(), email: internalEmail.trim() }]
          : []
    if (targets.length === 0) return

    setInternalInviting(true)
    setInternalError(null)
    setInternalResults([])

    const results: { email: string; success: boolean; pending?: boolean; message: string }[] = []
    for (const target of targets) {
      try {
        const res = await fetch('/api/members', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            project_id: project.id,
            email: target.email,
            role: internalRole,
          }),
        })
        const json = await res.json() as { error?: string; data?: unknown; pending?: boolean }
        if (!res.ok) throw new Error(json.error ?? '招待に失敗しました')
        results.push({
          email: target.email,
          success: true,
          pending: json.pending === true,
          message: json.pending ? '招待を保存しました' : '招待しました',
        })
      } catch (err) {
        results.push({
          email: target.email,
          success: false,
          message: err instanceof Error ? err.message : '招待に失敗しました',
        })
      }
    }

    setInternalResults(results)
    setInternalEmails([])
    setInternalEmail('')
    try { await refreshMembers() } catch (err) { setInternalError(err instanceof Error ? err.message : '一覧を更新できませんでした') }
    setInternalInviting(false)
  }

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
        : 'ベンダーを追加しました。「ベンダー管理」で担当タスクを設定できます。')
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

  async function handleVendorAssign(taskId: string, vendorId: string | null) {
    const task = tasks.find((t) => t.id === taskId)
    if (!task) return
    // Optimistic update to store
    updateTask(taskId, { assignee_id: vendorId })
    const res = await fetch('/api/tasks', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: taskId, assignee_id: vendorId, version: task.version }),
    })
    const json = await res.json() as { error?: string; data?: Task }
    if (!res.ok) {
      // Revert
      updateTask(taskId, { assignee_id: task.assignee_id })
      throw new Error(json.error ?? 'ベンダー割当に失敗しました')
    }
    if (json.data) {
      const saved = json.data
      setTasks(prev => prev.map(t => t.id === taskId ? saved : t))
      updateTask(taskId, saved)
    }
  }

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => router.back()}>
            ← 戻る
          </Button>
          <h1 className="text-xl font-semibold">{project.name} — 設定</h1>
        </div>
        {activeTab === 'info' && (
          <Button onClick={handleInfoSave} disabled={infoLoading}>
            {infoLoading ? '保存中...' : '保存'}
          </Button>
        )}
      </div>

      {globalError && (
        <div className="mb-4 p-3 rounded-md bg-destructive/10 text-destructive text-sm">
          {globalError}
        </div>
      )}

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList>
          <TabsTrigger value="info">基本情報</TabsTrigger>
          <TabsTrigger value="members">メンバー管理</TabsTrigger>
          {permissions.canInviteMembers && (
            <TabsTrigger value="vendors">ベンダー管理</TabsTrigger>
          )}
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
          <div className="space-y-6 mt-4">
            {!permissions.canManageMembers && (
              <p className="text-sm text-muted-foreground">メンバーの共有解除は、オーナーのアカウントで行ってください。</p>
            )}
            {/* メンバー一覧 */}
            <div className="border rounded-lg overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-muted/50">
                  <tr>
                    <th className="text-left p-3 font-medium">名前</th>
                    <th className="text-left p-3 font-medium">メール</th>
                    <th className="text-left p-3 font-medium">ロール</th>
                    <th className="text-left p-3 font-medium">参加日</th>
                    <th className="text-left p-3 font-medium">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {members.map((member) => (
                    <tr key={member.id} className="border-t">
                      <td className="p-3">
                        {member.profiles?.display_name ?? '—'}
                      </td>
                      <td className="p-3 text-muted-foreground">
                        {member.profiles?.email ?? '—'}
                      </td>
                      <td className="p-3">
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
                            担当タスク数: {tasks.filter(t => t.assignee_id === member.user_id).length}件
                          </p>
                        )}
                      </td>
                      <td className="p-3 text-muted-foreground">
                        {new Date(member.joined_at).toLocaleDateString('ja-JP')}
                      </td>
                        <td className="p-3">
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
                </tbody>
              </table>
            </div>

            {/* 招待フォーム（オーナー・編集者） */}
            {permissions.canInviteMembers && (
              <div className="space-y-4">
                {/* 社内メンバー招待 */}
                <div className="border rounded-lg p-4 space-y-3">
                  <h3 className="font-medium text-sm">社内メンバー招待</h3>
                  <div className="flex gap-2 items-start">
                    {/* Chip + input container */}
                    <div className="flex-1 relative">
                      <div className="border rounded-md px-2 py-1.5 flex flex-wrap gap-1 items-center min-h-10 focus-within:ring-2 focus-within:ring-ring">
                        {internalEmails.map((contact, i) => (
                          <span
                            key={i}
                            className="bg-indigo-100 text-indigo-800 text-sm rounded px-2 py-0.5 flex items-center gap-1"
                          >
                            {contact.name}
                            <button
                              type="button"
                              className="text-indigo-400 hover:text-indigo-700"
                              onClick={() =>
                                setInternalEmails((prev) => prev.filter((_, idx) => idx !== i))
                              }
                            >
                              ×
                            </button>
                          </span>
                        ))}
                        <Input
                          type="text"
                          placeholder={internalEmails.length === 0 ? '名前またはメールアドレス' : ''}
                          value={internalEmail}
                          className="border-0 shadow-none focus-visible:ring-0 p-0 h-auto flex-1 min-w-32 text-sm"
                          onChange={(e) => {
                            const value = e.target.value
                            setInternalEmail(value)
                            if (debounceRef.current) clearTimeout(debounceRef.current)
                            if (value.length >= 2) {
                              debounceRef.current = setTimeout(async () => {
                                try {
                                  const res = await fetch(`/api/contacts?q=${encodeURIComponent(value)}`)
                                  if (res.ok) {
                                    const data = await res.json()
                                    setContactSuggestions(data)
                                    setShowSuggestions(true)
                                  }
                                } catch {
                                  // ignore fetch errors
                                }
                              }, 300)
                            } else {
                              setContactSuggestions([])
                              setShowSuggestions(false)
                            }
                          }}
                          onBlur={() => {
                            setTimeout(() => setShowSuggestions(false), 300)
                          }}
                        />
                      </div>
                      {showSuggestions && contactSuggestions.length > 0 && (
                        <div className="absolute z-50 left-0 right-0 mt-1 bg-white border rounded-md shadow-md max-h-60 overflow-y-auto" onMouseDown={(e) => e.preventDefault()}>
                          {contactSuggestions.map((c, i) => (
                            <button
                              key={i}
                              type="button"
                              className="w-full text-left px-3 py-2 hover:bg-muted transition-colors"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => {
                                setInternalEmails((prev) => [
                                  ...prev,
                                  { name: c.name || c.email, email: c.email },
                                ])
                                setInternalEmail('')
                                setContactSuggestions([])
                                setShowSuggestions(false)
                              }}
                            >
                              <div className="text-sm">
                                <span className="font-medium">{c.name}</span>
                                {c.department && (
                                  <span className="text-muted-foreground ml-2 text-xs">{c.department}</span>
                                )}
                              </div>
                              <div className="text-xs text-muted-foreground">{c.email}</div>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <Select
                      value={internalRole}
                      onValueChange={(v) => setInternalRole(v as UserRole)}
                    >
                      <SelectTrigger className="w-36">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {INTERNAL_ROLES.map((role) => (
                          <SelectItem key={role} value={role}>
                            {ROLE_LABELS[role]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      onClick={handleInternalInvite}
                      disabled={internalInviting || (internalEmails.length === 0 && !internalEmail.trim())}
                    >
                      {internalInviting ? '送信中...' : '招待'}
                    </Button>
                  </div>
                  {internalError && (
                    <p className="text-sm text-destructive">{internalError}</p>
                  )}
                  {internalResults.length > 0 && (
                    <div className="space-y-1">
                      {internalResults.every((r) => r.success) ? (
                        <div className="space-y-2">
                          {internalResults.every((r) => r.pending) ? (
                            <p className="text-sm text-green-600">
                              招待を保存しました。相手がアカウント登録後に自動的にプロジェクトに追加されます。以下のURLを共有してください
                            </p>
                          ) : internalResults.some((r) => r.pending) ? (
                            <p className="text-sm text-green-600">
                              招待しました（一部はアカウント登録後に自動追加されます）。以下のURLを共有してください
                            </p>
                          ) : (
                            <p className="text-sm text-green-600">招待しました。以下のURLを相手に共有してください</p>
                          )}
                          <div className="flex items-center gap-2">
                            <code className="flex-1 text-sm bg-muted px-3 py-1.5 rounded border select-all">
                              {`${window.location.origin}/projects/${project.id}`}
                            </code>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                navigator.clipboard.writeText(`${window.location.origin}/projects/${project.id}`)
                                setCopyLabel('コピーしました！')
                                setTimeout(() => setCopyLabel('コピー'), 2000)
                              }}
                            >
                              {copyLabel}
                            </Button>
                          </div>
                        </div>
                      ) : (
                        internalResults.map((r, i) => (
                          <p key={i} className={`text-sm ${r.success ? 'text-green-600' : 'text-destructive'}`}>
                            {r.email}: {r.message}
                          </p>
                        ))
                      )}
                    </div>
                  )}
                </div>

                {/* ベンダー招待 */}
                <div className="border rounded-lg p-4 space-y-3">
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
              </div>
            )}

          </div>
        </TabsContent>

        {/* ベンダー管理タブ */}
        {permissions.canInviteMembers && (
          <TabsContent value="vendors">
            <div className="space-y-8 mt-4">
              {permissions.canManageMembers && <section className="space-y-3">
                <h3 className="font-medium">ベンダーの閲覧範囲</h3>
                <p className="text-sm text-muted-foreground">担当タスクとその配下は常に閲覧できます。ここでは担当外の工程への閲覧権限だけを追加・解除します。</p>
                {members.filter(member => member.role === 'vendor').map(member => <VendorViewScope
                  key={member.id} member={member} tasks={tasks}
                  onSaved={updated => {
                    setMembers(prev => prev.map(item => item.id === updated.id ? updated : item))
                    setStoreMembers(useProjectStore.getState().members.map(item => item.id === updated.id ? { ...item, ...updated } : item))
                  }} />)}
                {!members.some(member => member.role === 'vendor') && <p className="text-sm text-muted-foreground">ベンダーを追加すると閲覧範囲を設定できます。</p>}
              </section>}
              {/* タスクへのベンダー割当 */}
              <div className="border rounded-lg p-4 space-y-3">
                <h3 className="font-medium">担当タスク</h3>
                <p className="text-sm text-muted-foreground">ベンダーは担当タスクより下の階層を編集できます。担当タスク自体と、担当者が設定されたタスクは編集できません。</p>
                <VendorTaskAssignment
                  tasks={tasks}
                  vendorMembers={members}
                  onAssign={handleVendorAssign}
                />
              </div>

            </div>
          </TabsContent>
        )}
      </Tabs>
    </div>
  )
}
