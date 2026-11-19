import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'

export async function appMembershipState(db: SupabaseClient<Database>) {
  const { data, error } = await db.rpc('is_app_member_active', {})
  if (!error) return { active: data === true, legacy: false, error: null }
  if (error.code !== 'PGRST202') return { active: false, legacy: false, error }

  // Only the absence of both migration objects permits the old authorization
  // path. A broken RPC after migration or a network error must still deny access.
  const { error: schemaError } = await db.from('app_members').select('user_id').limit(0)
  if (schemaError?.code === 'PGRST205' || schemaError?.code === '42P01') {
    return { active: true, legacy: true, error: null }
  }
  return { active: false, legacy: false, error: schemaError || error }
}
