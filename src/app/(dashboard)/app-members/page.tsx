import { appAccess } from '@/lib/app-members/access'
import { AppMembers } from '@/components/app-members/AppMembers'
import { LocalizedText } from '@/components/i18n/LocaleController'
import { redirect } from 'next/navigation'
export default async function AppMembersPage() {
  const { failure } = await appAccess(true)
  if (failure) {
    if (failure.status === 401) redirect('/login')
    return <p className="p-6"><LocalizedText ja="アプリ管理者のみ参加者を管理できます。" en="Only app administrators can manage members." /></p>
  }
  return <AppMembers />
}
