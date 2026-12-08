'use client'

import { useEffect } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useTaskStore } from '@/store/taskStore'
import { useProjectStore } from '@/store/projectStore'
import type { Task, Phase } from '@/types'
import { taskEditSession } from '@/lib/taskMutationClient'

export function useRealtimeProject(projectId: string): void {
  const upsertTask = useTaskStore((s) => s.upsertTask)
  const removeTask = useTaskStore((s) => s.removeTask)
  const upsertPhase = useTaskStore((s) => s.upsertPhase)
  const removePhase = useTaskStore((s) => s.removePhase)
  const setTasks = useTaskStore(s => s.setTasks)
  const role = useProjectStore(s => s.currentUserRole)

  // RLS does not send an UPDATE to a member who just lost visibility. Refresh
  // scoped lists on focus and periodically to include grants and remove revocations.
  useEffect(() => {
    if (role !== 'vendor' && role !== 'limited_viewer') return
    let cancelled = false
    let pending = false
    const refresh = async () => {
      if (pending) return
      pending = true
      try {
        const editing = taskEditSession(projectId)
        if (editing) { await editing.refresh(); return }
        const res = await fetch(`/api/tasks?projectId=${encodeURIComponent(projectId)}`)
        if (res.ok) {
          const json = await res.json() as { data: Task[] }
          if (!cancelled) {
            const session = taskEditSession(projectId)
            if (session) session.receive(json.data)
            else setTasks(json.data)
          }
        }
      } finally { pending = false }
    }
    const run = () => { void refresh().catch(() => {}) }
    const interval = window.setInterval(run, 30000)
    window.addEventListener('focus', run)
    window.addEventListener('vendor-update-change', run)
    run()
    return () => { cancelled = true; window.clearInterval(interval); window.removeEventListener('focus', run); window.removeEventListener('vendor-update-change', run) }
  }, [projectId, role, setTasks])

  useEffect(() => {
    const supabase = createClient()

    const channel = supabase
      .channel(`project:${projectId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'tasks', filter: `project_id=eq.${projectId}` },
        (payload) => {
          // Custom scopes need server-derived edit access even when ancestors are hidden.
          if (role === 'vendor') { window.dispatchEvent(new Event('focus')); return }
          const session = taskEditSession(projectId)
          if (session) session.receiveRow(payload.new as Task, (payload.new as Task).id)
          else upsertTask(payload.new as Task)
        },
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'tasks', filter: `project_id=eq.${projectId}` },
        (payload) => {
          // Custom scopes need server-derived edit access even when ancestors are hidden.
          if (role === 'vendor') { window.dispatchEvent(new Event('focus')); return }
          const session = taskEditSession(projectId)
          if (session) session.receiveRow(payload.new as Task, (payload.new as Task).id)
          else upsertTask(payload.new as Task)
        },
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'tasks', filter: `project_id=eq.${projectId}` },
        (payload) => {
          const id = payload.old['id']
          if (typeof id !== 'string') return
          const session = taskEditSession(projectId)
          if (session) session.receiveRow(null, id)
          else removeTask(id)
        },
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'phases', filter: `project_id=eq.${projectId}` },
        (payload) => { upsertPhase(payload.new as Phase) },
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'phases', filter: `project_id=eq.${projectId}` },
        (payload) => { upsertPhase(payload.new as Phase) },
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'phases', filter: `project_id=eq.${projectId}` },
        (payload) => {
          const id = payload.old['id']
          if (typeof id !== 'string') return
          removePhase(id)
        },
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [projectId, role, upsertTask, removeTask, upsertPhase, removePhase])
}
