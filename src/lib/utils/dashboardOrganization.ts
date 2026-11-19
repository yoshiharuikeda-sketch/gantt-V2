export type Category = { id: string; name: string }
export type Organization = {
  archivedProjectIds?: string[]
  folders: Category[]
  labels: Category[]
  assignments: { projectId: string; folderId: string | null; labelIds: string[] }[]
}
export const ORGANIZATION_KEY = 'dashboard_organization'
export const emptyOrganization = (): Organization => ({ folders: [], labels: [], assignments: [] })

export function readOrganization(value: unknown): Organization {
  if (!value || typeof value !== 'object') return emptyOrganization()
  const data = value as Organization
  if (!Array.isArray(data.folders) || !Array.isArray(data.labels) || !Array.isArray(data.assignments)) return emptyOrganization()
  const validCategory = (item: Category) => item && typeof item.id === 'string' && typeof item.name === 'string'
  if (!data.folders.every(validCategory) || !data.labels.every(validCategory)
    || !data.assignments.every(item => item && typeof item.projectId === 'string'
      && (item.folderId === null || typeof item.folderId === 'string')
      && Array.isArray(item.labelIds) && item.labelIds.every(id => typeof id === 'string'))) return emptyOrganization()
  return { ...data, archivedProjectIds: Array.isArray(data.archivedProjectIds)
    ? data.archivedProjectIds.filter(id => typeof id === 'string') : [] }
}

// Personal display preferences only. Never use this metadata for authorization.
export function changeOrganization(current: Organization, input: unknown, projectIds: Set<string>): Organization {
  if (Array.isArray(input)) {
    if (!input.length || input.length > 1000 || input.some(Array.isArray)) throw new Error('操作が不正です。')
    return input.reduce<Organization>((value, operation) => changeOrganization(value, operation, projectIds), current)
  }
  if (!input || typeof input !== 'object') throw new Error('操作が不正です。')
  const op = input as Record<string, unknown>
  const next: Organization = structuredClone(current)
  if (op.type === 'archive') {
    if (typeof op.projectId !== 'string' || !projectIds.has(op.projectId)) throw new Error('参加しているプロジェクトを選択してください。')
    if (typeof op.archived !== 'boolean') throw new Error('アーカイブ指定が不正です。')
    const ids = new Set(next.archivedProjectIds ?? [])
    if (op.archived) ids.add(op.projectId)
    else ids.delete(op.projectId)
    next.archivedProjectIds = [...ids].filter(id => projectIds.has(id))
  } else if (op.type === 'category') {
    if (op.kind !== 'folders' && op.kind !== 'labels') throw new Error('種類が不正です。')
    const list = next[op.kind]
    if (typeof op.id !== 'string' || !/^[a-zA-Z0-9-]{1,64}$/.test(op.id)) throw new Error('IDが不正です。')
    if (typeof op.name !== 'string' || !op.name.trim() || op.name.trim().length > 40) throw new Error('名前は1〜40文字で入力してください。')
    const name = op.name.trim()
    if (list.some(item => item.id !== op.id && item.name === name)) throw new Error('同じ名前がすでにあります。')
    const existing = list.find(item => item.id === op.id)
    if (existing) existing.name = name
    else {
      if (list.length >= 30) throw new Error('作成できるのは各30件までです。')
      list.push({ id: op.id, name })
    }
  } else if (op.type === 'delete') {
    if (op.kind !== 'folders' && op.kind !== 'labels') throw new Error('種類が不正です。')
    next[op.kind] = next[op.kind].filter(item => item.id !== op.id)
    next.assignments = next.assignments.map(item => ({ ...item,
      folderId: op.kind === 'folders' && item.folderId === op.id ? null : item.folderId,
      labelIds: op.kind === 'labels' ? item.labelIds.filter(id => id !== op.id) : item.labelIds,
    }))
  } else if (op.type === 'assign') {
    if (typeof op.projectId !== 'string' || !projectIds.has(op.projectId)) throw new Error('参加しているプロジェクトを選択してください。')
    if (op.folderId !== null && !next.folders.some(item => item.id === op.folderId)) throw new Error('フォルダが見つかりません。')
    if (!Array.isArray(op.labelIds) || op.labelIds.some(id => typeof id !== 'string' || !next.labels.some(item => item.id === id))) throw new Error('ラベルが見つかりません。')
    next.assignments = next.assignments.filter(item => item.projectId !== op.projectId)
    next.assignments.push({ projectId: op.projectId, folderId: op.folderId as string | null, labelIds: [...new Set(op.labelIds as string[])] })
  } else throw new Error('操作が不正です。')
  next.assignments = next.assignments.filter(item => projectIds.has(item.projectId) && (item.folderId || item.labelIds.length))
  if (new TextEncoder().encode(JSON.stringify(next)).length > 12000) throw new Error('整理設定の保存容量を超えています。不要なフォルダやラベルを削除してください。')
  return next
}

export function matchesProjectView(project: { id: string; status: string }, organization: Organization, view: string): boolean {
  const archived = organization.archivedProjectIds?.includes(project.id) ?? false
  if (view === 'all') return true
  if (view === 'active') return project.status === 'active' && !archived
  if (view === 'archived') return archived
  return organization.assignments.some(item => item.projectId === project.id && item.labelIds.includes(view.slice(6)))
}
