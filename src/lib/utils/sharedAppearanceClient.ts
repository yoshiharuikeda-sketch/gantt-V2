export type AppearanceRecord<T> = { preferences: T; version: number }

// Serialize writes per project, and ignore reads that started before a newer write.
export class SharedAppearanceClient<T> {
  private records = new Map<string, AppearanceRecord<T>>()
  private queues = new Map<string, Promise<boolean>>()
  private revisions = new Map<string, number>()
  private read: (value: unknown) => T
  private publish: (key: string, preferences: T) => void
  private status: (key: string, error: string | null, loading: boolean, saving: boolean) => void
  private request: typeof fetch
  constructor(
    read: (value: unknown) => T,
    publish: (key: string, preferences: T) => void,
    status: (key: string, error: string | null, loading: boolean, saving: boolean) => void,
    request: typeof fetch = (...args) => globalThis.fetch(...args),
  ) { this.read = read; this.publish = publish; this.status = status; this.request = request }

  isEmpty(key: string) { return this.records.get(key)?.version === 0 }

  async load(key: string) {
    if (this.queues.has(key)) return false
    const revision = (this.revisions.get(key) ?? 0) + 1
    this.revisions.set(key, revision)
    this.status(key, null, !this.records.has(key), false)
    try {
      const response = await this.request(`/api/projects/${encodeURIComponent(key)}/appearance`, { cache: 'no-store' })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || '表示設定を読み込めませんでした。')
      if (this.revisions.get(key) !== revision || this.queues.has(key)) return false
      const record = { preferences: this.read(result.data?.preferences), version: result.data?.version ?? 0 }
      this.records.set(key, record)
      this.publish(key, record.preferences)
      this.status(key, null, false, false)
      return true
    } catch (error) {
      if (this.revisions.get(key) === revision) this.status(key, error instanceof Error ? error.message : '表示設定を読み込めませんでした。', false, false)
      return false
    }
  }

  save(key: string, preferences: T): Promise<boolean> {
    if (!this.records.has(key)) return Promise.resolve(false)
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
        const result = await response.json()
        if (!response.ok) throw new Error(result.error || '表示設定を保存できませんでした。')
        const saved = { preferences: this.read(result.data.preferences), version: result.data.version }
        this.records.set(key, saved)
        if (this.revisions.get(key) === revision) {
          this.publish(key, saved.preferences)
          this.status(key, null, false, false)
        }
        return true
      } catch (error) {
        if (this.revisions.get(key) === revision) {
          this.publish(key, this.records.get(key)!.preferences)
          this.status(key, error instanceof Error ? error.message : '表示設定を保存できませんでした。', false, false)
        }
        return false
      } finally {
        if (this.queues.get(key) === queued) this.queues.delete(key)
      }
    })
    this.queues.set(key, queued)
    return queued
  }
}
