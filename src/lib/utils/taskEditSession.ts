import type { Task } from '../../types/database.ts'
import { normalizeProgressReport } from './progressReporting.ts'
import { sideTaskInput } from './sideTasks.ts'
import { EditHistory } from './editHistory.ts'

const fields = ['name', 'is_side_task', 'description', 'start_date', 'end_date', 'duration_mode', 'progress', 'delay_days', 'progress_reported_at', 'custom_fields', 'status',
  'assignee_id', 'assigned_company_id', 'vendor_id', 'phase_id', 'dependencies', 'display_order'] as const
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
type Write = { url: string; init: RequestInit; before: Task[] }
export type EditSaveStatus = { pending: number; error: string | null; retrying?: boolean; authExpired?: boolean }

export class TaskEditSession {
  tasks: Task[]
  private writes: Write[] = []
  private running = false
  private retrying = false
  private authExpired = false
  private error: string | null = null
  private versions = new Map<string, number>()
  private generations = new Map<string, string>()
  private listeners = new Set<() => void>()
  private status: EditSaveStatus = { pending: 0, error: null }
  private needsRefresh = false
  private revision = 0
  private closed = false
  private controller = new AbortController()
  readonly projectId: string
  readonly history: EditHistory
  private send: typeof fetch
  private publish: (tasks: Task[]) => void

