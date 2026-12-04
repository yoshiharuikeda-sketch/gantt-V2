'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import Image from 'next/image'
import { MAX_PROJECT_TITLE_LENGTH } from '@/lib/utils/projectTitle'
import { ChevronDown, Download, FileDown, Save, Trash2, Upload, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { useProjectStore } from '@/store/projectStore'
import { useSnapshotStore } from '@/store/snapshotStore'
import { useVendorFilter } from '@/hooks/useVendorFilter'
import { useBarAppearanceStore } from '@/store/barAppearanceStore'
import { DEFAULT_BAR_PREFERENCES } from '@/lib/utils/barAppearance'
import { DEFAULT_ELAPSED_TIME, ELAPSED_TIME_UNITS, elapsedHeaderCaption, isElapsedTimeActive, validElapsedTimeUnit, validIsoDate, type ElapsedTimeSettings } from '@/lib/utils/elapsedTime'
import { pdfHeaderTexts, PDF_COLUMN_ORDER, PDF_COLUMNS, MAX_LOGO_LENGTH, dateDay, parsePdfSettings, taskDateRange, sourceTasks, type PdfColumn, type PdfExportSettings, type PdfPreset, type PdfTask } from '@/lib/pdf/exportSettings'
import { loadPdfPresets, savePdfPresets } from '@/lib/pdf/presetStorage'
import type { Project, Snapshot } from '@/types'
import { PdfPreview } from './PdfPreview'

const inputClass = 'min-w-0 max-w-full w-full rounded-md border border-input bg-background px-3 py-2 text-sm'
const toSnapshotTasks = (snapshot: Snapshot): PdfTask[] => snapshot.task_snapshots.map(t => ({ ...t, id: t.task_id, name: t.task_name, parent_task_id: t.parent_task_id ?? null }))

function PdfSettingsSection({ title, summary, children }: { title: string; summary: string; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return <details open={open} onToggle={event => setOpen(event.currentTarget.open)} className="group rounded-lg border border-border">
    <summary className="flex cursor-pointer list-none items-center gap-3 rounded-lg px-3 py-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
      <span className="min-w-0 flex-1"><span className="block text-sm font-medium">{title}</span><span className="mt-0.5 block truncate text-xs text-muted-foreground">{summary}</span></span>
      <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
    </summary>
    <div className="space-y-4 border-t border-border p-3">{children}</div>
  </details>
}

function DateSettingInput({ value, onCommit }: { value: string; onCommit: (value: string) => void }) {
  const [draft, setDraft] = useState(value)
  return <input className={inputClass} type="date" value={draft}
    onChange={event => setDraft(event.target.value)}
    onBlur={event => { if (event.currentTarget.value !== value) onCommit(event.currentTarget.value) }}
    onKeyDown={event => {
      if (event.key === 'Enter') {
        event.preventDefault()
        event.currentTarget.blur()
      }
    }} />
}

export function PdfExportDialog() {
  const [open, setOpen] = useState(false)
  const project = useProjectStore(s => s.currentProject)
  const userId = useProjectStore(s => s.currentUserId)
  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger render={<Button variant="outline" size="sm" disabled={!project || !userId} />}><FileDown className="size-4" />PDF出力</DialogTrigger>
    <DialogContent className="flex h-[92dvh] flex-col sm:max-w-[96vw] lg:max-w-[1500px]">
      <DialogTitle>工程表のPDF出力</DialogTitle>
      <DialogDescription>出力範囲を確認し、必要な項目を開いて調整してください。初回・保存設定の選択時はプレビューを自動更新します。</DialogDescription>
      {open && project && userId && <PdfExportForm key={`${userId}:${project.id}`} project={project} userId={userId} />}
    </DialogContent>
  </Dialog>
}
function PdfExportForm({ project, userId }: { project: Project; userId: string }) {
  const liveTasks = useVendorFilter().filter(t => t.project_id === project.id)
  const role = useProjectStore(s => s.currentUserRole)
  const snapshots = useSnapshotStore(s => s.snapshots).filter(s => s.project_id === project.id)
  const canUseSnapshots = role === 'owner' || role === 'editor'
  const appearance = useBarAppearanceStore(s => s.preferences[project.id] ?? DEFAULT_BAR_PREFERENCES)
  const collapsedPhaseIds = appearance.collapsedPhaseIds ?? []
  const appearanceStatus = useBarAppearanceStore(s => s.status[project.id])
  const appearanceReady = !!appearanceStatus && !appearanceStatus.loading && !appearanceStatus.saving && !appearanceStatus.error
  useEffect(() => { void useBarAppearanceStore.getState().load(project.id) }, [project.id])
  const [settings, setSettings] = useState<PdfExportSettings>(() => ({ title: null, sourceId: 'current', ...taskDateRange(liveTasks), columns: ['wbs', 'name', 'start_date', 'end_date'], taskIds: liveTasks.map(t => t.id), paper: 'A4', orientation: 'landscape', showTodayLine: false, logo: null }))
  const [presets, setPresets] = useState<PdfPreset[]>([])
  const [presetId, setPresetId] = useState('')
  const [previewAutoUpdate, setPreviewAutoUpdate] = useState(0)
  const [presetName, setPresetName] = useState('')
  const [taskSearch, setTaskSearch] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [missingReviewOpen, setMissingReviewOpen] = useState(false)
  const [missingReviewError, setMissingReviewError] = useState('')
  const [exporting, setExporting] = useState(false)
  const [logoLoading, setLogoLoading] = useState(false)
  const logoRevision = useRef(0)
  const storageKey = `gantt-pdf:${userId}:${project.id}`
  useEffect(() => {
    const frame = requestAnimationFrame(() => setPresets(loadPdfPresets(storageKey)))
    return () => cancelAnimationFrame(frame)
  }, [storageKey])
  const snapshot = snapshots.find(s => s.id === settings.sourceId)
  const validSource = settings.sourceId === 'current' || canUseSnapshots && !!snapshot
  const tasks = settings.sourceId === 'current' ? liveTasks : snapshot && canUseSnapshots ? toSnapshotTasks(snapshot) : []
  const rows = sourceTasks(tasks)
  const matches = rows.filter(t => t.name.toLocaleLowerCase().includes(taskSearch.toLocaleLowerCase()))
  const selectedIds = new Set(settings.taskIds)
  const knownIds = new Set(tasks.map(t => t.id))
  const selectedCount = settings.taskIds.filter(id => knownIds.has(id)).length
  const missingCount = settings.taskIds.length - selectedCount
  const missingIds = settings.taskIds.filter(id => !knownIds.has(id))
  const selectedPreset = presets.find(preset => preset.id === presetId)
  function taskNamesFor(taskIds: string[]) {
    const selected = new Set(taskIds)
    return Object.fromEntries(tasks.filter(task => selected.has(task.id)).map(task => [task.id, task.name]))
  }
  const versionName = settings.sourceId === 'current' ? '現在の工程表（未保存）' : snapshot?.name ?? 'バージョンが見つかりません'
  function update(patch: Partial<PdfExportSettings>) { setSettings(previous => ({ ...previous, ...patch })); setError(''); setNotice('') }
  function changeSource(sourceId: string) {
    const nextSnapshot = snapshots.find(s => s.id === sourceId)
    const next = sourceId === 'current' ? liveTasks : nextSnapshot ? toSnapshotTasks(nextSnapshot) : []
    update({ sourceId, taskIds: next.map(t => t.id), ...taskDateRange(next) })
  }
  function savePreset() {
    setError(''); setNotice('')
    try {
      if (!presetName.trim() || presetName.trim().length > 60) throw new Error('設定名を1〜60文字で入力してください。')
      const parsed = parsePdfSettings({ ...settings, collapsedPhaseIds: [...collapsedPhaseIds] })
      const existing = presets.find(p => p.name === presetName.trim())
      if (!validSource || missingCount) throw new Error('出力元・タスクの選択を確認してください。')
      const preset = { id: existing?.id ?? crypto.randomUUID(), name: presetName.trim(), settings: parsed, taskNames: taskNamesFor(parsed.taskIds) }
      const next = [...presets.filter(p => p.id !== preset.id), preset]
      savePdfPresets(storageKey, next); setPresets(next); setPresetId(preset.id); setNotice(existing ? '設定を上書き保存しました。' : '設定を保存しました。')
    } catch (e) { setError(e instanceof Error ? e.message : '設定を保存できませんでした。') }
  }
  function applyPreset(id: string) {
    setPresetId(id)
    const preset = presets.find(p => p.id === id)
    if (preset) {
      const source = snapshots.find(snapshot => snapshot.id === preset.settings.sourceId)
      const available = preset.settings.sourceId === 'current' ? liveTasks : source && canUseSnapshots ? toSnapshotTasks(source) : null
      const ids = new Set(available?.map(task => task.id))
      setMissingReviewError('')
      setMissingReviewOpen(available !== null && preset.settings.taskIds.some(taskId => !ids.has(taskId)))
      logoRevision.current++; setLogoLoading(false); setSettings(preset.settings); setPreviewAutoUpdate(value => value + 1); setPresetName(preset.name); setError(''); setNotice('設定を読み込みました。')
    }
  }
  function resolveMissingTasks(overwrite: boolean) {
    setMissingReviewError('')
    try {
      const taskIds = settings.taskIds.filter(id => knownIds.has(id))
      const nextSettings = { ...settings, taskIds }
      if (overwrite) {
        if (!selectedPreset || !validSource) throw new Error('保存設定と出力元を選び直してください。')
        const parsed = parsePdfSettings(nextSettings)
        const replacement = { ...selectedPreset, settings: parsed, taskNames: taskNamesFor(taskIds) }
        const next = presets.map(preset => preset.id === replacement.id ? replacement : preset)
        savePdfPresets(storageKey, next)
        setPresets(next)
      }
      update(nextSettings)
      setMissingReviewOpen(false)
      setPreviewAutoUpdate(value => value + 1)
      setNotice(overwrite ? '見つからないタスクを除外して出力設定を上書き保存しました。' : '今回の出力対象から除外しました。保存済みの出力設定は変更していません。')
    } catch (error) { setMissingReviewError(error instanceof Error ? error.message : '設定を更新できませんでした。') }
  }
  function deletePreset() {
    try { const next = presets.filter(p => p.id !== presetId); savePdfPresets(storageKey, next); setPresets(next); setPresetId(''); setPresetName(''); setNotice('保存設定を削除しました。') }
    catch (e) { setError(e instanceof Error ? e.message : '削除できませんでした。') }
  }
  async function uploadLogo(file: File | undefined) {
    if (!file) return
    const revision = ++logoRevision.current
    setLogoLoading(true); setError('')
    try {
      if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 5 * 1024 * 1024) throw new Error('5MB以下のPNG・JPEGを選択してください。')
      const image = await createImageBitmap(file)
      try {
        const canvas = document.createElement('canvas'), scale = Math.min(1, 480 / image.width, 160 / image.height)
        canvas.width = Math.max(1, Math.round(image.width * scale)); canvas.height = Math.max(1, Math.round(image.height * scale))
        const context = canvas.getContext('2d')
        if (!context) throw new Error('画像を読み込めませんでした。')
        context.drawImage(image, 0, 0, canvas.width, canvas.height)
        const logo = canvas.toDataURL('image/png')
        if (logo.length > MAX_LOGO_LENGTH) throw new Error('ロゴの容量が大きいため、より小さい画像を選択してください。')
        if (revision === logoRevision.current) update({ logo })
      } finally { image.close() }
    } catch (e) { if (revision === logoRevision.current) setError(e instanceof Error ? e.message : '画像を読み込めませんでした。') }
    finally { if (revision === logoRevision.current) setLogoLoading(false) }
  }
  async function downloadPdf() {
    setError(''); setNotice('')
    try {
      const parsed = parsePdfSettings({ ...settings, collapsedPhaseIds: [...collapsedPhaseIds] })
      if (!validSource || missingCount) throw new Error('出力元・タスクの選択を確認してください。')
      setExporting(true)
      const response = await fetch(`/api/projects/${project.id}/pdf`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ settings: parsed, appearance }) })
      if (!response.ok) { const body = await response.json(); throw new Error(body.error ?? 'PDFを出力できませんでした。') }
      const blob = await response.blob(), url = URL.createObjectURL(blob), anchor = document.createElement('a')
      anchor.href = url; anchor.download = `${project.name}_${versionName}.pdf`.replace(/[\\/:*?"<>|]/g, '_'); document.body.append(anchor); anchor.click(); anchor.remove()
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
      setNotice('PDFをダウンロードしました。')
    } catch (e) { setError(e instanceof Error ? e.message : 'PDFを出力できませんでした。') }
    finally { setExporting(false) }
  }
  let previewReason = ''
  try { parsePdfSettings({ ...settings, collapsedPhaseIds: [...collapsedPhaseIds] }) }
  catch (error) { previewReason = error instanceof Error ? error.message : '出力設定を確認してください。' }
  if (!validSource || missingCount) previewReason = '出力元・タスクの選択を確認してください。'
  else if (!selectedCount) previewReason = 'プレビューするタスクを選択してください。'
  else if (logoLoading) previewReason = 'ロゴを読み込んでいます…'
  if (!appearanceReady) previewReason = appearanceStatus?.error || '表示設定を読み込み・保存しています…'
  const effectiveElapsed: ElapsedTimeSettings = settings.elapsedTime ?? appearance.elapsedTime ?? DEFAULT_ELAPSED_TIME
  const updateElapsed = (patch: Partial<ElapsedTimeSettings>) => update({ elapsedTime: { ...effectiveElapsed, ...patch } })
  const header = pdfHeaderTexts(project, settings)
  const previewPayload = JSON.stringify({ settings: { ...settings, collapsedPhaseIds: [...collapsedPhaseIds] }, appearance })
  return <>
    <Dialog open={missingReviewOpen} onOpenChange={setMissingReviewOpen}>
      <DialogContent className="flex max-h-[80dvh] flex-col sm:max-w-lg">
        <DialogTitle>見つからないタスクの確認</DialogTitle>
        <DialogDescription>「{selectedPreset?.name ?? '出力設定'}」のタスク{missingCount}件が現在の出力元にありません。一覧を確認し、除外した内容で保存設定を上書きするか選択してください。</DialogDescription>
        <ul className="min-h-0 space-y-2 overflow-y-auto rounded-md border border-border p-3 text-sm">
          {missingIds.map(id => <li key={id} className="break-words"><span className="font-medium">{selectedPreset?.taskNames?.[id] === undefined ? 'タスク名未保存' : selectedPreset.taskNames[id] || '名称未設定'}</span><span className="block text-xs text-muted-foreground">ID: {id}</span></li>)}
        </ul>
        <p className="text-xs text-muted-foreground">以前の保存設定にタスク名がない場合はIDのみ表示します。用紙・タイトルなど他の設定は維持されます。追加・作り直したタスクは「表示タスク」で選択してください。</p>
        {!selectedCount && <p className="text-sm text-destructive">除外すると表示タスクが0件になります。「今回だけ除外」を選び、表示タスクを選び直してから保存してください。</p>}
        {missingReviewError && <p role="alert" className="text-sm text-destructive">{missingReviewError}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => setMissingReviewOpen(false)}>キャンセル</Button>
          <Button type="button" variant="outline" onClick={() => resolveMissingTasks(false)}>今回だけ除外</Button>
          <Button type="button" disabled={!selectedPreset || !selectedCount || !validSource} onClick={() => resolveMissingTasks(true)}>除外して上書き保存</Button>
        </div>
      </DialogContent>
    </Dialog>
    <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] gap-4 overflow-y-auto lg:grid-cols-[minmax(0,460px)_minmax(0,1fr)] lg:overflow-hidden">
    <div className="min-h-0 min-w-0 space-y-3 pr-1 lg:overflow-y-auto">
      <section className="rounded-lg border border-border bg-muted/20 p-3" aria-label="保存済みの出力設定を選択">
        <label className="grid gap-1 text-xs">保存済みの出力設定<select className={inputClass} value={presetId} onChange={e => applyPreset(e.target.value)}><option value="">設定を選択</option>{presets.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      </section>
      {(!validSource || missingCount > 0) && <div role="alert" className="space-y-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
        <p>{!validSource ? '保存設定の出力元が利用できません。「出力範囲」で出力元を選び直してください。' : `保存設定で選択したタスク${missingCount}件が現在の出力元に見つかりません。削除・作り直しや閲覧範囲の変更などが考えられます。`}</p>
        {validSource && <>
          <Button type="button" variant="outline" size="sm" onClick={() => { setMissingReviewError(''); setMissingReviewOpen(true) }}>見つからないタスクを確認</Button>
        </>}
      </div>}
      {validSource && missingCount === 0 && previewReason && !logoLoading && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{previewReason}</p>}
      <section className="space-y-3 rounded-lg border border-border p-3" aria-label="出力範囲">
        <h3 className="text-sm font-medium">出力範囲</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-xs sm:col-span-2">出力元<select className={inputClass} value={settings.sourceId} onChange={e => changeSource(e.target.value)}><option value="current">現在の工程表（未保存）</option>{canUseSnapshots && snapshots.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}{!validSource && <option value={settings.sourceId}>保存バージョンが利用できません</option>}</select></label>
          <label className="grid gap-1 text-xs">表示開始日<DateSettingInput key={settings.startDate} value={settings.startDate} onCommit={startDate => update({ startDate })} /></label>
          <label className="grid gap-1 text-xs">表示終了日<DateSettingInput key={settings.endDate} value={settings.endDate} onCommit={endDate => update({ endDate })} /></label>
          <label className="grid gap-1 text-xs">用紙<select className={inputClass} value={settings.paper} onChange={e => update({ paper: e.target.value === 'A3' ? 'A3' : 'A4' })}><option value="A4">A4</option><option value="A3">A3</option></select></label>
          <label className="grid gap-1 text-xs">用紙の向き<select className={inputClass} value={settings.orientation ?? 'landscape'} onChange={e => update({ orientation: e.target.value === 'portrait' ? 'portrait' : 'landscape' })}><option value="landscape">横向き</option><option value="portrait">縦向き</option></select></label>
        </div>
      </section>
      <PdfSettingsSection title="ヘッダー・ロゴ" summary={`${settings.title?.trim() || 'タイトルなし'} ・ ロゴ${settings.logo ? 'あり' : 'なし'}`}>
      <label className="grid gap-1 text-xs">タイトル<input className={inputClass} maxLength={MAX_PROJECT_TITLE_LENGTH} value={settings.title ?? ''} onChange={event => update({ title: event.target.value })} placeholder="例：全体工程表、週間工程表、試運転工程表" /><span className="text-muted-foreground">PDFの中央上部に表示します。未入力の場合はタイトルを表示しません。</span></label>
      <section className="space-y-2" aria-label="PDFヘッダーの表示文字">
        <h3 className="text-sm font-medium">PDFヘッダーの表示文字</h3>
        <label className="grid gap-1 text-xs">プロジェクト名<input className={inputClass} maxLength={120} value={header.projectName} onChange={event => update({ projectName: event.target.value })} /></label>
        <label className="grid gap-1 text-xs">クライアント行（ラベルを含む）<input className={inputClass} maxLength={120} value={header.clientName} onChange={event => update({ clientText: event.target.value })} /></label>
        <label className="grid gap-1 text-xs">工事番号行（ラベルを含む）<input className={inputClass} maxLength={120} value={header.projectNumber} onChange={event => update({ projectNumberText: event.target.value })} /></label>
        <p className="text-xs text-muted-foreground">「クライアント：」「工事番号：」も含めて、PDFに表示する全文を変更できます。空欄にすると非表示になります。</p>
      </section>
      <section className="space-y-2" aria-label="会社ロゴのアップロード">
        <h3 className="text-sm font-medium">会社ロゴ</h3><div className="flex flex-wrap items-center gap-2"><label className="flex min-w-0 max-w-full flex-wrap items-center gap-2 text-xs"><Upload className="size-4" /><input className="min-w-0 max-w-full text-xs" type="file" accept="image/png,image/jpeg" aria-label="会社ロゴをアップロード" disabled={logoLoading || exporting} onChange={e => { void uploadLogo(e.target.files?.[0]); e.target.value = '' }} /></label>{settings.logo && <Button variant="ghost" size="sm" onClick={() => { logoRevision.current++; setLogoLoading(false); update({ logo: null }) }}><X className="size-4" />ロゴを外す</Button>}</div>
      </section>
      <section className="rounded-lg border border-border bg-muted/30 p-3" aria-label="PDFヘッダー">
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_minmax(0,1fr)] items-baseline gap-2">
          <p className="truncate text-xs">{header.projectName}</p>
          <h3 className="truncate text-center text-base font-semibold">{settings.title?.trim()}</h3>
          <div className="flex min-w-0 justify-end">{settings.logo && <Image src={settings.logo} alt="会社ロゴ" width={110} height={30} unoptimized className="h-auto max-h-[30px] w-auto max-w-full object-contain" />}</div>
        </div>
        <div className="mt-1 flex items-end justify-between gap-4">
          <div className="min-w-0 text-xs text-muted-foreground">
            {header.clientName && <p className="truncate">{header.clientName}</p>}
            {header.projectNumber && <p className="mt-1 truncate">{header.projectNumber}</p>}
          </div>
          <p className="max-w-[27%] truncate text-right text-xs">{versionName}</p>
        </div>
      </section>
      </PdfSettingsSection>
      <PdfSettingsSection title="表示・装飾" summary={`${settings.columns.length}列 ・ ${!settings.showTodayLine ? '基準線なし' : settings.referenceLine === 'progress' ? '稲妻線' : '今日の日付線'}${isElapsedTimeActive(effectiveElapsed) ? ` ・ ${elapsedHeaderCaption(effectiveElapsed)}` : ''} ・ 区切り${settings.separatorHeight ?? 26}pt`}>
      <fieldset className="space-y-2"><legend className="text-sm font-medium">表示列</legend><div className="flex flex-wrap gap-4">{Object.entries(PDF_COLUMNS).map(([key, label]) => <label key={key} className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-indigo-600" disabled={key === 'name'} checked={settings.columns.includes(key as PdfColumn)} onChange={e => update({ columns: PDF_COLUMN_ORDER.filter(column => column === key ? e.target.checked : settings.columns.includes(column)) })} />{label}</label>)}</div><p className="text-xs text-muted-foreground">タスク名は必須です。列は上記の順に出力します。</p></fieldset>
      <div className="space-y-1">
        <label className="grid gap-1 text-xs">基準線<select className={inputClass} value={!settings.showTodayLine ? 'none' : settings.referenceLine ?? 'today'} onChange={event => update({ showTodayLine: event.target.value !== 'none', referenceLine: event.target.value === 'progress' ? 'progress' : 'today' })}><option value="none">表示しない</option><option value="today">今日の日付線</option><option value="progress">稲妻線</option></select></label>
        <p className="text-xs text-muted-foreground">稲妻線は各行の開始日〜終了日の進捗%位置を結びます。フェーズ行は対象外とし、日付のない行・区切り行は今日の位置を通ります。</p>
      </div>
      <section className="space-y-2" aria-label="PDFの経過日数設定">
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" className="accent-indigo-600" checked={effectiveElapsed.enabled}
            onChange={e => updateElapsed({ enabled: e.target.checked, startDate: e.target.checked ? (effectiveElapsed.startDate ?? (validIsoDate(project.start_date) ? project.start_date : settings.startDate)) : effectiveElapsed.startDate })} />
          時間行の下に経過日数を表示
        </label>
        {effectiveElapsed.enabled && <div className="grid gap-2 sm:grid-cols-2">
          <label className="grid gap-1 text-xs">単位<select className={inputClass} value={effectiveElapsed.unit}
            onChange={e => { if (validElapsedTimeUnit(e.target.value)) updateElapsed({ unit: e.target.value }) }}>
            {Object.entries(ELAPSED_TIME_UNITS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select></label>
          <label className="grid gap-1 text-xs">カウント開始日<input type="date" className={inputClass} value={effectiveElapsed.startDate ?? ''}
            onChange={e => {
              const value = e.target.value
              if (!value) updateElapsed({ startDate: null })
              else if (validIsoDate(value)) updateElapsed({ startDate: value })
            }} /></label>
        </div>}
        <p className="text-xs text-muted-foreground">未変更時はガントチャートの表示設定を引き継ぎます。開始日当日を1、開始日より前をマイナス表示します。</p>
      </section>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-indigo-600" checked={settings.alternatingRowColors ?? true} onChange={e => update({ alternatingRowColors: e.target.checked })} />行の背景色を交互に表示</label>
      <section className="space-y-2" aria-label="PDFの区切り行設定">
        <h3 className="text-sm font-medium">区切り行</h3>
        <div className="flex flex-wrap items-end gap-2">
          <label className="grid max-w-48 gap-1 text-xs">高さ（pt）<input type="number" min={4} max={120} step={1} className={inputClass} value={settings.separatorHeight ?? 26} onChange={e => update({ separatorHeight: e.target.valueAsNumber })} /></label>
          <Button type="button" variant="outline" size="sm" aria-label="区切り行の高さを26ptに戻す" disabled={(settings.separatorHeight ?? 26) === 26} onClick={() => update({ separatorHeight: 26 })}>初期値に戻す</Button>
        </div>
        <div className="flex flex-wrap gap-4">
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-indigo-600" checked={settings.separatorTopLine ?? false} onChange={e => update({ separatorTopLine: e.target.checked })} />上側に太線</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-indigo-600" checked={settings.separatorBottomLine ?? true} onChange={e => update({ separatorBottomLine: e.target.checked })} />下側に太線</label>
        </div>
        <p className="text-xs text-muted-foreground">すべての区切り行に適用します。標準の高さは26ptです。</p>
      </section>
      </PdfSettingsSection>
      <PdfSettingsSection title="表示タスク" summary={`${selectedCount} / ${tasks.length}件を選択`}>
      <section className="space-y-2" aria-label="表示タスクの選択">
        <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-medium">表示タスク（{selectedCount} / {tasks.length}）</h3><div className="flex gap-2"><Button variant="outline" size="xs" onClick={() => update({ taskIds: tasks.map(t => t.id) })}>すべて選択</Button><Button variant="outline" size="xs" onClick={() => update({ taskIds: [] })}>すべて解除</Button><Button variant="outline" size="xs" onClick={() => update({ taskIds: tasks.filter(t => t.start_date && t.end_date && dateDay(t.end_date) >= dateDay(settings.startDate) && dateDay(t.start_date) <= dateDay(settings.endDate)).map(t => t.id) })}>期間内を選択</Button></div></div>
        <input className={inputClass} placeholder="タスク名で絞り込み" aria-label="出力タスクを検索" value={taskSearch} onChange={e => setTaskSearch(e.target.value)} />
        <div className="max-h-52 overflow-y-auto rounded-md border border-border">{matches.map(t => <label key={t.id} className="grid cursor-pointer grid-cols-[auto_auto_minmax(0,1fr)] items-center gap-x-2 gap-y-0.5 border-b border-border px-3 py-2 text-xs last:border-b-0 hover:bg-accent"><input type="checkbox" className="shrink-0 accent-indigo-600" checked={selectedIds.has(t.id)} onChange={e => update({ taskIds: e.target.checked ? [...settings.taskIds, t.id] : settings.taskIds.filter(id => id !== t.id) })} /><span className="text-muted-foreground">{t.wbs}</span><span className="min-w-0 [overflow-wrap:anywhere]" style={{ paddingLeft: Math.min(t.depth, 5) * 8 }}>{t.name || '名称未設定'}</span><span className="col-start-3 min-w-0 text-[11px] text-muted-foreground [overflow-wrap:anywhere]">{t.start_date || '-'} 〜 {t.end_date || '-'}</span></label>)}{!matches.length && <p className="p-3 text-sm text-muted-foreground">該当するタスクがありません。</p>}</div>
        <p className="text-xs text-muted-foreground">期間外のタスクも表に残し、バーは期間内だけ描画します。長い工程表は複数ページに分割します。</p>
      </section>
      </PdfSettingsSection>
      <PdfSettingsSection title="設定の保存・管理" summary={presetId ? `選択中：${presets.find(preset => preset.id === presetId)?.name ?? '保存設定'}` : '現在の設定を名前付きで保存'}>
        <div className="flex flex-wrap gap-2"><input className={`${inputClass} min-w-0 flex-1`} aria-label="出力設定名" placeholder="出力設定名（例：月次報告・A3）" maxLength={60} value={presetName} onChange={e => setPresetName(e.target.value)} />
          <Button variant="outline" disabled={exporting || logoLoading} onClick={savePreset}><Save className="size-4" />設定を保存</Button></div>
        <p className="text-xs text-muted-foreground">設定とロゴは、このブラウザにユーザー・プロジェクト別で最大10件保存します。同じ名前で保存すると上書きします。</p>
        <Button variant="outline" aria-label="保存した出力設定を削除" disabled={!presetId || exporting} onClick={deletePreset}><Trash2 className="size-4" />選択中の設定を削除</Button>
      </PdfSettingsSection>
    </div>
    {appearanceReady ? <PdfPreview key={project.id} autoUpdateToken={previewAutoUpdate} projectId={project.id} payload={previewPayload} disabledReason={previewReason} />
      : <div role="status" className="p-3 text-sm text-muted-foreground">{previewReason}
        {appearanceStatus?.error && <Button variant="outline" size="sm" onClick={() => { void useBarAppearanceStore.getState().load(project.id) }}>再読み込み</Button>}
      </div>}
    </div>
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
      <div className="min-w-0 flex-1">{error && <p role="alert" className="text-sm text-destructive">{error}</p>}<p role="status" className="text-xs text-muted-foreground">{exporting ? 'PDFを生成しています…' : logoLoading ? 'ロゴを読み込んでいます…' : notice || `${selectedCount}タスク・${settings.paper}${settings.orientation === 'portrait' ? '縦' : '横'}`}</p></div>
      <Button disabled={exporting || !!previewReason} onClick={() => void downloadPdf()}><Download className="size-4" />{exporting ? '生成中…' : 'PDFをダウンロード'}</Button>
    </div>
  </>
}
