'use client'
import { useEffect } from 'react'
import { useTaskStore } from '@/store/taskStore'
import { useProjectStore } from '@/store/projectStore'
import { createClient } from '@/lib/supabase/client'

export function MembershipMonitor() {
  useEffect(() => {
    let stopped = false
    let pending = false
    const check = async () => {
      if (pending || stopped) return
      pending = true
      try {
        const res = await fetch('/api/app-members/status', { cache: 'no-store' })
        if (res.status === 401 || res.status === 403) {
          stopped = true
          useTaskStore.setState({ tasks: [], phases: [] })
          useProjectStore.setState({ projects: [], currentProject: null, members: [], vendorCompanies: [], permissions: null, currentUserRole: null, currentUserId: null })
          window.location.replace('/membership')
        }
      } finally { pending = false }
    }
    const run = () => { void check().catch(() => {}) }
    const timer = window.setInterval(run, 15000)
    window.addEventListener('focus', run)
    const db = createClient()
    const channel = db.channel('app-membership').on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'app_members' }, run).subscribe()
    run()
    return () => { stopped = true; window.clearInterval(timer); window.removeEventListener('focus', run); void db.removeChannel(channel) }
  }, [])
  return null
}
