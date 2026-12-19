import { taskInsertionOrder, taskSelectionInsertionOrder } from '../src/lib/utils/taskInsertion.ts'
import { buildTaskPanelWbs } from '../src/lib/utils/taskRowWbs.ts'
import { orderHierarchy, planHierarchy } from '../src/lib/utils/taskHierarchy.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { TaskEditSession } from '../src/lib/utils/taskEditSession.ts'
import { EditHistory } from '../src/lib/utils/editHistory.ts'
import type { Task } from '../src/types/database.ts'
import { planScheduleShift } from '../src/lib/utils/scheduleShift.ts'

const task = (id = 'a', patch: Partial<Task> = {}): Task => ({
  id, project_id: 'p', phase_id: null, parent_task_id: null, name: id, description: null,
  assignee_id: null, assigned_company_id: null, vendor_id: null, start_date: '2026-01-01', end_date: '2026-01-05',
  progress: 0, delay_days: null, status: 'not_started', display_order: 0, dependencies: [], version: 1,
  updated_by: null, created_at: '', updated_at: '', ...patch,
})
const tick = () => new Promise(resolve => setTimeout(resolve, 0))
function fixture(rows: Task[] = [task()]) {
  const db = new Map(rows.map(row => [row.id, structuredClone(row)]))
  const calls: { url: string; method?: string; body: Record<string, unknown> }[] = []
  let fail = false
  let hold: Promise<void> | null = null
  let visible = rows
  const send: typeof fetch = async (input, init) => {
    const url = String(input), body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>
    calls.push({ url, method: init?.method, body })
    if (init?.method === 'GET') return Response.json({ data: [...db.values()] })
    if (hold) await hold
    if (fail) return Response.json({ error: 'offline' }, { status: 503 })
    if (init?.method === 'PATCH') {
      const row = db.get(String(body.id))
      if (!row || row.version !== body.version) return Response.json({ error: 'CONFLICT' }, { status: 409 })
      const next = { ...row, ...body, version: row.version + 1 } as Task
      if (next.start_date && next.end_date && next.start_date > next.end_date) return Response.json({ error: 'dates' }, { status: 400 })
      db.set(next.id, next)
      return Response.json({ data: next })
    }
    if (init?.method === 'DELETE') {
      const params = new URL(url, 'http://localhost').searchParams
      const row = db.get(params.get('id') ?? '')
      if (row && params.has('version') && row.version !== Number(params.get('version'))) return Response.json({ error: 'CONFLICT' }, { status: 409 })
      const ids = new Set([params.get('id')])
      for (let i = 0; i < db.size; i++) for (const row of db.values()) if (ids.has(row.parent_task_id)) ids.add(row.id)
      for (const id of ids) if (id) db.delete(id)
      return Response.json({ data: null })
    }
    if (url.endsWith('/hierarchy') || url.endsWith('/reorder')) {
      for (const position of (body.positions ?? body.items) as Partial<Task>[]) {
        const row = db.get(position.id!)
        if (row) db.set(row.id, { ...row, ...position })
      }
      return Response.json({ data: url.endsWith('/hierarchy') ? [...db.values()] : null })
    }
    const created = (Array.isArray(body.tasks) ? body.tasks : [body]) as Task[]
    for (const row of created) {
      if (db.has(row.id)) return Response.json({ error: 'duplicate' }, { status: 400 })
      if (row.parent_task_id && !db.has(row.parent_task_id)) return Response.json({ error: 'parent missing' }, { status: 400 })
      db.set(row.id, { ...row, version: 1 })
    }
    return Response.json({ data: Array.isArray(body.tasks) ? created : created[0] })
  }
  const history = new EditHistory()
  const session = new TaskEditSession('p', rows, history, send, value => { visible = value })
  const request = (method: string, body: unknown, url = '/api/tasks') => session.request(url, { method, body: body === null ? undefined : JSON.stringify(body) })
  const settle = async () => { for (let i = 0; i < 100 && session.snapshot().pending && !session.snapshot().error; i++) await tick() }
  return { db, calls, history, session, request, settle, visible: () => visible,
    fail: (value: boolean) => { fail = value }, hold: (value: Promise<void> | null) => { hold = value } }
}

