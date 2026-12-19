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
import { DEFAULT_ELAPSED_TIME, ELAPSED_TIME_UNITS, elapsedHeaderCaption, isElapsedTimeActive, validElapsedTimeUnit, validIsoDate, type ElapsedTimeSettings, type ElapsedTimeUnit } from '@/lib/utils/elapsedTime'
import { useLocale, useT } from '@/components/i18n/LocaleController'
import { elapsedUnitLabel, pdfColumnLabel } from '@/lib/i18n/messages'
import { pdfHeaderTexts, pdfPresetSettings, PDF_COLUMN_ORDER, MAX_LOGO_LENGTH, dateDay, parsePdfSettings, defaultPdfDateRange, defaultPdfTaskIds, toggleSideTaskSelection, sourceTasks, type PdfExportSettings, type PdfPreset, type PdfTask } from '@/lib/pdf/exportSettings'
import { loadPdfPresets, savePdfPresets } from '@/lib/pdf/presetStorage'
import type { Project, Snapshot } from '@/types'
import { GanttTextSettingsControls, useGanttTextSettings } from '@/components/gantt/GanttTextSettings'
import { PdfPreview } from './PdfPreview'

const inputClass = 'min-w-0 max-w-full w-full rounded-md border border-input bg-background px-3 py-2 text-sm'
const toSnapshotTasks = (snapshot: Snapshot): PdfTask[] => snapshot.task_snapshots.map(t => ({ ...t, id: t.task_id, name: t.task_name, parent_task_id: t.parent_task_id ?? null }))