  constructor(projectId: string, tasks: Task[], history: EditHistory,
    send: typeof fetch, publish: (tasks: Task[]) => void) {
    this.projectId = projectId; this.history = history; this.send = send; this.publish = publish
    this.tasks = structuredClone(tasks)
    for (const task of tasks) { this.versions.set(task.id, task.version); this.generations.set(task.id, task.created_at) }
  }

  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener) } }
  snapshot = () => this.status
  private notify() {
    this.status = {
      pending: this.writes.length,
      error: this.error,
      ...(this.retrying ? { retrying: true } : {}),
      ...(this.authExpired ? { authExpired: true } : {}),
    }
    for (const listener of this.listeners) listener()
  }

  patchMany(patches: (Partial<Task> & Pick<Task, 'id'>)[]): Promise<Response[]> {
    if (patches.some(patch => !this.tasks.some(task => task.id === patch.id))) return Promise.reject(new Error('編集対象のタスクがありません。'))
    this.history.beginGesture()
    try {
      return Promise.all(patches.map(patch => this.request('/api/tasks', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch) })))
    } finally { this.history.endGesture() }
  }

  // This acknowledges the local edit only. Server confirmation is exposed by
  // snapshot(); callers must not interpret this response as a completed DB write.
  request(url: string, init: RequestInit): Promise<Response> {
    if (this.closed) return Promise.reject(new Error('編集セッションが終了しています。'))
    let body = typeof init.body === 'string' ? JSON.parse(init.body) as Record<string, unknown> : {}
    if (url === '/api/tasks' && (init.method === 'POST' || init.method === 'PATCH')) {
      body = Array.isArray(body.tasks)
        ? { ...body, tasks: body.tasks.map(input => sideTaskInput(input as Partial<Task>)) }
        : sideTaskInput(body as Partial<Task>)
      init = { ...init, body: JSON.stringify(body) }
    }
    const before = structuredClone(this.tasks)
    let rows = [...this.tasks]
    let data: Task | Task[] | null = null
    if (init.method === 'DELETE') {
      const id = new URL(url, 'http://localhost').searchParams.get('id')
      const removed = new Set([id])
      for (let n = 0; n < rows.length; n++) for (const task of rows) {
        if (removed.has(task.parent_task_id)) removed.add(task.id)
      }
      rows = rows.filter(task => !removed.has(task.id))
    } else if (url.endsWith('/hierarchy') || url.endsWith('/reorder')) {
      const positions = (body.positions ?? body.items) as { id: string; parent_task_id?: string | null; display_order: number }[]
      rows = rows.map(task => ({ ...task, ...positions.find(position => position.id === task.id) }))
      data = url.endsWith('/hierarchy') ? rows : null
    } else if (init.method === 'POST') {
      const inputs = ((Array.isArray(body.tasks) ? body.tasks : [body]) as (Partial<Task> & Pick<Task, 'project_id' | 'name'>)[]).map(input => input.progress || input.delay_days != null ? normalizeProgressReport({ start_date: null, end_date: null, progress: 0 }, input) : input)
      const now = new Date().toISOString()
      const created: Task[] = inputs.map(input => ({
        phase_id: null, parent_task_id: null, description: null, assignee_id: null, vendor_id: null,
        start_date: null, end_date: null, progress: 0, status: 'not_started', display_order: rows.length,
        dependencies: [], version: 1, updated_by: null, created_at: now, updated_at: now,
        ...input, id: input.id ?? crypto.randomUUID(),
      }))
      rows.push(...created)
      body.tasks = Array.isArray(body.tasks) ? created : undefined
      if (!Array.isArray(body.tasks)) Object.assign(body, created[0])
      init = { ...init, body: JSON.stringify(body) }
      data = Array.isArray(body.tasks) ? created : created[0]
    } else if (init.method === 'PATCH') {
      const task = rows.find(task => task.id === body.id)
      if (!task) return Promise.reject(new Error('編集対象のタスクがありません。'))
      const updates = normalizeProgressReport(task, Object.fromEntries(fields.filter(field => field in body).map(field => [field, body[field]])) as Partial<Task>)
      Object.assign(body, updates)
      init = { ...init, body: JSON.stringify(body) }
      data = { ...task, ...updates }
      rows = rows.map(row => row.id === task.id ? data as Task : row)
    } else return Promise.reject(new Error('未対応のタスク操作です。'))
    this.tasks = rows
    this.revision++
    this.history.record({ key: `tasks:${this.projectId}`, before: JSON.stringify(before), after: JSON.stringify(rows),
      apply: (target, previous) => this.restore(JSON.parse(previous) as Task[], JSON.parse(target) as Task[]) })
    this.enqueue({ url, init, before })
    return Promise.resolve(Response.json({ data }, { headers: { 'X-Local-Edit': 'queued' } }))
  }

  private enqueue(write: Write) { this.writes.push(write); this.notify(); void this.drain() }

  private restore(from: Task[], to: Task[]) {
    if (this.closed) return
    const fromMap = new Map(from.map(task => [task.id, task]))
    const toMap = new Map(to.map(task => [task.id, task]))
    const removed = from.filter(task => !toMap.has(task.id))
    const added = to.filter(task => !fromMap.has(task.id))
    const roots = removed.filter(task => !removed.some(parent => parent.id === task.parent_task_id))
    let next = this.tasks.filter(task => !removed.some(row => row.id === task.id))
    next.push(...added)
    next = next.map(task => {
      const previous = fromMap.get(task.id), target = toMap.get(task.id)
      if (!previous || !target) return task
      return { ...task, ...Object.fromEntries([...fields, 'parent_task_id' as const]
        .filter(field => !same(previous[field], target[field])).map(field => [field, field === 'is_side_task' ? target[field] ?? false : field === 'duration_mode' ? target[field] ?? 'calendar' : field === 'progress_reported_at' ? target[field] ?? null : field === 'custom_fields' ? target[field] ?? {} : target[field]])) }
    })
    this.tasks = next
    this.revision++
    this.publish(next)
    const write = (url: string, method: string, body?: unknown) => this.enqueue({ url,
      init: { method, headers: { 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) }, before: from })
    for (const task of roots) write(`/api/tasks?id=${encodeURIComponent(task.id)}`, 'DELETE')
    // Parents must exist before their children, including a restored whole subtree.
    const remaining = new Map(added.map(task => [task.id, task]))
    while (remaining.size) {
      const ready = [...remaining.values()].filter(task => !task.parent_task_id || !remaining.has(task.parent_task_id))
      if (!ready.length) throw new Error('タスクの階層を復元できません。')
      for (const task of ready) { write('/api/tasks', 'POST', task); remaining.delete(task.id) }
    }
    for (const task of to) {
      const previous = fromMap.get(task.id)
      if (!previous) continue
      const changes = Object.fromEntries(fields.filter(field => !same(previous[field], task[field])).map(field => [field, field === 'is_side_task' ? task[field] ?? false : field === 'duration_mode' ? task[field] ?? 'calendar' : field === 'progress_reported_at' ? task[field] ?? null : field === 'custom_fields' ? task[field] ?? {} : task[field]]))
      if (Object.keys(changes).length) write('/api/tasks', 'PATCH', { id: task.id, version: task.version, ...changes })
    }
    if (to.some(task => fromMap.has(task.id) && fromMap.get(task.id)?.parent_task_id !== task.parent_task_id)) {
      write('/api/tasks/hierarchy', 'POST', { projectId: this.projectId,
        positions: next.map(({ id, parent_task_id, display_order }) => ({ id, parent_task_id, display_order })),
        versions: next.map(({ id, version }) => ({ id, version })) })
    }
  }

  private async drain() {
    if (this.closed || this.running || this.error) return
    this.running = true
    try {
      while (this.writes.length) {
        const write = this.writes[0]
        const body = typeof write.init.body === 'string' ? JSON.parse(write.init.body) as Record<string, unknown> : null
        if (body && write.init.method === 'PATCH' && typeof body.id === 'string') body.version = this.versions.get(body.id) ?? body.version
        if (body && Array.isArray(body.versions)) body.versions = (body.versions as { id: string; version: number }[])
          .map(row => ({ ...row, version: this.versions.get(row.id) ?? row.version }))
        let url = write.url
        if (write.init.method === 'DELETE') {
          const target = new URL(url, 'http://localhost')
          const version = this.versions.get(target.searchParams.get('id') ?? '')
          if (version !== undefined) target.searchParams.set('version', String(version))
          url = `${target.pathname}${target.search}`
        }
        const response = await this.send(url, { ...write.init, signal: this.controller.signal, ...(body ? { body: JSON.stringify(body) } : {}) })
        if (this.closed) return
        if (response.status === 401) {
          this.authExpired = true
          throw new Error('ログインの有効期限が切れました。再ログインしてください。')
        }
        const result = await response.json() as { data?: Task | Task[] | null; versions?: { id: string; version: number }[]; error?: string }
        if (!response.ok) throw new Error(result.error ?? `保存に失敗しました (${response.status})。`)
        this.authExpired = false
        const saved = Array.isArray(result.data) ? result.data : result.data ? [result.data] : []
        for (const task of [...saved, ...(result.versions ?? [])]) this.versions.set(task.id, task.version)
        for (const task of saved) this.generations.set(task.id, task.created_at)
        if (write.init.method === 'DELETE') {
          const id = new URL(write.url, 'http://localhost').searchParams.get('id')
          if (id) this.versions.delete(id)
        }
        // Only server metadata is merged; an older response must never replace a
        // newer edit or an undo already shown on screen.
        this.tasks = this.tasks.map(task => ({ ...task, version: this.versions.get(task.id) ?? task.version,
          access: saved.find(row => row.id === task.id)?.access ?? task.access,
          created_at: saved.find(row => row.id === task.id)?.created_at ?? task.created_at,
          updated_at: saved.find(row => row.id === task.id)?.updated_at ?? task.updated_at }))
        this.publish(this.tasks)
        this.writes.shift()
        this.notify()
      }
    } catch (error) {
      this.error = error instanceof Error ? error.message : '保存に失敗しました。'
      this.notify()
    } finally { this.running = false }
    if (this.needsRefresh && !this.writes.length && !this.error) void this.refresh()
  }

  dispose() { this.closed = true; this.controller.abort(); this.writes = []; this.notify() }

  async refresh() {
    if (this.closed) return
    if (this.writes.length) { this.needsRefresh = true; return }
    const revision = this.revision
    this.needsRefresh = false
    try {
      const response = await this.send(`/api/tasks?projectId=${encodeURIComponent(this.projectId)}`, { method: 'GET', signal: this.controller.signal })
      if (!response.ok) return
      const { data } = await response.json() as { data: Task[] }
      if (revision === this.revision && !this.writes.length) this.receive(data)
      else this.needsRefresh = true
    } catch { this.needsRefresh = true }
  }

  receive(tasks: Task[]) {
    if (this.closed) return
    if (this.writes.length) { this.needsRefresh = true; return }
    this.tasks = tasks
    this.revision++
    for (const task of tasks) { this.versions.set(task.id, task.version); this.generations.set(task.id, task.created_at) }
    this.publish(tasks)
  }

  receiveRow(task: Task | null, id: string) {
    if (this.closed) return
    if (this.writes.length) { this.needsRefresh = true; return }
    if (!task || !this.tasks.some(row => row.id === id)) { void this.refresh(); return }
    const generation = this.generations.get(id) ?? ''
    if (task.created_at < generation || (task.created_at === generation && task.version < (this.versions.get(id) ?? 0))) return
    this.receive([...this.tasks.filter(row => row.id !== id), task])
  }

  retry = async () => {
    if (this.closed || this.running || !this.error) return
    this.running = true
    this.retrying = true
    this.notify()
    let shouldDrain = false
    try {
      const response = await this.send(`/api/tasks?projectId=${encodeURIComponent(this.projectId)}`, { method: 'GET', signal: this.controller.signal })
      if (this.closed) return
      if (response.status === 401) {
        this.authExpired = true
        throw new Error('ログインの有効期限が切れました。再ログインしてください。')
      }
      if (!response.ok) throw new Error('保存状態を確認できませんでした。')
      this.authExpired = false
      const { data } = await response.json() as { data: Task[] }
      const server = new Map(data.map(task => [task.id, task]))
      const initial = new Map((this.writes[0]?.before ?? this.tasks).map(task => [task.id, task]))
      const desired = new Map(this.tasks.map(task => [task.id, task]))
      const touched = new Map<string, Set<keyof Task>>()
      const candidates = new Map<string, Map<keyof Task, unknown[]>>()
      const touch = (id: string, keys: (keyof Task)[], row?: Partial<Task>) => {
        const keysForId = touched.get(id) ?? new Set<keyof Task>()
        const values = candidates.get(id) ?? new Map<keyof Task, unknown[]>()
        for (const key of keys) {
          keysForId.add(key)
          if (row && key in row) values.set(key, [...(values.get(key) ?? []), row[key]])
        }
        touched.set(id, keysForId); candidates.set(id, values)
      }
      const editable = [...fields, 'parent_task_id' as const]
      for (const write of this.writes) {
        const body = typeof write.init.body === 'string' ? JSON.parse(write.init.body) as Record<string, unknown> : {}
        if (write.init.method === 'DELETE') {
          const root = new URL(write.url, 'http://localhost').searchParams.get('id')
          const removed = new Set([root])
          for (let i = 0; i < write.before.length; i++) for (const task of write.before) if (removed.has(task.parent_task_id)) removed.add(task.id)
          for (const task of write.before) if (removed.has(task.id)) touch(task.id, editable, task)
        } else if (write.url.endsWith('/hierarchy') || write.url.endsWith('/reorder')) {
          for (const row of (body.positions ?? body.items) as Partial<Task>[]) if (row.id) touch(row.id, editable.filter(key => key in row), row)
        } else {
          for (const row of (Array.isArray(body.tasks) ? body.tasks : [body]) as Partial<Task>[]) {
            if (row.id) touch(row.id, editable.filter(key => key in row), row)
          }
        }
      }
      const merged = new Map(server)
      for (const [id, keys] of touched) {
        const current = server.get(id), before = initial.get(id), target = desired.get(id)
        if (current) {
          for (const key of keys) {
            const accepted = [before?.[key], target?.[key], ...(candidates.get(id)?.get(key) ?? [])]
            if (!accepted.some(value => same(current[key], value))) throw new Error('他の編集と競合しています。内容を確認してください。')
          }
        } else if (before && target && !this.writes.some(write => write.init.method === 'DELETE')) {
          throw new Error('タスクが削除されています。内容を確認してください。')
        }
        if (!target) merged.delete(id)
        else merged.set(id, current ? { ...current, ...Object.fromEntries([...keys].map(key => [key, target[key]])) } : target)
      }
      this.writes = []
      this.versions = new Map(data.map(task => [task.id, task.version]))
      this.error = null
      this.tasks = data
      this.restore(data, [...merged.values()])
      shouldDrain = true
    } catch (error) {
      this.error = error instanceof Error ? error.message : '再試行できませんでした。'
    } finally { this.running = false }
    if (shouldDrain) await this.drain()
    this.retrying = false
    this.notify()
  }

  discard = async () => {
    if (this.closed || this.running) return false
    this.running = true
    this.retrying = true
    this.notify()
    try {
      const response = await this.send(`/api/tasks?projectId=${encodeURIComponent(this.projectId)}`, { method: 'GET', signal: this.controller.signal })
      if (this.closed) return false
      if (response.status === 401) {
        this.authExpired = true
        throw new Error('ログインの有効期限が切れました。再ログインしてください。')
      }
      if (!response.ok) throw new Error('最新の状態を取得できませんでした。')
      const { data } = await response.json() as { data: Task[] }
      this.writes = []
      this.error = null
      this.authExpired = false
      this.history.clear()
      this.receive(data)
      return true
    } catch (error) {
      this.error = error instanceof Error ? error.message : '最新の状態を取得できませんでした。'
      return false
    } finally {
      this.running = false
      this.retrying = false
      this.notify()
    }
  }
}