test('undo and redo update immediately while original write is pending; late responses cannot replace intent', async () => {
  const f = fixture(); let release!: () => void
  f.hold(new Promise<void>(resolve => { release = resolve }))
  await f.request('PATCH', { id: 'a', version: 1, name: 'new' })
  assert.equal(f.history.canUndo, true)
  f.history.undo(); assert.equal(f.visible()[0].name, 'a')
  f.history.redo(); assert.equal(f.visible()[0].name, 'new')
  f.history.undo(); assert.equal(f.visible()[0].name, 'a')
  release(); await f.settle()
  assert.equal(f.db.get('a')?.name, 'a')
  assert.equal(f.visible()[0].name, 'a')
  assert.equal(f.session.snapshot().error, null)
  assert.deepEqual(f.calls.map(call => call.body.version), [1, 2, 3, 4])
})

test('multi-row paste is one command and restores both date fields in one valid PATCH', async () => {
  const f = fixture([task(), task('b')])
  await Promise.all(['a', 'b'].map(id => f.request('PATCH', { id, version: 1, start_date: '2026-02-01', end_date: '2026-02-05', delay_days: -3 })))
  await f.settle(); f.history.undo(); await f.settle()
  assert.equal(f.history.canUndo, false)
  assert.equal(f.history.canRedo, true)
  for (const row of f.db.values()) { assert.equal(row.start_date, '2026-01-01'); assert.equal(row.end_date, '2026-01-05'); assert.equal(row.delay_days, null) }
  assert.ok(f.calls.slice(2).every(call => call.body.start_date && call.body.end_date))
})

test('subtree deletion restores stable IDs, assignments, dependencies and children parent first', async () => {
  const rows = [task('parent', { assignee_id: 'user', assigned_company_id: 'company', vendor_id: 'vendor' }),
    task('child', { parent_task_id: 'parent', dependencies: ['other'], display_order: 1 }), task('grandchild', { parent_task_id: 'child', display_order: 2 })]
  const f = fixture(rows)
  await f.request('DELETE', null, '/api/tasks?id=parent'); await f.settle()
  f.history.undo(); assert.equal(f.visible().length, 3); await f.settle()
  assert.equal(f.session.snapshot().error, null)
  for (const row of rows) assert.deepEqual(f.db.get(row.id), row)
  f.history.redo(); await f.settle(); assert.equal(f.db.size, 0)
})

test('insert plus reorder is one command; undo removes the new row and restores order', async () => {
  const f = fixture([task('a'), task('b', { display_order: 1 })])
  await f.request('POST', task('new', { display_order: 1 }))
  await f.request('POST', { projectId: 'p', items: [{ id: 'a', display_order: 0 }, { id: 'new', display_order: 1 }, { id: 'b', display_order: 2 }] }, '/api/tasks/reorder')
  await f.settle(); f.history.undo(); await f.settle()
  assert.equal(f.history.canUndo, false)
  assert.equal(f.db.has('new'), false); assert.equal(f.db.get('b')?.display_order, 1)
  f.history.redo(); await f.settle(); assert.equal(f.db.has('new'), true); assert.equal(f.db.get('b')?.display_order, 2)
})

test('multi-field details and hierarchy edits share history and preserve unrelated later server fields', async () => {
  const f = fixture([task('a'), task('b', { display_order: 1 })])
  await f.request('PATCH', { id: 'b', version: 1, name: 'detail', description: 'memo', status: 'blocked', assignee_id: 'u' })
  await f.request('POST', { projectId: 'p', positions: [{ id: 'a', parent_task_id: null, display_order: 0 }, { id: 'b', parent_task_id: 'a', display_order: 1 }], versions: [{ id: 'a', version: 1 }, { id: 'b', version: 1 }] }, '/api/tasks/hierarchy')
  await f.settle(); f.history.undo(); await f.settle()
  assert.equal(f.db.get('b')?.parent_task_id, null); assert.equal(f.db.get('b')?.assignee_id, null)
  assert.equal(f.db.get('b')?.description, null); assert.equal(f.db.get('b')?.name, 'b')
})

