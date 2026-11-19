import { appAccess } from '@/lib/app-members/access'
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

export async function GET(req: NextRequest) {
  const { failure: appFailure } = await appAccess()
  if (appFailure) return appFailure
  const supabase = await createClient()
  const { data: { user }, error: authError } = await supabase.auth.getUser()

  if (authError || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const q = req.nextUrl.searchParams.get('q') ?? ''
  if (!q || q.length < 2) {
    return NextResponse.json([])
  }

  const { data, error } = await supabase
    .from('contacts')
    .select('name, email, department')
    .or(`name.ilike.%${q}%,email.ilike.%${q}%`)
    .limit(10)

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  const results = (data ?? []).map((row) => ({
    name: (row.name as string) ?? '',
    email: (row.email as string) ?? '',
    department: (row.department as string) ?? '',
  }))

  return NextResponse.json(results)
}
