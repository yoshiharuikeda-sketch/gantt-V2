import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'

/**
 * Deletes an orphaned vendor company when no project members or active guest
 * links remain. Best-effort when the migration RPC is not yet installed.
 */
export async function cleanupUnusedVendorCompany(
  supabase: SupabaseClient<Database>,
  projectId: string,
  companyId: string | null | undefined,
): Promise<string | null> {
  if (!companyId) return null
  const { data, error } = await supabase.rpc('cleanup_unused_vendor_company', {
    p_project_id: projectId,
    p_company_id: companyId,
  })
  if (error) return null
  return data === true ? companyId : null
}