test('failed save remains visibly unsaved and retry saves the retained intent', async () => {
  const f = fixture(); f.fail(true)
  const acknowledgement = await f.request('PATCH', { id: 'a', version: 1, name: 'retained' })
  assert.equal(acknowledgement.headers.get('X-Local-Edit'), 'queued')
  await f.settle()
  assert.equal(f.session.tasks[0].name, 'retained'); assert.equal(f.session.snapshot().pending, 1)
  assert.equal(f.session.snapshot().error, 'offline'); assert.equal(f.history.canUndo, true)
  f.fail(false); await f.session.retry(); await f.settle()
  assert.equal(f.db.get('a')?.name, 'retained'); assert.equal(f.session.snapshot().pending, 0)
})

test('retry does not overwrite a concurrently changed field', async () => {
  const f = fixture(); f.fail(true)
  await f.request('PATCH', { id: 'a', version: 1, name: 'local' }); await f.settle()
  f.db.set('a', task('a', { name: 'remote', version: 2 })); f.fail(false)
  await f.session.retry(); await f.settle()
  assert.match(f.session.snapshot().error ?? '', /競合/); assert.equal(f.db.get('a')?.name, 'remote')
})

test('retry recognizes a creation committed before a lost response', async () => {
  const f = fixture(); f.fail(true)
  await f.request('POST', task('new')); await f.settle()
  f.db.set('new', task('new')); f.fail(false)
  await f.session.retry(); await f.settle()
  assert.equal(f.session.snapshot().pending, 0); assert.equal(f.db.size, 2)
})

test('real-time messages cannot overwrite unsaved intent or resurrect an undone insertion', async () => {
  const f = fixture(); let release!: () => void
  f.hold(new Promise<void>(resolve => { release = resolve }))
  await f.request('PATCH', { id: 'a', version: 1, name: 'local' })
  f.session.receiveRow(task('a', { name: 'old' }), 'a')
  assert.equal(f.session.tasks[0].name, 'local')
  f.history.undo(); f.session.receiveRow(task('a', { name: 'local', version: 2 }), 'a')
  assert.equal(f.session.tasks[0].name, 'a')
  release(); await f.settle(); assert.equal(f.db.get('a')?.name, 'a')
})

test('history survives view subscriptions and retains more than twenty gestures', () => {
  const history = new EditHistory(); let value = '0'
  for (let i = 1; i <= 30; i++) {
    history.record({ key: 'view', before: String(i - 1), after: String(i), apply: next => { value = next } }); history.seal()
  }
  for (let i = 0; i < 30; i++) history.undo()
  assert.equal(value, '0'); assert.equal(history.canUndo, false); assert.equal(history.canRedo, true)
})

test('a pointer gesture groups updates across frames and removes no-op gestures', async () => {
  const history = new EditHistory(); let value = '0'
  history.beginGesture()
  history.record({ key: 'color', before: '0', after: '1', apply: next => { value = next } })
  await tick()
  history.record({ key: 'color', before: '1', after: '2', apply: next => { value = next } })
  history.endGesture(); history.undo()
  assert.equal(value, '0'); assert.equal(history.canUndo, false)
  history.record({ key: 'noop', before: 'a', after: 'b', apply: () => {} })
  history.record({ key: 'noop', before: 'b', after: 'a', apply: () => {} })
  history.seal(); assert.equal(history.canUndo, false)
})

