import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

export async function PATCH(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError || !user) return NextResponse.json({ error: 'ログインしてください。' }, { status: 401 })
  let body: Record<string, unknown>
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: '入力内容を確認してください。' }, { status: 400 })
  }
  if (!body || typeof body !== 'object' || typeof body.display_name !== 'string' || !body.display_name.trim() || body.display_name.trim().length > 100 ||
    typeof body.vendor_company_name !== 'string' || body.vendor_company_name.trim().length > 200 ||
    typeof body.vendor_contact_info !== 'string' || body.vendor_contact_info.trim().length > 500) {
    return NextResponse.json({ error: '表示名は1〜100文字、会社名は200文字以内、連絡先は500文字以内で入力してください。' }, { status: 400 })
  }
  const { data, error } = await supabase.from('profiles').update({
    display_name: body.display_name.trim(),
    vendor_company_name: body.vendor_company_name.trim() || null,
    vendor_contact_info: body.vendor_contact_info.trim() || null,
  }).eq('id', user.id).select('id').single()
  if (error || !data) return NextResponse.json({ error: '保存できませんでした。時間をおいて再度お試しください。' }, { status: 500 })
  return NextResponse.json({ saved: true })
}
