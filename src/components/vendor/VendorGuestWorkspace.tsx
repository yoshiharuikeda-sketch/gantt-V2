'use client'

import { useCallback, useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { GuestData, GuestTask } from '@/lib/vendor/types'

function descendants(tasks: GuestTask[], id: string): GuestTask[] {
  const ids = new Set([id])
  let changed = true
  while (changed) {
    changed = false
    for (const task of tasks) if (task.parent_task_id && ids.has(task.parent_task_id) && !ids.has(task.id)) { ids.add(task.id); changed = true }
  }
  return tasks.filter(task => ids.has(task.id))
}
function ordered(tasks: GuestTask[]): (GuestTask & { depth: number })[] {
  const known = new Set(tasks.map(task => task.id))
  const output: (GuestTask & { depth: number })[] = [], visited = new Set<string>()
  function walk(parent: string | null, depth: number) {
    for (const task of tasks.filter(task => (task.parent_task_id && known.has(task.parent_task_id) ? task.parent_task_id : null) === parent)) {
      if (visited.has(task.id)) continue
      visited.add(task.id); output.push({ ...task, depth }); walk(task.id, depth + 1)
    }
  }
  walk(null, 0)
  return output
}
export function VendorGuestWorkspace({ token }: { token: string }) {
  const [data, setData] = useState<GuestData | null>(null)
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState<GuestTask | null>(null)
  const [creating, setCreating] = useState<string | null>(null)
  const [newName, setNewName] = useState('')
  const [moving, setMoving] = useState<GuestTask | null>(null)
  const [parentId, setParentId] = useState('')
  const load = useCallback(async () => {
    const res = await fetch('/api/guest', { cache: 'no-store', headers: { 'x-vendor-link': token } })
    const json = await res.json()
    if (!res.ok) { if (res.status === 401 || res.status === 403) setData(null); throw new Error(json.error) }
    setData(json.data)
  }, [token])
  useEffect(() => {
    const initial = window.setTimeout(() => { void load().catch(() => {}) }, 0)
    const refresh = () => { void load().catch(err => setError(err.message)) }
    const timer = window.setInterval(refresh, 30000)
    window.addEventListener('focus', refresh)
    return () => { window.clearTimeout(initial); window.clearInterval(timer); window.removeEventListener('focus', refresh) }
  }, [load])
  async function act(action: string, payload?: unknown) {
    setBusy(true); setError(''); setNotice('')
    try {
      const res = await fetch('/api/guest', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-vendor-link': token }, body: JSON.stringify(action === 'open' ? { action, token, email } : { action, data: payload }) })
      const json = await res.json()
      if (!res.ok) { if (res.status === 403) await load(); throw new Error(json.error) }
      await load(); setNotice(action === 'complete' ? '完了を報告しました。引き続き編集できます。' : action === 'open' ? '' : '保存しました。')
      return true
    } catch (err) { setError(err instanceof Error ? err.message : '処理できませんでした。'); return false }
    finally { setBusy(false) }
  }
  const alerts = <>{error && <p role="alert" className="rounded border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}{notice && <p role="status" className="text-sm text-green-700">{notice}</p>}</>
  if (!data) return <main className="mx-auto my-16 w-full max-w-md space-y-5 p-6"><h1 className="text-xl font-semibold">共有工程表</h1><p className="text-sm text-muted-foreground">招待先のメールアドレスを入力してください。アカウント登録は不要です。</p>{alerts}<form className="space-y-4" onSubmit={e => { e.preventDefault(); void act('open') }}><label className="block text-sm">メールアドレス<Input required type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></label><Button disabled={busy}>工程表を開く</Button></form></main>
  const tasks = ordered(data.tasks)
  const dates = data.tasks.flatMap(t => [t.start_date, t.end_date]).filter((v): v is string => !!v).sort()
  const start = dates[0], finish = dates[dates.length - 1]
  const range = start && finish ? Math.max(1, Date.parse(finish) - Date.parse(start) + 86400000) : 1
  return <main className="mx-auto max-w-[1600px] space-y-5 p-4 sm:p-6">
    <header className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-xl font-semibold">{data.project.name}</h1><p className="mt-1 text-sm text-muted-foreground">{data.name} ／ {data.email}</p></div><div className="flex gap-2"><Button variant="outline" disabled={busy} onClick={() => { void load().then(() => setError('')).catch(err => setError(err.message)) }}>再取得</Button><Button variant="ghost" disabled={busy} onClick={async () => { const res = await fetch('/api/guest', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-vendor-link': token }, body: JSON.stringify({ action: 'logout' }) }); if (res.ok) { setData(null); setEditing(null); setMoving(null); setCreating(null) } }}>利用を終了</Button></div></header>
    {alerts}
    <p className="text-sm text-muted-foreground">担当工程は閲覧のみ、その配下は追加・編集・削除・階層変更ができます。追加閲覧の工程は変更できません。</p>
    <div className="overflow-auto rounded-lg border"><table className="w-full min-w-[1100px] text-left text-sm"><thead className="bg-muted"><tr><th className="p-3">工程・タスク</th><th className="p-3">開始</th><th className="p-3">終了</th><th className="p-3">進捗</th><th className="min-w-52 p-3">{start ? `${start} 〜 ${finish}` : '期間'}</th><th className="p-3">操作</th></tr></thead><tbody>
      {tasks.map(task => {
        const hasChildren = data.tasks.some(t => t.parent_task_id === task.id)
        const left = task.start_date && start ? (Date.parse(task.start_date) - Date.parse(start)) / range * 100 : 0
        const width = task.start_date && task.end_date ? Math.max(0.5, (Date.parse(task.end_date) - Date.parse(task.start_date) + 86400000) / range * 100) : 0
        return <tr key={task.id} className="border-t"><td className="p-3" style={{ paddingLeft: 12 + task.depth * 20 }}><span className="mr-2 text-xs text-muted-foreground">{task.wbs}</span>{task.name}<span className="ml-2 text-xs text-muted-foreground">{task.editable ? '' : task.can_create ? '担当工程' : '閲覧のみ'}</span></td><td className="whitespace-nowrap p-3">{task.start_date || '—'}</td><td className="whitespace-nowrap p-3">{task.end_date || '—'}</td><td className="p-3">{hasChildren ? '—' : `${task.progress}%`}</td><td className="px-3"><div className="relative h-5 rounded bg-muted">{width > 0 && <div className="absolute h-5 rounded bg-indigo-500" style={{ left: `${left}%`, width: `${width}%` }} />}</div></td><td className="whitespace-nowrap p-2">
          {task.can_create && <Button variant="ghost" size="sm" disabled={busy} onClick={() => { setCreating(task.id); setNewName(''); setEditing(null); setMoving(null) }}>子を追加</Button>}
          {task.editable && <><Button variant="ghost" size="sm" disabled={busy} onClick={() => { setEditing({ ...task }); setCreating(null); setMoving(null) }}>編集</Button><Button variant="ghost" size="sm" disabled={busy} onClick={() => { setMoving(task); setParentId(task.parent_task_id || ''); setEditing(null); setCreating(null) }}>階層変更</Button><Button variant="ghost" size="sm" disabled={busy} onClick={() => {
            const subtree = descendants(data.tasks, task.id)
            if (window.confirm(`「${task.name}」と配下の${subtree.length - 1}件を削除しますか？`)) void act('delete', { id: task.id, version: task.version, subtree_versions: Object.fromEntries(subtree.map(t => [t.id, t.version])) })
          }}>削除</Button></>}
        </td></tr>
      })}
      {!tasks.length && <tr><td colSpan={6} className="p-6 text-center">閲覧できるタスクはありません。社内担当者に担当範囲の設定を依頼してください。</td></tr>}
    </tbody></table></div>
    {creating && <form className="flex flex-wrap items-end gap-3 rounded border p-4" onSubmit={async e => { e.preventDefault(); if (await act('create', { parent_task_id: creating, name: newName })) setCreating(null) }}><label className="text-sm">「{data.tasks.find(t => t.id === creating)?.name}」の子タスク<Input required maxLength={200} value={newName} onChange={e => setNewName(e.target.value)} /></label><Button disabled={busy}>追加する</Button><Button type="button" variant="ghost" onClick={() => setCreating(null)}>取消</Button></form>}
    {editing && <form className="space-y-3 rounded border p-4" onSubmit={async e => {
      e.preventDefault()
      if (await act('update', { id: editing.id, version: editing.version, name: editing.name, description: editing.description, start_date: editing.start_date, end_date: editing.end_date, progress: editing.progress, status: editing.status })) setEditing(null)
    }}>
      <h2 className="font-medium">タスクの編集</h2><div className="grid gap-3 sm:grid-cols-3"><label className="text-sm">名前<Input required maxLength={200} value={editing.name} onChange={e => setEditing({ ...editing, name: e.target.value })} /></label>{(['start_date', 'end_date'] as const).map(field => <label className="text-sm" key={field}>{field === 'start_date' ? '開始日' : '終了日'}<Input type="date" disabled={data.tasks.some(t => t.parent_task_id === editing.id)} value={editing[field] || ''} onChange={e => setEditing({ ...editing, [field]: e.target.value || null })} /></label>)}<label className="text-sm">進捗（%）<Input type="number" min={0} max={100} disabled={data.tasks.some(t => t.parent_task_id === editing.id)} value={editing.progress} onChange={e => setEditing({ ...editing, progress: Number(e.target.value) })} /></label><label className="text-sm">状態<select className="block w-full rounded border p-2" value={editing.status} onChange={e => setEditing({ ...editing, status: e.target.value })}><option value="not_started">未着手</option><option value="in_progress">進行中</option><option value="completed">完了</option><option value="blocked">保留</option></select></label></div><label className="block text-sm">説明<textarea className="mt-1 block w-full rounded border p-2" maxLength={10000} value={editing.description || ''} onChange={e => setEditing({ ...editing, description: e.target.value })} /></label><Button disabled={busy}>保存</Button><Button type="button" variant="ghost" onClick={() => setEditing(null)}>取消</Button>
    </form>}
    {moving && <form className="flex flex-wrap items-end gap-3 rounded border p-4" onSubmit={async e => { e.preventDefault(); if (await act('move', { id: moving.id, version: moving.version, parent_task_id: parentId })) setMoving(null) }}><label className="text-sm">「{moving.name}」の移動先<select className="mt-1 block rounded border p-2" value={parentId} onChange={e => setParentId(e.target.value)}>{tasks.filter(t => t.can_create && t.scope_id === moving.scope_id && !descendants(data.tasks, moving.id).some(child => child.id === t.id)).map(t => <option key={t.id} value={t.id}>{t.wbs} {t.name}</option>)}</select></label><Button disabled={busy || !parentId}>移動する</Button><Button type="button" variant="ghost" onClick={() => setMoving(null)}>取消</Button></form>}
    <section className="space-y-3"><h2 className="font-semibold">更新のお願い</h2>{!data.requests.length && <p className="text-sm text-muted-foreground">更新依頼はありません。担当範囲はいつでも編集できます。</p>}{data.requests.map(request => <div key={request.id} className="space-y-2 rounded border p-3"><p className="font-medium">{request.name} <span className="text-sm font-normal">{request.status === 'pending' ? '未完了' : request.status === 'completed' ? '完了' : '取消'} {request.due_date && `／期限 ${request.due_date}`}</span></p><p className="whitespace-pre-wrap text-sm">{request.message}</p>{request.status === 'pending' && <Button size="sm" disabled={busy} onClick={() => { void act('complete', { id: request.id }) }}>更新完了を報告</Button>}</div>)}</section>
    <details className="rounded border p-4"><summary className="cursor-pointer font-medium">このリンクからの編集履歴</summary><div className="mt-3 space-y-2">{data.history.map(item => <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 border-t py-2 text-sm"><span>{new Date(item.created_at).toLocaleString('ja-JP')} ／ {item.email} ／ {{ create: '追加', update: '編集', move: '階層変更', delete: '削除', restore: '復元' }[item.operation] || item.operation} ／ {item.task_name}</span>{item.can_restore && <Button variant="outline" size="sm" disabled={busy} onClick={() => { void act('restore', { id: item.id }) }}>削除したタスクを復元</Button>}</div>)}</div></details>
  </main>
}