test('undo of a failed edit can retry directly to the original DB state without resending the failed intermediate edit', async () => {
  const f = fixture(); f.fail(true)
  await f.request('PATCH', { id: 'a', version: 1, name: 'invalid intermediate' }); await f.settle()
  f.history.undo(); assert.equal(f.visible()[0].name, 'a')
  f.fail(false); await f.session.retry(); await f.settle()
  assert.equal(f.session.snapshot().pending, 0); assert.equal(f.session.snapshot().error, null)
  assert.equal(f.calls.filter(call => call.method === 'PATCH').length, 1)
  assert.equal(f.db.get('a')?.name, 'a')
})

test('retry coalesces later edits while preserving an unrelated remote field', async () => {
  const f = fixture(); f.fail(true)
  await f.request('PATCH', { id: 'a', version: 1, name: 'first' }); await f.settle()
  f.history.seal()
  await f.request('PATCH', { id: 'a', version: 1, name: 'final' })
  f.db.set('a', task('a', { description: 'remote memo', version: 2 })); f.fail(false)
  await f.session.retry(); await f.settle()
  assert.equal(f.db.get('a')?.name, 'final'); assert.equal(f.db.get('a')?.description, 'remote memo')
  f.history.undo(); await f.settle()
  assert.equal(f.db.get('a')?.name, 'first'); assert.equal(f.db.get('a')?.description, 'remote memo')
})

test('a failed original POST followed by undo does not leave a phantom DB row on retry', async () => {
  const f = fixture(); f.fail(true)
  await f.request('POST', task('new')); await f.settle(); f.history.undo()
  f.fail(false); await f.session.retry(); await f.settle()
  assert.equal(f.db.has('new'), false); assert.equal(f.session.snapshot().error, null)
})


test('background deletion rejects a task changed concurrently after it was displayed', async () => {
  const f = fixture()
  f.db.set('a', task('a', { name: 'remote', version: 2 }))
  await f.request('DELETE', null, '/api/tasks?id=a'); await f.settle()
  assert.equal(f.session.snapshot().error, 'CONFLICT'); assert.equal(f.db.get('a')?.name, 'remote')
  await f.session.retry(); assert.match(f.session.snapshot().error ?? '', /競合/)
})

test('disposing an old account session stops queued work and ignores late responses and realtime data', async () => {
  const f = fixture(); let release!: () => void
  f.hold(new Promise<void>(resolve => { release = resolve }))
  await f.request('PATCH', { id: 'a', version: 1, name: 'first' })
  await f.request('PATCH', { id: 'a', version: 1, name: 'second' })
  f.session.dispose(); release(); await tick()
  assert.equal(f.calls.length, 1)
  f.session.receive([task('a', { name: 'old account' })])
  assert.equal(f.session.tasks[0].name, 'second')
  await assert.rejects(f.request('PATCH', { id: 'a', version: 1, name: 'late' }), /終了/)
})

test('a refresh started before an edit cannot overwrite it after the write has already completed', async () => {
  let resolveRead!: (value: Response) => void
  const delayedRead = new Promise<Response>(resolve => { resolveRead = resolve })
  const session = new TaskEditSession('p', [task()], new EditHistory(), async (_input, init) => {
    if (init?.method === 'GET') return delayedRead
    return Response.json({ data: task('a', { name: 'new', version: 2 }) })
  }, () => {})
  const reading = session.refresh()
  await session.request('/api/tasks', { method: 'PATCH', body: JSON.stringify({ id: 'a', version: 1, name: 'new' }) })
  await tick()
  assert.equal(session.snapshot().pending, 0)
  resolveRead(Response.json({ data: [task()] })); await reading
  assert.equal(session.tasks[0].name, 'new')
})

