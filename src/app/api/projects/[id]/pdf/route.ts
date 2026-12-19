import { appAccess } from '@/lib/app-members/access'
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getTasks } from '@/lib/repositories/taskRepository'
import { parsePdfSettings, selectedPdfRows, type PdfTask } from '@/lib/pdf/exportSettings'
import { renderSchedulePdf } from '@/lib/pdf/renderSchedulePdf'
import { readBarPreferences } from '@/lib/utils/barAppearance'
import type { Snapshot } from '@/types'

export const runtime = 'nodejs'

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { failure: appFailure } = await appAccess()
  if (appFailure) return appFailure
  const supabase = await createClient()
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError || !user) return NextResponse.json({ error: 'ログインしてください。' }, { status: 401 })
  const { id } = await params
  const { data: member, error: memberError } = await supabase.from('project_members').select('role')
    .eq('project_id', id).eq('user_id', user.id).maybeSingle()
  if (memberError) return NextResponse.json({ error: '権限を確認できませんでした。' }, { status: 500 })
  if (!member) return NextResponse.json({ error: 'このプロジェクトは出力できません。' }, { status: 403 })
  let payload: Record<string, unknown>
  try {
    if (Number(request.headers.get('content-length')) > 1_500_000) throw new Error('出力設定の容量が大きすぎます。')
    const text = await request.text()
    if (text.length > 1_500_000) throw new Error('出力設定の容量が大きすぎます。')
    const parsed: unknown = JSON.parse(text)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('出力設定が不正です。')
    payload = parsed as Record<string, unknown>
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : '出力設定が不正です。' }, { status: 400 }) }
  let settings
  try { settings = parsePdfSettings(payload.settings) }
  catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : '出力設定が不正です。' }, { status: 400 }) }
  if (settings.sourceId !== 'current' && !['owner', 'editor'].includes(member.role)) return NextResponse.json({ error: '保存済みバージョンの出力は所有者・編集者のみ利用できます。' }, { status: 403 })
  try {
    const { data: project, error: projectError } = await supabase.from('projects').select('name, client_name, project_number').eq('id', id).maybeSingle()
    if (projectError) throw new Error('プロジェクト情報を取得できませんでした。')
    if (!project) return NextResponse.json({ error: 'プロジェクトが見つかりません。' }, { status: 404 })
    const appearance = { ...readBarPreferences(payload.appearance) }
    let tasks: PdfTask[], versionName = settings.locale === 'en' ? 'Current Schedule (Unsaved)' : '現在の工程表（未保存）'
    if (settings.sourceId === 'current') tasks = await getTasks(supabase, id)
    else {
      const { data, error } = await supabase.from('snapshots').select('*').eq('id', settings.sourceId).eq('project_id', id).maybeSingle()
      if (error) throw new Error('保存済みバージョンを取得できませんでした。')
      if (!data) return NextResponse.json({ error: '保存済みバージョンが見つかりません。' }, { status: 404 })
      const snapshot = data as Snapshot
      appearance.timelines = readBarPreferences({ timelines: snapshot.timelines }).timelines
      versionName = snapshot.name
      tasks = snapshot.task_snapshots.map(t => ({ ...t, id: t.task_id, name: t.task_name, parent_task_id: t.parent_task_id ?? null }))
    }
    try { selectedPdfRows(tasks, settings) }
    catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : 'タスクの選択を確認してください。' }, { status: 400 }) }
    const bytes = await renderSchedulePdf({ project, versionName, tasks, settings, appearance })
    const filename = `${project.name}_${versionName}_${settings.startDate}.pdf`.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
    return new NextResponse(new Uint8Array(bytes), { headers: {
      'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="schedule.pdf"; filename*=UTF-8''${encodeURIComponent(filename)}`,
      'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
    } })
  } catch (error) {
    console.error('PDF export failed:', error)
    return NextResponse.json({ error: 'PDFを生成できませんでした。設定を確認して再度お試しください。' }, { status: 500 })
  }
}
