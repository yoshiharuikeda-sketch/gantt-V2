export type AppearanceRecord<T> = { preferences: T; version: number }

// Serialize writes per project, and ignore reads that started before a newer write.
export class SharedAppearanceClient<T> {
  private records = new Map<string, AppearanceRecord<T>>()
  private queues = new Map<string, Promise<boolean>>()
  private revisions = new Map<string, number>()
  private desired = new Map<string, T>()
  private unsaved = new Set<string>()
  private attempted = new Map<string, Set<string>>()
  private read: (value: unknown) => T
  private publish: (key: string, preferences: T) => void
  private status: (key: string, error: string | null, loading: boolean, saving: boolean, authExpired?: boolean) => void
  private request: typeof fetch
  private retainUnsaved: boolean
  constructor(
    read: (value: unknown) => T,
    publish: (key: string, preferences: T) => void,
    status: (key: string, error: string | null, loading: boolean, saving: boolean, authExpired?: boolean) => void,
    request: typeof fetch = (...args) => globalThis.fetch(...args),
    retainUnsaved = false,
  ) { this.read = read; this.publish = publish; this.status = status; this.request = request; this.retainUnsaved = retainUnsaved }

  isEmpty(key: string) { return this.records.get(key)?.version === 0 }

  async load(key: string) {
    if (this.queues.has(key) || (this.retainUnsaved && this.unsaved.has(key))) return false
    const revision = (this.revisions.get(key) ?? 0) + 1
    this.revisions.set(key, revision)
    this.status(key, null, !this.records.has(key), false)
    try {
      const response = await this.request(`/api/projects/${encodeURIComponent(key)}/appearance`, { cache: 'no-store' })
      if (response.status === 401) {
        if (this.revisions.get(key) === revision) this.status(key, 'ログインの有効期限が切れました。再ログインしてください。', false, false, true)
        return false
      }
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || '表示設定を読み込めませんでした。')
      if (this.revisions.get(key) !== revision || this.queues.has(key)) return false
      const record = { preferences: this.read(result.data?.preferences), version: result.data?.version ?? 0 }
      this.records.set(key, record)
      this.desired.delete(key)
      this.publish(key, record.preferences)
      this.status(key, null, false, false, false)
      return true
    } catch (error) {
      if (this.revisions.get(key) === revision) this.status(key, error instanceof Error ? error.message : '表示設定を読み込めませんでした。', false, false, false)
      return false
    }
  }

  save(key: string, preferences: T): Promise<boolean> {
    if (!this.records.has(key)) return Promise.resolve(false)
    this.desired.set(key, preferences)
    const attempted = this.attempted.get(key) ?? new Set<string>()
    attempted.add(JSON.stringify(preferences)); this.attempted.set(key, attempted)
    const revision = (this.revisions.get(key) ?? 0) + 1
    this.revisions.set(key, revision)
    this.publish(key, preferences)
    this.status(key, null, false, true)
    const previous = this.queues.get(key) ?? Promise.resolve(true)
    const queued = previous.then(async succeeded => {
      try {
        if (!succeeded) throw new Error('表示設定を再読み込みしてから変更してください。')
        const record = this.records.get(key)!
        const response = await this.request(`/api/projects/${encodeURIComponent(key)}/appearance`, {
          method: 'PUT', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ preferences, version: record.version }),
        })
        if (response.status === 401) {
          this.unsaved.add(key)
          if (this.revisions.get(key) === revision) {
            if (!this.retainUnsaved) this.publish(key, this.records.get(key)!.preferences)
            this.status(key, 'ログインの有効期限が切れました。再ログインしてください。', false, false, true)
          }
          return false
        }
        const result = await response.json()
        if (!response.ok) throw new Error(result.error || '表示設定を保存できませんでした。')
        const saved = { preferences: this.read(result.data.preferences), version: result.data.version }
        this.records.set(key, saved)
        this.unsaved.delete(key)
        if (this.revisions.get(key) === revision) {
          this.attempted.delete(key)
          this.publish(key, saved.preferences)
          this.status(key, null, false, false, false)
        }
        return true
      } catch (error) {
        this.unsaved.add(key)
        if (this.revisions.get(key) === revision) {
          if (!this.retainUnsaved) this.publish(key, this.records.get(key)!.preferences)
          this.status(key, error instanceof Error ? error.message : '表示設定を保存できませんでした。', false, false, false)
        }
        return false
      } finally {
        if (this.queues.get(key) === queued) this.queues.delete(key)
      }
    })
    this.queues.set(key, queued)
    return queued
  }

  async retry(key: string) {
    const preferences = this.desired.get(key)
    if (preferences === undefined) return this.load(key)
    this.status(key, null, false, true, false)
    await this.queues.get(key)
    try {
      const response = await this.request(`/api/projects/${encodeURIComponent(key)}/appearance`, { cache: 'no-store' })
      if (response.status === 401) {
        this.status(key, 'ログインの有効期限が切れました。再ログインしてください。', false, false, true)
        return false
      }
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || '保存状態を確認できませんでした。')
      const current = { preferences: this.read(result.data?.preferences), version: result.data?.version ?? 0 }
      const confirmed = this.records.get(key)
      if (JSON.stringify(current.preferences) !== JSON.stringify(confirmed?.preferences) &&
        !this.attempted.get(key)?.has(JSON.stringify(current.preferences))) throw new Error('他の表示設定と競合しています。内容を確認してください。')
      this.records.set(key, current)
      return this.save(key, preferences)
    } catch (error) {
      this.status(key, error instanceof Error ? error.message : '再試行できませんでした。', false, false, false)
      return false
    }
  }

  async discard(key: string) {
    this.desired.delete(key)
    this.unsaved.delete(key)
    this.attempted.delete(key)
    await this.queues.get(key)
    return this.load(key)
  }
}