test('schedule shift persists both dates, keeps reporting fields and undoes/redoes the whole schedule as one gesture', async () => {
  const original = [task('anchor', { start_date: '2026-01-01', end_date: '2026-01-01' }), task('a', { progress: 30, delay_days: 5 }), task('done', { status: 'completed', progress: 100 })]
  const f = fixture(original)
  const plan = planScheduleShift(original, 'anchor', '2026-02-01', { scope: 'all', includeCompleted: false })
  f.history.beginGesture()
  for (const change of plan.changes) await f.request('PATCH', { ...change, version: 1 })
  f.history.endGesture()
  await f.settle()
  assert.equal(f.db.get('anchor')?.start_date, '2026-02-01')
  assert.equal(f.db.get('a')?.end_date, '2026-02-05')
  assert.equal(f.db.get('a')?.delay_days, 5)
  assert.equal(f.db.get('a')?.progress, 30)
  assert.equal(f.db.get('done')?.start_date, '2026-01-01')
  f.history.undo()
  assert.deepEqual(f.session.tasks.map(t => [t.start_date, t.end_date]), original.map(t => [t.start_date, t.end_date]))
  await f.settle()
  f.history.redo()
  await f.settle()
  assert.equal(f.db.get('anchor')?.start_date, '2026-02-01')
  assert.equal(f.db.get('a')?.start_date, '2026-02-01')
  assert.ok(f.calls.filter(call => call.method === 'PATCH').every(call => 'start_date' in call.body && 'end_date' in call.body))
})

test('side-task conversion strips the marker and undo/redo persists the category independently of the name', async () => {
  const f = fixture()
  await f.request('PATCH', { id: 'a', version: 1, name: '！！確認' })
  assert.equal(f.session.tasks[0].name, '確認')
  assert.equal(f.session.tasks[0].is_side_task, true)
  await f.settle()
  f.history.undo(); await f.settle()
  assert.equal(f.db.get('a')?.name, 'a')
  assert.equal(f.db.get('a')?.is_side_task, false)
  f.history.redo(); await f.settle()
  assert.equal(f.db.get('a')?.name, '確認')
  assert.equal(f.db.get('a')?.is_side_task, true)
  await f.request('PATCH', { id: 'a', version: f.db.get('a')!.version, is_side_task: false })
  await f.settle()
  assert.equal(f.db.get('a')?.is_side_task, false)
  assert.equal(f.db.get('a')?.name, '確認')
  await f.session.refresh()
  assert.equal(f.session.tasks[0].is_side_task, false)
})

test('side-task creation, row copy, hierarchy changes and undo retain the category', async () => {
  const f = fixture()
  const response = await f.request('POST', { id: 'side', project_id: 'p', name: '!!メモ' })
  const { data } = await response.json() as { data: Task }
  assert.equal(data.is_side_task, true)
  assert.equal(data.name, 'メモ')
  await f.settle()
  await f.request('POST', { ...data, id: 'copy' })
  await f.settle()
  assert.equal(f.db.get('copy')?.is_side_task, true)
  await f.request('POST', { projectId: 'p', positions: [
    { id: 'a', parent_task_id: null, display_order: 0 },
    { id: 'side', parent_task_id: 'a', display_order: 1 },
    { id: 'copy', parent_task_id: null, display_order: 2 },
  ] }, '/api/tasks/hierarchy')
  await f.settle()
  assert.equal(f.db.get('side')?.parent_task_id, 'a')
  assert.equal(f.db.get('side')?.is_side_task, true)
  f.history.undo(); await f.settle()
  assert.equal(f.db.get('side')?.parent_task_id, null)
  assert.equal(f.db.get('side')?.is_side_task, true)
  assert.equal(f.session.snapshot().error, null)
})

