type TaskVersion = { id: string; version: number }
type MutationResult = { data?: TaskVersion | TaskVersion[] | null; versions?: TaskVersion[] }

export function createTaskMutationQueue(send: typeof fetch) {
  const pending = new Map<string, Promise<Response>>()
  const confirmed = new Map<string, number>()
  let tail: Promise<void> | undefined

  return function request(url: string, init: RequestInit): Promise<Response> {
    const body = typeof init.body === 'string' ? JSON.parse(init.body) as Record<string, unknown> : {}
    const rows = Array.isArray(body.tasks) ? body.tasks as { id?: string }[] : [body]
    const ids = init.method === 'DELETE'
      ? [new URL(url, 'http://localhost').searchParams.get('id')].filter((id): id is string => !!id)
      : rows.map(row => row.id).filter((id): id is string => typeof id === 'string')
    const previous = ids.flatMap(id => { const work = pending.get(id); return work ? [work] : [] })
    const preceding = tail
    const work = (async () => {
      // Hierarchy and child edits also change ancestors, so all writes share one order.
      if (preceding) await preceding
      for (const predecessor of previous) {
        if (!(await predecessor).ok) throw new Error('直前のタスク操作を保存できませんでした。')
      }
      const versionFor = (row: TaskVersion) => Math.max(row.version, confirmed.get(row.id) ?? row.version)
      if (init.method === 'PATCH' && typeof body.id === 'string' && typeof body.version === 'number') {
        body.version = versionFor({ id: body.id, version: body.version })
      }
      if (url === '/api/tasks/hierarchy' && Array.isArray(body.versions)) {
        body.versions = (body.versions as TaskVersion[]).map(row => ({ ...row, version: versionFor(row) }))
      }
      const response = await send(url, { ...init, ...(init.body ? { body: JSON.stringify(body) } : {}) })
      if (response.ok) {
        const result = await response.clone().json() as MutationResult
        const saved = Array.isArray(result.data) ? result.data : result.data ? [result.data] : []
        for (const row of [...saved, ...(result.versions ?? [])]) {
          if (typeof row.id === 'string' && Number.isInteger(row.version)) confirmed.set(row.id, row.version)
        }
      }
      return response
    })()
    for (const id of ids) pending.set(id, work)
    tail = work.then(() => {}, () => {})
    const cleanup = () => { for (const id of ids) if (pending.get(id) === work) pending.delete(id) }
    void work.then(cleanup, cleanup)
    return work
  }
}
