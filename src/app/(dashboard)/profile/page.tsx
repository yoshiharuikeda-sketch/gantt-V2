import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { ProfileForm } from '@/components/profile/ProfileForm'
import { LocalizedText } from '@/components/i18n/LocaleController'

export default async function ProfilePage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile, error } = await supabase.from('profiles').select('*').eq('id', user.id).single()
  if (error || !profile) {
    return <p role="alert" className="p-6 text-destructive"><LocalizedText ja="プロフィールを読み込めませんでした。画面を再読み込みしてください。" en="Failed to load profile. Please reload the page." /></p>
  }
  return <ProfileForm profile={profile} email={user.email ?? profile.email} />
}
