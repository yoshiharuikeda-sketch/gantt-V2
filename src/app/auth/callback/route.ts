import { registrationReturn } from '@/lib/utils/projectShortcut'
import { appMembershipState } from '@/lib/app-members/state'
import { NextResponse, type NextRequest } from 'next/server'
import { classifyInviteResult } from '@/lib/utils/memberInvite'
import { createClient } from '@/lib/supabase/server'

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl
  const code = searchParams.get('code')

  if (!code) {
    return NextResponse.redirect(`${origin}/login?error=missing_code`)
  }

  const supabase = await createClient()
  const { data, error } = await supabase.auth.exchangeCodeForSession(code)

  if (error) {
    return NextResponse.redirect(
      `${origin}/login?error=${encodeURIComponent(error.message)}`
    )
  }

  // メール確認後に profiles を upsert する（signUp 時に insert できなかった場合のフォールバック）
  if (data.user) {
    const displayName =
      (data.user.user_metadata?.display_name as string | undefined) ??
      data.user.email ??
      'Unknown'

    const { error: profileError } = await supabase.from('profiles').upsert(
      {
        id: data.user.id,
        email: data.user.email ?? '',
        display_name: displayName,
        avatar_url: null,
        vendor_company_name: null,
        vendor_contact_info: null,
      },
      { onConflict: 'id', ignoreDuplicates: true }
    )

    if (profileError) {
      console.error('[auth/callback] profiles upsert failed:', profileError)
      return NextResponse.redirect(`${origin}/login?error=profile_setup_failed`)
    }

    // Process any pending invites for this email
    const membership = await appMembershipState(supabase)
    if (data.user.email && membership.active && !membership.error) {
      try {
        const { data: pendingInvites, error: fetchError } = await supabase
          .from('pending_invites')
          .select('*')
          .eq('email', data.user.email.toLowerCase())

        if (fetchError) {
          console.error('[auth/callback] failed to fetch pending invites:', fetchError)
        } else if (pendingInvites && pendingInvites.length > 0) {
          for (const invite of pendingInvites) {
            const { data: result, error: rpcError } = await supabase.rpc('invite_member', {
              p_project_id: invite.project_id,
              p_email: data.user.email,
              p_role: invite.role,
            })
            const outcome = classifyInviteResult(result, rpcError)
            if (outcome === 'success' || outcome === 'duplicate') {
              const { error: deleteError } = await supabase.from('pending_invites').delete().eq('id', invite.id)
              if (deleteError) console.error('[auth/callback] failed to delete pending invite:', deleteError)
            } else {
              console.error(
                `[auth/callback] invite_member RPC failed for project ${invite.project_id}:`,
                rpcError
              )
            }
          }
        }
      } catch (err) {
        console.error('[auth/callback] unexpected error processing pending invites:', err)
      }
    }
  }

  const next = searchParams.get('next')
  return NextResponse.redirect(new URL(registrationReturn(next), origin))
}
