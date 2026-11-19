import { NextResponse } from 'next/server'
import { directoryAccess } from '@/lib/directory/access'
import { DIRECTORY_COLUMNS_KEY, readHiddenDirectoryColumns } from '@/lib/utils/directoryColumns'
import { sameOrigin } from '@/lib/vendor/server'

export async function PATCH(request: Request) {
  if (!sameOrigin(request)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const { db, user, failure } = await directoryAccess()
  if (failure) return failure
  if (!user) return NextResponse.json({ error: 'ログインしてください。' }, { status: 401 })
  try {
    const body = await request.json()
    const hidden = readHiddenDirectoryColumns(body.hiddenColumns)
    if (!Array.isArray(body.hiddenColumns) || hidden.length !== body.hiddenColumns.length) {
      return NextResponse.json({ error: '表示する列を1つ以上選択してください。' }, { status: 400 })
    }
    // Auth updates only the current session's user, without accepting a target ID.
    const { error } = await db.auth.updateUser({ data: { [DIRECTORY_COLUMNS_KEY]: hidden } })
    if (error) return NextResponse.json({ error: '列の表示設定を保存できませんでした。' }, { status: 500 })
    return NextResponse.json({ hiddenColumns: hidden }, { headers: { 'Cache-Control': 'no-store' } })
  } catch { return NextResponse.json({ error: '列の表示設定を確認してください。' }, { status: 400 }) }
}