test('inserting between normal tasks preserves hidden side-task order through persistence, refresh and undo/redo', async () => {
  const initial = [task('a', { display_order: 0 }), task('side1', { display_order: 1, is_side_task: true }),
    task('side2', { display_order: 2, is_side_task: true }), task('b', { display_order: 3 }), task('c', { display_order: 4 })]
  const f = fixture(initial)
  const numbers = [...buildTaskPanelWbs(initial)]
  const { orderedIds, index } = taskInsertionOrder(f.session.tasks, 'c', 'above')
  await f.request('POST', task('inserted', { name: '!!Inserted', display_order: index }))
  orderedIds.splice(index, 0, 'inserted')
  await f.request('POST', { projectId: 'p', items: orderedIds.map((id, display_order) => ({ id, display_order })) }, '/api/tasks/reorder')
  await f.settle()
  await f.session.refresh()
  assert.deepEqual(orderHierarchy(f.session.tasks).map(task => task.id), ['a', 'side1', 'side2', 'b', 'inserted', 'c'])
  assert.deepEqual([...buildTaskPanelWbs(f.session.tasks)], numbers)
  assert.equal(new Set([...f.db.values()].map(task => task.display_order)).size, f.db.size)
  f.history.undo(); await f.settle()
  assert.deepEqual(orderHierarchy([...f.db.values()]).map(task => task.id), initial.map(task => task.id))
  f.history.redo(); await f.settle()
  await f.session.refresh()
  assert.deepEqual(orderHierarchy(f.session.tasks).map(task => task.id), ['a', 'side1', 'side2', 'b', 'inserted', 'c'])
  assert.equal(f.session.tasks.find(task => task.id === 'inserted')?.is_side_task, true)
  assert.deepEqual([...buildTaskPanelWbs(f.session.tasks)], numbers)
})

test('progress and delay synchronize in one saved edit and undo restores both values and report time', async () => {
  const f = fixture([task('a', { progress: 20, delay_days: 3, progress_reported_at: null })])
  await f.request('PATCH', { id: 'a', version: 1, progress: 50 })
  const reported = f.session.tasks[0].progress_reported_at
  assert.ok(reported)
  const calculatedDelay = f.session.tasks[0].delay_days
  assert.notEqual(calculatedDelay, 3)
  await f.settle()
  assert.equal(f.db.get('a')?.delay_days, calculatedDelay)
  f.history.undo()
  await f.settle()
  assert.equal(f.db.get('a')?.progress, 20)
  assert.equal(f.db.get('a')?.delay_days, 3)
  assert.equal(f.db.get('a')?.progress_reported_at, null)
  f.history.redo()
  await f.settle()
  assert.equal(f.db.get('a')?.progress_reported_at, reported)
  await f.session.refresh()
  assert.equal(f.session.tasks[0].progress, 50)
  assert.equal(f.session.tasks[0].delay_days, calculatedDelay)
})

test('phase progress patches save and reload, and all child reports undo and redo as one command', async () => {
  const original = [task('phase'), task('a', { parent_task_id: 'phase' }), task('b', { parent_task_id: 'phase' })]
  const f = fixture(original)
  const at = '2026-12-14T00:00:00.000Z'
  await f.session.patchMany([
    { id: 'a', progress: 100, delay_days: 9, progress_reported_at: at },
    { id: 'b', progress: 40, delay_days: 12, progress_reported_at: at },
  ])
  await f.settle()
  assert.deepEqual(['a', 'b'].map(id => f.db.get(id)?.progress), [100, 40])
  await f.session.refresh()
  assert.deepEqual(f.visible().filter(t => t.id !== 'phase').map(t => t.progress), [100, 40])
  f.history.undo()
  assert.deepEqual(f.visible().filter(t => t.id !== 'phase').map(t => [t.progress, t.delay_days ?? null, t.progress_reported_at ?? null]), [[0, null, null], [0, null, null]])
  assert.equal(f.history.canUndo, false)
  await f.settle()
  f.history.redo()
  await f.settle()
  assert.deepEqual(['a', 'b'].map(id => [f.db.get(id)?.progress, f.db.get(id)?.progress_reported_at]), [[100, at], [40, at]])
  assert.equal(f.db.get('phase')?.progress, 0)
})


