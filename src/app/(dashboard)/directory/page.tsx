import { DIRECTORY_COLUMNS_KEY, readHiddenDirectoryColumns } from '@/lib/utils/directoryColumns'
import { redirect } from 'next/navigation'
import { MemberDirectory } from '@/components/directory/MemberDirectory'
import { LocalizedText } from '@/components/i18n/LocaleController'
import { directoryAccess } from '@/lib/directory/access'

export default async function DirectoryPage() {
  const { user, failure } = await directoryAccess()
  if (failure?.status === 401) redirect('/login')
  if (failure?.status === 403) return <p className="p-6 text-sm"><LocalizedText ja="社内メンバーのみ共通台帳を利用できます。社内担当者に登録を依頼してください。" en="Only internal members can access the shared directory. Please ask an internal administrator to register you." /></p>
  if (failure) return <p className="p-6 text-sm"><LocalizedText ja="共通台帳を準備中です。" en="Preparing the shared directory." /></p>
  return <MemberDirectory key={user?.id} initialHiddenColumns={readHiddenDirectoryColumns(user?.user_metadata[DIRECTORY_COLUMNS_KEY])} />
}