function PdfSettingsSection({ title, summary, children, defaultOpen = false }: { title: string; summary: string; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen)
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
  const t = useT()
  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger render={<Button variant="outline" size="sm" disabled={!project || !userId} />}><FileDown className="size-4" />{t('PDF出力', 'Export PDF')}</DialogTrigger>
    <DialogContent aria-describedby={undefined} className="flex h-[calc(var(--app-vh)*92)] flex-col sm:max-w-[calc(var(--app-vw)*96)] lg:max-w-[1500px]">
      <DialogTitle>{t('工程表のPDF出力', 'Export Schedule to PDF')}</DialogTitle>
      {open && project && userId && <PdfExportForm key={`${userId}:${project.id}`} project={project} userId={userId} />}
    </DialogContent>
  </Dialog>
}
function PdfExportForm({ project, userId }: { project: Project; userId: string }) {
  const textSettings = useGanttTextSettings()
  const locale = useLocale()
  const t = useT()
  const liveTasks = useVendorFilter().filter(task => task.project_id === project.id)
  const role = useProjectStore(s => s.currentUserRole)
  const snapshots = useSnapshotStore(s => s.snapshots).filter(s => s.project_id === project.id)
  const canUseSnapshots = role === 'owner' || role === 'editor'
  const appearance = useBarAppearanceStore(s => s.preferences[project.id] ?? DEFAULT_BAR_PREFERENCES)
  const collapsedPhaseIds = appearance.collapsedPhaseIds ?? []
  const appearanceStatus = useBarAppearanceStore(s => s.status[project.id])
  const appearanceReady = !!appearanceStatus && !appearanceStatus.loading && !appearanceStatus.saving && !appearanceStatus.error
  useEffect(() => { void useBarAppearanceStore.getState().load(project.id) }, [project.id])
  const [settings, setSettings] = useState<PdfExportSettings>(() => ({ headingLocale: locale, title: null, sourceId: 'current', ...defaultPdfDateRange(liveTasks, false), columns: ['wbs', 'name', 'start_date', 'end_date'], taskIds: defaultPdfTaskIds(liveTasks, false), includeSideTasks: false, paper: 'A4', orientation: 'landscape', showTodayLine: true, referenceLine: 'today', logo: null }))
  const [presets, setPresets] = useState<PdfPreset[]>([])
  const [presetId, setPresetId] = useState('')
  const [previewAutoUpdate, setPreviewAutoUpdate] = useState(0)
  const [presetName, setPresetName] = useState('')
  const [taskSearch, setTaskSearch] = useState('')
  const [error, setError] = useState('')
  const [notice, setNoticeMessage] = useState('')
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  function setNotice(message: string) {
    if (noticeTimer.current !== null) clearTimeout(noticeTimer.current)
    setNoticeMessage(message)
    noticeTimer.current = message ? setTimeout(() => {
      setNoticeMessage('')
      noticeTimer.current = null
    }, 3000) : null
  }
  useEffect(() => () => {
    if (noticeTimer.current !== null) clearTimeout(noticeTimer.current)
  }, [])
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
  const matches = rows.filter(task => task.name.toLocaleLowerCase().includes(taskSearch.toLocaleLowerCase()))
  const selectedIds = new Set(settings.taskIds)
  const knownIds = new Set(tasks.map(task => task.id))
  const selectedCount = settings.taskIds.filter(id => knownIds.has(id)).length
  const sideTasks = tasks.filter(task => task.is_side_task)
  const selectedSideCount = sideTasks.filter(task => selectedIds.has(task.id)).length
  const includeSideTasks = settings.includeSideTasks ?? (sideTasks.length > 0 && selectedSideCount > 0)
  const allSideTasksSelected = sideTasks.length > 0 && selectedSideCount === sideTasks.length
  const partialSideTasksSelected = selectedSideCount > 0 && selectedSideCount < sideTasks.length
  const sideTaskToggleRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (sideTaskToggleRef.current) sideTaskToggleRef.current.indeterminate = partialSideTasksSelected
  }, [partialSideTasksSelected])
  const missingCount = settings.taskIds.length - selectedCount
  const missingIds = settings.taskIds.filter(id => !knownIds.has(id))
  const selectedPreset = presets.find(preset => preset.id === presetId)
  function taskNamesFor(taskIds: string[]) {
    const selected = new Set(taskIds)
    return Object.fromEntries(tasks.filter(task => selected.has(task.id)).map(task => [task.id, task.name]))
  }
  const versionName = settings.sourceId === 'current' ? t('現在の工程表（未保存）', 'Current Schedule (Unsaved)') : snapshot?.name ?? t('バージョンが見つかりません', 'Version not found')
  function update(patch: Partial<PdfExportSettings>) { setSettings(previous => ({ ...previous, ...patch })); setError(''); setNotice('') }
  function toggleIncludeSideTasks(include: boolean) {
    update({ includeSideTasks: include, taskIds: toggleSideTaskSelection(tasks, settings.taskIds, include) })
  }
  function changeSource(sourceId: string) {
    const nextSnapshot = snapshots.find(s => s.id === sourceId)
    const next = sourceId === 'current' ? liveTasks : nextSnapshot ? toSnapshotTasks(nextSnapshot) : []
    const nextIncludeSide = settings.includeSideTasks ?? false
    update({ sourceId, includeSideTasks: nextIncludeSide, taskIds: defaultPdfTaskIds(next, nextIncludeSide), ...defaultPdfDateRange(next, nextIncludeSide) })
  }
  function savePreset() {
    setError(''); setNotice('')
    try {
      if (!presetName.trim() || presetName.trim().length > 60) throw new Error(t('設定名を1〜60文字で入力してください。', 'Enter a preset name between 1 and 60 characters.'))
      const parsed = parsePdfSettings({ ...settings, collapsedPhaseIds: [...collapsedPhaseIds] }, locale)
      const existing = presets.find(p => p.name === presetName.trim())
      if (!validSource || missingCount) throw new Error(t('出力元・タスクの選択を確認してください。', 'Please check the source and selected tasks.'))
      const preset = { id: existing?.id ?? crypto.randomUUID(), name: presetName.trim(), settings: pdfPresetSettings(parsed), taskNames: taskNamesFor(parsed.taskIds) }
      const next = [...presets.filter(p => p.id !== preset.id), preset]
      savePdfPresets(storageKey, next); setPresets(next); setPresetId(preset.id); setNotice(existing ? t('設定を上書き保存しました。', 'Preset overwritten.') : t('設定を保存しました。', 'Preset saved.'))
    } catch (e) { setError(e instanceof Error ? e.message : t('設定を保存できませんでした。', 'Failed to save preset.')) }
  }
  function applyPreset(id: string) {
    setPresetId(id)
    const preset = presets.find(p => p.id === id)
    if (preset) {
      const ids = new Set(tasks.map(task => task.id))
      setMissingReviewError('')
      setMissingReviewOpen(validSource && preset.settings.taskIds.some(taskId => !ids.has(taskId)))
      const presetIncludeSide = preset.settings.includeSideTasks ?? tasks.some(task => task.is_side_task && preset.settings.taskIds.includes(task.id))
      logoRevision.current++; setLogoLoading(false); setSettings({ ...preset.settings, includeSideTasks: presetIncludeSide, sourceId: settings.sourceId, headingLocale: preset.settings.headingLocale ?? locale }); setPreviewAutoUpdate(value => value + 1); setPresetName(preset.name); setError(''); setNotice(t('設定を読み込みました。', 'Preset loaded.'))
    }
  }
  function resolveMissingTasks(overwrite: boolean) {
    setMissingReviewError('')
    try {
      const taskIds = settings.taskIds.filter(id => knownIds.has(id))
      const nextSettings = { ...settings, taskIds }
      if (overwrite) {
        if (!selectedPreset || !validSource) throw new Error(t('保存設定と出力元を選び直してください。', 'Please reselect the saved preset and source.'))
        const parsed = parsePdfSettings(nextSettings, locale)
        const replacement = { ...selectedPreset, settings: pdfPresetSettings(parsed), taskNames: taskNamesFor(taskIds) }
        const next = presets.map(preset => preset.id === replacement.id ? replacement : preset)
        savePdfPresets(storageKey, next)
        setPresets(next)
      }
      update(nextSettings)
      setMissingReviewOpen(false)
      setPreviewAutoUpdate(value => value + 1)
      setNotice(overwrite
        ? t('見つからないタスクを除外して出力設定を上書き保存しました。', 'Removed missing tasks and updated the saved preset.')
        : t('今回の出力対象から除外しました。保存済みの出力設定は変更していません。', 'Excluded missing tasks for this export only. The saved preset was not modified.'))
    } catch (error) { setMissingReviewError(error instanceof Error ? error.message : t('設定を更新できませんでした。', 'Failed to update preset.')) }
  }
  function deletePreset() {
    try { const next = presets.filter(p => p.id !== presetId); savePdfPresets(storageKey, next); setPresets(next); setPresetId(''); setPresetName(''); setNotice(t('保存設定を削除しました。', 'Preset deleted.')) }
    catch (e) { setError(e instanceof Error ? e.message : t('削除できませんでした。', 'Failed to delete preset.')) }
  }
  async function uploadLogo(file: File | undefined) {
    if (!file) return
    const revision = ++logoRevision.current
    setLogoLoading(true); setError('')
    try {
      if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 5 * 1024 * 1024) throw new Error(t('5MB以下のPNG・JPEGを選択してください。', 'Please select a PNG or JPEG image up to 5MB.'))
      const image = await createImageBitmap(file)
      try {
        const canvas = document.createElement('canvas'), scale = Math.min(1, 480 / image.width, 160 / image.height)
        canvas.width = Math.max(1, Math.round(image.width * scale)); canvas.height = Math.max(1, Math.round(image.height * scale))
        const context = canvas.getContext('2d')
        if (!context) throw new Error(t('画像を読み込めませんでした。', 'Failed to load image.'))
        context.drawImage(image, 0, 0, canvas.width, canvas.height)
        const logo = canvas.toDataURL('image/png')
        if (logo.length > MAX_LOGO_LENGTH) throw new Error(t('ロゴの容量が大きいため、より小さい画像を選択してください。', 'Logo file size is too large. Please select a smaller image.'))
        if (revision === logoRevision.current) update({ logo })
      } finally { image.close() }
    } catch (e) { if (revision === logoRevision.current) setError(e instanceof Error ? e.message : t('画像を読み込めませんでした。', 'Failed to load image.')) }
    finally { if (revision === logoRevision.current) setLogoLoading(false) }
  }
  async function downloadPdf() {
    setError(''); setNotice('')
    try {
      const parsed = parsePdfSettings({ ...settings, collapsedPhaseIds: [...collapsedPhaseIds] }, locale)
      if (!validSource || missingCount) throw new Error(t('出力元・タスクの選択を確認してください。', 'Please check the source and selected tasks.'))
      setExporting(true)
      const response = await fetch(`/api/projects/${project.id}/pdf`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ settings: { ...parsed, textSettings, locale }, appearance }) })
      if (!response.ok) { const body = await response.json(); throw new Error(body.error ?? t('PDFを出力できませんでした。', 'Failed to export PDF.')) }
      const blob = await response.blob(), url = URL.createObjectURL(blob), anchor = document.createElement('a')
      anchor.href = url; anchor.download = `${project.name}_${versionName}.pdf`.replace(/[\\/:*?"<>|]/g, '_'); document.body.append(anchor); anchor.click(); anchor.remove()
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
      setNotice(t('PDFをダウンロードしました。', 'PDF downloaded.'))
    } catch (e) { setError(e instanceof Error ? e.message : t('PDFを出力できませんでした。', 'Failed to export PDF.')) }
    finally { setExporting(false) }
  }
  let previewReason = ''
  try { parsePdfSettings({ ...settings, collapsedPhaseIds: [...collapsedPhaseIds] }, locale) }
  catch (error) { previewReason = error instanceof Error ? error.message : t('出力設定を確認してください。', 'Please check the export settings.') }
  if (!validSource || missingCount) previewReason = t('出力元・タスクの選択を確認してください。', 'Please check the source and selected tasks.')
  else if (!selectedCount) previewReason = t('プレビューするタスクを選択してください。', 'Select at least one task to preview.')
  else if (logoLoading) previewReason = t('ロゴを読み込んでいます…', 'Loading logo…')
  if (!appearanceReady) previewReason = appearanceStatus?.error || t('表示設定を読み込み・保存しています…', 'Loading or saving display settings…')
  const effectiveElapsed: ElapsedTimeSettings = settings.elapsedTime ?? appearance.elapsedTime ?? DEFAULT_ELAPSED_TIME
  const updateElapsed = (patch: Partial<ElapsedTimeSettings>) => update({ elapsedTime: { ...effectiveElapsed, ...patch } })
  const header = pdfHeaderTexts(project, settings)
  const previewPayload = JSON.stringify({ settings: { ...settings, textSettings, collapsedPhaseIds: [...collapsedPhaseIds], locale }, appearance })
  return <>
    <Dialog open={missingReviewOpen} onOpenChange={setMissingReviewOpen}>
      <DialogContent className="flex max-h-[calc(var(--app-vh)*80)] flex-col sm:max-w-lg">
        <DialogTitle>{t('見つからないタスクの確認', 'Review Missing Tasks')}</DialogTitle>
        <DialogDescription>{t(
          `「${selectedPreset?.name ?? '出力設定'}」のタスク${missingCount}件が現在の出力元にありません。一覧を確認し、除外した内容で保存設定を上書きするか選択してください。`,
          `${missingCount} task${missingCount === 1 ? '' : 's'} from "${selectedPreset?.name ?? 'Preset'}" could not be found in the current source. Review the list and choose whether to overwrite the saved preset without them.`,
        )}</DialogDescription>
        <ul className="min-h-0 space-y-2 overflow-y-auto rounded-md border border-border p-3 text-sm">
          {missingIds.map(id => <li key={id} className="break-words"><span className="font-medium">{selectedPreset?.taskNames?.[id] === undefined ? t('タスク名未保存', 'Task name not saved') : selectedPreset.taskNames[id] || t('名称未設定', 'Untitled')}</span><span className="block text-xs text-muted-foreground">ID: {id}</span></li>)}
        </ul>
        {!selectedCount && <p className="text-sm text-destructive">{t('除外すると表示タスクが0件になります。「今回だけ除外」を選び、表示タスクを選び直してから保存してください。', 'Excluding these leaves 0 tasks. Choose "Exclude for This Export" and reselect tasks before saving.')}</p>}
        {missingReviewError && <p role="alert" className="text-sm text-destructive">{missingReviewError}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => setMissingReviewOpen(false)}>{t('キャンセル', 'Cancel')}</Button>
          <Button type="button" variant="outline" onClick={() => resolveMissingTasks(false)}>{t('今回だけ除外', 'Exclude for This Export')}</Button>
          <Button type="button" disabled={!selectedPreset || !selectedCount || !validSource} onClick={() => resolveMissingTasks(true)}>{t('除外して上書き保存', 'Exclude & Overwrite Preset')}</Button>
        </div>
      </DialogContent>
    </Dialog>
    <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] gap-4 overflow-y-auto lg:grid-cols-[minmax(0,460px)_minmax(0,1fr)] lg:overflow-hidden">
    <div className="min-h-0 min-w-0 space-y-3 pr-1 lg:overflow-y-auto">
      <PdfSettingsSection title={t('出力設定', 'Export Presets')} defaultOpen
        summary={selectedPreset ? t(`選択中：${selectedPreset.name}`, `Selected: ${selectedPreset.name}`) : t('保存済み設定の選択・保存・削除', 'Select, save, or delete presets')}>
        <label className="grid gap-1 text-xs">{t('保存済みの出力設定', 'Saved Presets')}<select className={inputClass} value={presetId} onChange={e => applyPreset(e.target.value)}><option value="">{t('設定を選択', 'Select a preset')}</option>{presets.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <div className="flex flex-wrap gap-2"><input className={`${inputClass} min-w-0 flex-1`} aria-label={t('出力設定名', 'Preset name')} placeholder={t('出力設定名（例：月次報告・A3）', 'Preset name (e.g., Monthly Report - A3)')} maxLength={60} value={presetName} onChange={e => setPresetName(e.target.value)} />
          <Button variant="outline" disabled={exporting || logoLoading} onClick={savePreset}><Save className="size-4" />{t('設定を保存', 'Save Preset')}</Button></div>
        <p className="text-xs text-muted-foreground">{t('同名の設定は上書きします。', 'Saving with the same name overwrites the preset.')}</p>
        <Button variant="outline" aria-label={t('保存した出力設定を削除', 'Delete saved export preset')} disabled={!presetId || exporting} onClick={deletePreset}><Trash2 className="size-4" />{t('選択中の設定を削除', 'Delete Selected Preset')}</Button>
      </PdfSettingsSection>
      {(!validSource || missingCount > 0) && <div role="alert" className="space-y-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
        <p>{!validSource
          ? t('保存設定の出力元が利用できません。「出力範囲」で出力元を選び直してください。', 'The source for this preset is unavailable. Please choose another source under "Export Range".')
          : t(
            `保存設定で選択したタスク${missingCount}件が現在の出力元に見つかりません。削除・作り直しや閲覧範囲の変更などが考えられます。`,
            `${missingCount} task${missingCount === 1 ? '' : 's'} selected in this preset could not be found in the current source. They may have been deleted, recreated, or restricted.`,
          )}</p>
        {validSource && <>
          <Button type="button" variant="outline" size="sm" onClick={() => { setMissingReviewError(''); setMissingReviewOpen(true) }}>{t('見つからないタスクを確認', 'Review Missing Tasks')}</Button>
        </>}
      </div>}
      {validSource && missingCount === 0 && previewReason && !logoLoading && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{previewReason}</p>}
      <PdfSettingsSection title={t('出力範囲', 'Export Range')} defaultOpen
        summary={`${settings.startDate} ${t('〜', '–')} ${settings.endDate} ・ ${settings.paper} ${settings.orientation === 'portrait' ? t('縦向き', 'Portrait') : t('横向き', 'Landscape')}`}>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-xs sm:col-span-2">{t('出力元', 'Source')}<select className={inputClass} value={settings.sourceId} onChange={e => changeSource(e.target.value)}><option value="current">{t('現在の工程表（未保存）', 'Current Schedule (Unsaved)')}</option>{canUseSnapshots && snapshots.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}{!validSource && <option value={settings.sourceId}>{t('保存バージョンが利用できません', 'Saved version unavailable')}</option>}</select></label>
          <label className="grid gap-1 text-xs">{t('表示開始日', 'Start Date')}<DateSettingInput key={settings.startDate} value={settings.startDate} onCommit={startDate => update({ startDate })} /></label>
          <label className="grid gap-1 text-xs">{t('表示終了日', 'End Date')}<DateSettingInput key={settings.endDate} value={settings.endDate} onCommit={endDate => update({ endDate })} /></label>
          <label className="grid gap-1 text-xs">{t('用紙', 'Paper Size')}<select className={inputClass} value={settings.paper} onChange={e => update({ paper: e.target.value === 'A3' ? 'A3' : 'A4' })}><option value="A4">A4</option><option value="A3">A3</option></select></label>
          <label className="grid gap-1 text-xs">{t('用紙の向き', 'Orientation')}<select className={inputClass} value={settings.orientation ?? 'landscape'} onChange={e => update({ orientation: e.target.value === 'portrait' ? 'portrait' : 'landscape' })}><option value="landscape">{t('横向き', 'Landscape')}</option><option value="portrait">{t('縦向き', 'Portrait')}</option></select></label>
        </div>
      </PdfSettingsSection>
      <fieldset className="space-y-2 rounded-lg border border-border p-3">
        <legend className="px-1 text-sm font-medium">{t('表示言語', 'Display Language')}</legend>
        <select aria-label={t('表示言語', 'Display Language')} className={inputClass} value={settings.headingLocale ?? locale}
          onChange={event => update({ headingLocale: event.target.value === 'en' ? 'en' : 'ja' })}>
          <option value="ja">{t('日本語', 'Japanese')}</option>
          <option value="en">{t('英語', 'English')}</option>
        </select>
      </fieldset>
      <PdfSettingsSection
        title={t('ヘッダー・ロゴ', 'Header & Logo')}
        summary={t(
          `${settings.title?.trim() || 'タイトルなし'} ・ ロゴ${settings.logo ? 'あり' : 'なし'}`,
          `${settings.title?.trim() || 'No title'} · ${settings.logo ? 'Logo set' : 'No logo'}`,
        )}
      >
      <label className="grid gap-1 text-xs">{t('タイトル', 'Title')}<input className={inputClass} maxLength={MAX_PROJECT_TITLE_LENGTH} value={settings.title ?? ''} onChange={event => update({ title: event.target.value })} placeholder={t('例：全体工程表、週間工程表、試運転工程表', 'e.g., Master Schedule, Weekly Schedule, Commissioning Plan')} /><span className="text-muted-foreground">{t('PDFの中央上部に表示します。未入力の場合はタイトルを表示しません。', 'Displayed at the top center of the PDF. Leave blank to hide the title.')}</span></label>
      <section className="space-y-2" aria-label={t('PDFヘッダーの表示文字', 'PDF header text')}>
        <h3 className="text-sm font-medium">{t('PDFヘッダーの表示文字', 'PDF Header Text')}</h3>
        <label className="grid gap-1 text-xs">{t('工事番号', 'Project No.')}<input className={inputClass} maxLength={120} value={header.projectNumber} onChange={event => update({ projectNumberText: event.target.value })} /></label>
        <label className="grid gap-1 text-xs">{t('クライアント', 'Client')}<input className={inputClass} maxLength={120} value={header.clientName} onChange={event => update({ clientText: event.target.value })} /></label>
        <label className="grid gap-1 text-xs">{t('プロジェクト名', 'Project Name')}<input className={inputClass} maxLength={120} value={header.projectName} onChange={event => update({ projectName: event.target.value })} /></label>
      </section>
      <section className="space-y-2" aria-label={t('会社ロゴのアップロード', 'Upload company logo')}>
        <h3 className="text-sm font-medium">{t('会社ロゴ', 'Company Logo')}</h3><div className="flex flex-wrap items-center gap-2"><label className="flex min-w-0 max-w-full flex-wrap items-center gap-2 text-xs"><Upload className="size-4" /><input className="min-w-0 max-w-full text-xs" type="file" accept="image/png,image/jpeg" aria-label={t('会社ロゴをアップロード', 'Upload company logo')} disabled={logoLoading || exporting} onChange={e => { void uploadLogo(e.target.files?.[0]); e.target.value = '' }} /></label>{settings.logo && <Button variant="ghost" size="sm" onClick={() => { logoRevision.current++; setLogoLoading(false); update({ logo: null }) }}><X className="size-4" />{t('ロゴを外す', 'Remove Logo')}</Button>}</div>
      </section>
      <section className="rounded-lg border border-border bg-muted/30 p-3" aria-label={t('PDFヘッダー', 'PDF header preview')}>
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_minmax(0,1fr)] items-baseline gap-x-2 gap-y-1">
          <p className="col-span-2 truncate text-xs">{[header.projectNumber, header.clientName].filter(Boolean).join('　')}</p>
          <h3 className="col-start-2 row-start-2 truncate text-center text-base font-semibold">{settings.title?.trim()}</h3>
          <div className="col-start-3 row-span-2 row-start-1 flex min-w-0 justify-end self-start">{settings.logo && <Image src={settings.logo} alt={t('会社ロゴ', 'Company logo')} width={110} height={30} unoptimized className="h-auto max-h-[30px] w-auto max-w-full object-contain" />}</div>
          <p className={`${settings.title?.trim() ? 'col-start-1' : 'col-span-2'} row-start-2 truncate text-[18px] leading-tight text-muted-foreground`}>{header.projectName}</p>
          <p className="col-start-3 row-start-3 truncate text-right text-xs">{versionName}</p>
        </div>
      </section>
      </PdfSettingsSection>
      <PdfSettingsSection
        title={t('表示・装飾', 'Display & Styling')}
        summary={t(
          `${!settings.showTodayLine ? '基準線なし' : settings.referenceLine === 'progress' ? 'イナヅマ線' : '今日の日付線'}${isElapsedTimeActive(effectiveElapsed) ? ` ・ ${elapsedHeaderCaption(effectiveElapsed, 'ja')}` : ''} ・ 区切り${settings.separatorHeight ?? 26}pt`,
          `${!settings.showTodayLine ? 'No ref. line' : settings.referenceLine === 'progress' ? 'Progress line' : 'Today line'}${isElapsedTimeActive(effectiveElapsed) ? ` · ${elapsedHeaderCaption(effectiveElapsed, 'en')}` : ''} · Divider ${settings.separatorHeight ?? 26}pt`,
        )}
      >
      <div className="space-y-2">
        <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={!!settings.showTimeline}
          onChange={event => update({ showTimeline: event.target.checked })}/>{t('タイムラインを印刷','Print timeline')}</label>
        <label className="grid gap-1 text-xs">{t('基準線', 'Reference Line')}<select className={inputClass} value={!settings.showTodayLine ? 'none' : settings.referenceLine ?? 'today'} onChange={event => update({ showTodayLine: event.target.value !== 'none', referenceLine: event.target.value === 'progress' ? 'progress' : 'today' })}><option value="none">{t('表示しない', 'Hidden')}</option><option value="today">{t('今日の日付線', 'Today Line')}</option><option value="progress">{t('イナヅマ線', 'Progress Line')}</option></select></label>
      </div>
      <section className="space-y-2 rounded-md border border-border/70 bg-muted/20 p-3" aria-label={t('期間見出し', 'Timeline headings')}>
        <h3 className="text-sm font-medium">{t('期間見出し', 'Timeline headings')}</h3>
        <label className="grid gap-1 text-xs">{t('月名の表示間隔', 'Month label interval')}
          <select className={inputClass} value={settings.monthLabelInterval ?? 'auto'} onChange={event => update({ monthLabelInterval: event.target.value === 'auto' ? undefined : Number(event.target.value) })}>
            <option value="auto">{t('自動', 'Automatic')}</option>
            {[1, 2, 3, 6, 12].map(interval => <option key={interval} value={interval}>{interval === 1 ? t('毎月', 'Every month') : t(`${interval}か月ごと`, `Every ${interval} months`)}</option>)}
          </select>
        </label>
      </section>
      <section className="space-y-2" aria-label={t('PDFの経過日数設定', 'PDF elapsed time settings')}>
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" className="accent-indigo-600" checked={effectiveElapsed.enabled}
            onChange={e => updateElapsed({ enabled: e.target.checked, startDate: e.target.checked ? (effectiveElapsed.startDate ?? (validIsoDate(project.start_date) ? project.start_date : settings.startDate)) : effectiveElapsed.startDate })} />
          {t('時間行の下に経過日数を表示', 'Show elapsed time row below date header')}
        </label>
        {effectiveElapsed.enabled && <div className="grid gap-2 sm:grid-cols-2">
          <label className="grid gap-1 text-xs">{t('単位', 'Unit')}<select className={inputClass} value={effectiveElapsed.unit}
            onChange={e => { if (validElapsedTimeUnit(e.target.value)) updateElapsed({ unit: e.target.value }) }}>
            {(Object.keys(ELAPSED_TIME_UNITS) as ElapsedTimeUnit[]).map(key => <option key={key} value={key}>{elapsedUnitLabel(key, locale)}</option>)}
          </select></label>
          <label className="grid gap-1 text-xs">{t('カウント開始日', 'Count Start Date')}<input type="date" className={inputClass} value={effectiveElapsed.startDate ?? ''}
            onChange={e => {
              const value = e.target.value
              if (!value) updateElapsed({ startDate: null })
              else if (validIsoDate(value)) updateElapsed({ startDate: value })
            }} /></label>
        </div>}
      </section>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-indigo-600" checked={settings.alternatingRowColors ?? true} onChange={e => update({ alternatingRowColors: e.target.checked })} />{t('行の背景色を交互に表示', 'Alternating row shading')}</label>
      <section className="space-y-2" aria-label={t('PDFの区切り行設定', 'PDF divider row settings')}>
        <h3 className="text-sm font-medium">{t('区切り行', 'Divider Rows')}</h3>
        <div className="flex flex-wrap items-end gap-2">
          <label className="grid max-w-48 gap-1 text-xs">{t('高さ（pt）', 'Height (pt)')}<input type="number" min={4} max={120} step={1} className={inputClass} value={settings.separatorHeight ?? 26} onChange={e => update({ separatorHeight: e.target.valueAsNumber })} /></label>
          <Button type="button" variant="outline" size="sm" aria-label={t('区切り行の高さを26ptに戻す', 'Reset divider row height to 26pt')} disabled={(settings.separatorHeight ?? 26) === 26} onClick={() => update({ separatorHeight: 26 })}>{t('初期値に戻す', 'Reset Default')}</Button>
        </div>
        <div className="flex flex-wrap gap-4">
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-indigo-600" checked={settings.separatorTopLine ?? false} onChange={e => update({ separatorTopLine: e.target.checked })} />{t('上側に太線', 'Bold top border')}</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-indigo-600" checked={settings.separatorBottomLine ?? true} onChange={e => update({ separatorBottomLine: e.target.checked })} />{t('下側に太線', 'Bold bottom border')}</label>
        </div>
      </section>
      </PdfSettingsSection>
      <PdfSettingsSection title={t('文字・日付', 'Text & Dates')} summary={t(`タスクパネル ${textSettings.panel}px ・ チャート ${textSettings.chart}px`, `Task panel ${textSettings.panel}px · Chart ${textSettings.chart}px`)}><GanttTextSettingsControls /></PdfSettingsSection>
      <PdfSettingsSection title={t('表示列・表示タスク', 'Visible Columns & Tasks')} summary={t(`${settings.columns.length}列 ・ ${selectedCount} / ${tasks.length}件を選択${sideTasks.length ? (selectedSideCount > 0 ? `（サイド${selectedSideCount}件含む）` : '（サイド除外）') : ''}`, `${settings.columns.length} columns · ${selectedCount} / ${tasks.length} selected${sideTasks.length ? (selectedSideCount > 0 ? ` (${selectedSideCount} side)` : ' (side excluded)') : ''}`)}>
      <fieldset className="space-y-2"><legend className="text-sm font-medium">{t('表示列', 'Visible Columns')}</legend><div className="flex flex-wrap gap-4">{PDF_COLUMN_ORDER.map(key => <label key={key} className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-indigo-600" disabled={key === 'name'} checked={settings.columns.includes(key)} onChange={e => update({ columns: PDF_COLUMN_ORDER.filter(column => column === key ? e.target.checked : settings.columns.includes(column)) })} />{pdfColumnLabel(key, locale)}</label>)}</div></fieldset>
      <section className="space-y-2" aria-label={t('表示タスクの選択', 'Select tasks to include')}>
        <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-medium">{t(`表示タスク（${selectedCount} / ${tasks.length}）`, `Tasks to Include (${selectedCount} / ${tasks.length})`)}</h3><div className="flex gap-2"><Button variant="outline" size="xs" onClick={() => update({ taskIds: defaultPdfTaskIds(tasks, includeSideTasks) })}>{t('すべて選択', 'Select All')}</Button><Button variant="outline" size="xs" onClick={() => update({ taskIds: [] })}>{t('すべて解除', 'Clear All')}</Button><Button variant="outline" size="xs" onClick={() => update({ taskIds: tasks.filter(task => (includeSideTasks || !task.is_side_task) && task.start_date && task.end_date && dateDay(task.end_date) >= dateDay(settings.startDate) && dateDay(task.start_date) <= dateDay(settings.endDate)).map(task => task.id) })}>{t('期間内を選択', 'Select in Range')}</Button></div></div>
        <label className="flex cursor-pointer items-center gap-2 rounded-md border border-border bg-muted/30 px-2.5 py-2 text-xs font-medium" title={t('!! または ！！ で始まるサイドタスクを印刷に含めるか一括で切り替えます。', 'Toggle whether side tasks (prefixed with !! / ！！) are included in printing.')}>
          <input ref={sideTaskToggleRef} type="checkbox" className="shrink-0 accent-indigo-600" checked={sideTasks.length > 0 ? allSideTasksSelected : includeSideTasks} onChange={e => toggleIncludeSideTasks(e.target.checked)} />
          <span className="flex-1">{t('サイドタスクを印刷に含める', 'Include side tasks in print')}</span>
          <span className="tabular-nums text-muted-foreground">{t(`${selectedSideCount} / ${sideTasks.length}件`, `${selectedSideCount} / ${sideTasks.length}`)}</span>
        </label>
        <input className={inputClass} placeholder={t('タスク名で絞り込み', 'Filter by task name')} aria-label={t('出力タスクを検索', 'Filter tasks to export')} value={taskSearch} onChange={e => setTaskSearch(e.target.value)} />
        <div className="max-h-52 overflow-y-auto rounded-md border border-border">{matches.map(task => <label key={task.id} className="grid cursor-pointer grid-cols-[auto_auto_minmax(0,1fr)] items-center gap-x-2 gap-y-0.5 border-b border-border px-3 py-2 text-xs last:border-b-0 hover:bg-accent"><input type="checkbox" className="shrink-0 accent-indigo-600" checked={selectedIds.has(task.id)} onChange={e => {
          const nextIds = e.target.checked ? [...settings.taskIds, task.id] : settings.taskIds.filter(id => id !== task.id)
          if (task.is_side_task) {
            const nextSideSet = new Set(nextIds)
            const nextSelectedSides = sideTasks.filter(item => nextSideSet.has(item.id)).length
            update({ taskIds: nextIds, ...(nextSelectedSides === sideTasks.length ? { includeSideTasks: true } : nextSelectedSides === 0 ? { includeSideTasks: false } : {}) })
          } else {
            update({ taskIds: nextIds })
          }
        }} /><span className="text-muted-foreground">{task.wbs}</span><span className="min-w-0 [overflow-wrap:anywhere]" style={{ paddingLeft: Math.min(task.depth, 5) * 8 }}>{task.name || t('名称未設定', 'Untitled')}{task.is_side_task && <span className="ml-1.5 rounded bg-muted px-1 py-0.5 text-[10px] font-normal text-muted-foreground">{t('サイド', 'Side')}</span>}</span><span className="col-start-3 min-w-0 text-[11px] text-muted-foreground [overflow-wrap:anywhere]">{task.start_date || '-'} {locale === 'en' ? '–' : '〜'} {task.end_date || '-'}</span></label>)}{!matches.length && <p className="p-3 text-sm text-muted-foreground">{t('該当するタスクがありません。', 'No matching tasks.')}</p>}</div>
      </section>
      </PdfSettingsSection>
    </div>
    {appearanceReady ? <PdfPreview key={project.id} autoUpdateToken={JSON.stringify([previewAutoUpdate, textSettings.panel, textSettings.chart, textSettings.panelDateStyle])} projectId={project.id} payload={previewPayload} disabledReason={previewReason} />
      : <div role="status" className="p-3 text-sm text-muted-foreground">{previewReason}
        {appearanceStatus?.error && <Button variant="outline" size="sm" onClick={() => { void useBarAppearanceStore.getState().load(project.id) }}>{t('再読み込み', 'Reload')}</Button>}
      </div>}
    </div>
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
      <div className="min-w-0 flex-1">{error && <p role="alert" className="text-sm text-destructive">{error}</p>}<p role="status" className="text-xs text-muted-foreground">{exporting ? t('PDFを生成しています…', 'Generating PDF…') : logoLoading ? t('ロゴを読み込んでいます…', 'Loading logo…') : notice || t(`${selectedCount}タスク・${settings.paper}${settings.orientation === 'portrait' ? '縦' : '横'}`, `${selectedCount} task${selectedCount === 1 ? '' : 's'} · ${settings.paper} ${settings.orientation === 'portrait' ? 'Portrait' : 'Landscape'}`)}</p></div>
      <Button disabled={exporting || !!previewReason} onClick={() => void downloadPdf()}><Download className="size-4" />{exporting ? t('生成中…', 'Generating…') : t('PDFをダウンロード', 'Download PDF')}</Button>
    </div>
  </>
}