test('outdent with blank trailing rows retains order after save and refresh, and undo restores every parent', async () => {
  const rows = [task('root'), task('parent', { parent_task_id: 'root', display_order: 1 }),
    task('target', { parent_task_id: 'parent', display_order: 2 }),
    task('blank', { parent_task_id: 'parent', display_order: 3, name: '', start_date: null, end_date: null })]
  const f = fixture(rows)
  await f.request('POST', { positions: planHierarchy(rows, ['target'], 'outdent') }, '/api/tasks/hierarchy')
  await f.settle()
  await f.session.refresh()
  assert.deepEqual(orderHierarchy(f.visible()).map(t => t.id), rows.map(t => t.id))
  assert.equal(f.db.get('target')?.parent_task_id, 'root')
  assert.equal(f.db.get('blank')?.parent_task_id, 'root')
  f.history.undo()
  await f.settle()
  assert.deepEqual(orderHierarchy(f.visible()).map(t => [t.id, t.parent_task_id]), rows.map(t => [t.id, t.parent_task_id]))
  assert.equal(f.db.get('blank')?.parent_task_id, 'parent')
})


test('inserting the selected row count is one undo and retains order through persistence and refresh', async () => {
  const before=[task('a'),task('b',{display_order:1}),task('c',{display_order:2})]
  const f=fixture(before)
  const plan=taskSelectionInsertionOrder(before,['c','b'],'above')
  f.history.beginGesture()
  await f.request('POST',{tasks:Array.from({length:plan.count},(_,i)=>task('new'+i,{name:'',start_date:null,end_date:null,display_order:plan.index+i}))})
  await tick()
  const ids=[...plan.orderedIds]
  ids.splice(plan.index,0,'new0','new1')
  await f.request('POST',{items:ids.map((id,display_order)=>({id,display_order}))},'/api/tasks/reorder')
  f.history.endGesture()
  await f.settle()
  await f.session.refresh()
  assert.equal(f.db.size,5)
  assert.deepEqual(orderHierarchy(f.visible()).map(t=>t.id),['a','new0','new1','b','c'])
  f.history.undo()
  await f.settle()
  assert.equal(f.db.size,3)
  assert.deepEqual(orderHierarchy(f.visible()).map(t=>t.id),['a','b','c'])
  assert.equal(f.history.canUndo,false)
})

test('session marks authExpired on 401 and discard clears stuck conflict errors with server state', async () => {
  const rows = [task('a', { name: 'initial' })]
  let unauthorized = false
  let visible = rows
  const db = new Map(rows.map(row => [row.id, structuredClone(row)]))
  const history = new EditHistory()
  const session = new TaskEditSession('p', rows, history, async (input, init) => {
    if (unauthorized) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    if (init?.method === 'GET') return Response.json({ data: [...db.values()] })
    const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>
    if (init?.method === 'PATCH') {
      const row = db.get(String(body.id))
      if (!row || row.version !== body.version) return Response.json({ error: 'CONFLICT' }, { status: 409 })
      const next = { ...row, ...body, version: row.version + 1 } as Task
      db.set(next.id, next)
      return Response.json({ data: next })
    }
    return Response.json({ data: null })
  }, value => { visible = value })

  // 401 sets authExpired and clears when retry succeeds
  unauthorized = true
  await session.request('/api/tasks', { method: 'PATCH', body: JSON.stringify({ id: 'a', version: 1, name: 'local' }) })
  for (let i = 0; i < 20 && !session.snapshot().error; i++) await tick()
  assert.equal(session.snapshot().authExpired, true)
  unauthorized = false
  await session.retry()
  assert.equal(session.snapshot().error, null)
  assert.equal(session.snapshot().authExpired, undefined)
  assert.equal(db.get('a')?.name, 'local')

  // Conflict error cannot clear on retry, and discard reloads server state cleanly
  db.set('a', task('a', { name: 'remote-v3', version: 3 }))
  await session.request('/api/tasks', { method: 'PATCH', body: JSON.stringify({ id: 'a', version: 2, name: 'stale-local' }) })
  for (let i = 0; i < 20 && !session.snapshot().error; i++) await tick()
  assert.equal(session.snapshot().error, 'CONFLICT')
  await session.retry()
  assert.match(session.snapshot().error ?? '', /競合/)
  assert.equal(await session.discard(), true)
  assert.equal(session.snapshot().error, null)
  assert.equal(session.snapshot().pending, 0)
  assert.equal(visible[0].name, 'remote-v3')
  assert.equal(history.canUndo, false)
})
