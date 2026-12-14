const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isRequestId(value: unknown): value is string {
  return typeof value === 'string' && uuid.test(value)
}

export function parseVendorUpdateRequest(value: unknown) {
  if (!value || typeof value !== 'object') throw new Error('入力内容が不正です。')
  const body = value as Record<string, unknown>
  if (!isRequestId(body.project_id)) throw new Error('プロジェクトを指定してください。')
  if (typeof body.name !== 'string' || !body.name.trim() || body.name.trim().length > 100) {
    throw new Error('リクエスト名は1〜100文字で入力してください。')
  }
  if (!Array.isArray(body.company_ids) || !body.company_ids.length || body.company_ids.length > 100 || !body.company_ids.every(isRequestId)) {
    throw new Error('送信先の会社を選択してください。')
  }
  if (body.message != null && (typeof body.message !== 'string' || body.message.length > 4000)) {
    throw new Error('メッセージは4000文字以内で入力してください。')
  }
  if (body.due_date != null && (typeof body.due_date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(body.due_date)
    || !Number.isFinite(Date.parse(body.due_date)) || new Date(body.due_date).toISOString().slice(0, 10) !== body.due_date)) {
    throw new Error('期限の日付が不正です。')
  }
  return {
    projectId: body.project_id, name: body.name.trim(), companyIds: [...new Set(body.company_ids as string[])],
    message: typeof body.message === 'string' ? body.message.trim() : undefined,
    dueDate: typeof body.due_date === 'string' ? body.due_date : undefined,
  }
}

export function canDeleteVendorUpdateHistory(role: string | null | undefined): boolean {
  return role === 'owner'
}

export function parseVendorUpdateRequestDelete(value: unknown): { projectId: string; requestIds: string[] } {
  if (!value || typeof value !== 'object') throw new Error('削除する更新依頼を指定してください。')
  const body = value as Record<string, unknown>
  if (!isRequestId(body.projectId)) throw new Error('プロジェクトを指定してください。')
  if (!Array.isArray(body.requestIds) || !body.requestIds.length || body.requestIds.length > 200 || !body.requestIds.every(isRequestId)) {
    throw new Error('削除する更新依頼を1〜200件選択してください。')
  }
  return {
    projectId: body.projectId,
    requestIds: [...new Set(body.requestIds as string[])],
  }
}

export function latestCompletedUpdate(recipients: { status: string; responded_at?: string | null }[]): string | null {
  return recipients.reduce<string | null>((latest, recipient) => {
    const date = recipient.responded_at
    if (recipient.status !== 'completed' || !date || !Number.isFinite(Date.parse(date))) return latest
    return !latest || Date.parse(date) > Date.parse(latest) ? date : latest
  }, null)
}

export function pendingCompanyUpdates(requests: {
  name: string; due_date: string | null
  recipients: { id: string; company_id: string | null; status: string }[]
}[], companyId: string | null | undefined): { id: string; name: string; due_date: string | null }[] {
  if (!companyId) return []
  return requests.flatMap(request => request.recipients
    .filter(recipient => recipient.company_id === companyId && recipient.status === 'pending')
    .map(recipient => ({ id: recipient.id, name: request.name, due_date: request.due_date })))
}
