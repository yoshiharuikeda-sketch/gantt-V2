import { normalizeProjectTitle } from '../utils/projectTitle.ts'
import { collapsedRows } from '../utils/collapsedTasks.ts'
import { validElapsedTimeUnit, validIsoDate, type ElapsedTimeSettings } from '../utils/elapsedTime.ts'
import { orderHierarchy } from '../utils/taskHierarchy.ts'

export const PDF_COLUMNS = { wbs: 'WBS', name: 'タスク名', start_date: '開始日', end_date: '終了日', progress: '進捗', status: '状態' } as const
export type PdfColumn = keyof typeof PDF_COLUMNS
export const PDF_COLUMN_ORDER = Object.keys(PDF_COLUMNS) as PdfColumn[]
export type PdfTask = { id: string; name: string; parent_task_id: string | null; display_order: number; start_date: string | null; end_date: string | null; progress: number; status: string }
export type PdfExportSettings = { title?: string | null; projectName?: string; clientName?: string; projectNumber?: string; clientText?: string; projectNumberText?: string; sourceId: string; startDate: string; endDate: string; columns: PdfColumn[]; taskIds: string[]; paper: 'A4' | 'A3'; orientation?: 'landscape' | 'portrait'; showTodayLine?: boolean; referenceLine?: 'today' | 'progress'; elapsedTime?: ElapsedTimeSettings; alternatingRowColors?: boolean; collapsedPhaseIds?: string[]; separatorHeight?: number; separatorTopLine?: boolean; separatorBottomLine?: boolean; logo: string | null }
export type PdfPreset = { id: string; name: string; settings: PdfExportSettings; taskNames?: Record<string, string> }
export const MAX_LOGO_LENGTH = 250_000
const DAY = 86_400_000
export function dateDay(value: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN
  const time = Date.parse(value + 'T00:00:00Z')
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value ? Math.floor(time / DAY) : NaN
}
export function parsePdfSettings(value: unknown): PdfExportSettings {
  if (!value || typeof value !== 'object') throw new Error('出力設定が不正です。')
  const v = value as Record<string, unknown>
  if (typeof v.sourceId !== 'string' || !v.sourceId || v.sourceId.length > 100) throw new Error('出力元を選択してください。')
  if (typeof v.startDate !== 'string' || typeof v.endDate !== 'string' || !Number.isFinite(dateDay(v.startDate)) || !Number.isFinite(dateDay(v.endDate)) || dateDay(v.endDate) < dateDay(v.startDate)) throw new Error('表示期間の開始日・終了日を確認してください。')
  if (dateDay(v.endDate) - dateDay(v.startDate) > 3660) throw new Error('表示期間は10年以内にしてください。')
  if (!Array.isArray(v.columns) || !v.columns.length || !v.columns.every(c => typeof c === 'string' && Object.hasOwn(PDF_COLUMNS, c)) || !v.columns.includes('name')) throw new Error('表示列を選択してください。タスク名は必須です。')
  if (!Array.isArray(v.taskIds) || !v.taskIds.length || v.taskIds.length > 5000 || !v.taskIds.every(id => typeof id === 'string' && id.length > 0 && id.length <= 100)) throw new Error('表示タスクを1〜5,000件選択してください。')
  if (v.separatorHeight !== undefined && (typeof v.separatorHeight !== 'number' || !Number.isFinite(v.separatorHeight) || v.separatorHeight < 4 || v.separatorHeight > 120)) throw new Error('区切り行の高さは4〜120ptで指定してください。')
  if (v.separatorTopLine !== undefined && typeof v.separatorTopLine !== 'boolean') throw new Error('区切り行の上側の太線設定が不正です。')
  if (v.separatorBottomLine !== undefined && typeof v.separatorBottomLine !== 'boolean') throw new Error('区切り行の下側の太線設定が不正です。')
  if (v.collapsedPhaseIds !== undefined && (!Array.isArray(v.collapsedPhaseIds) || v.collapsedPhaseIds.length > 5000 || !v.collapsedPhaseIds.every(id => typeof id === 'string' && id.length > 0 && id.length <= 100))) throw new Error('折りたたみ設定が不正です。')
  if (v.paper !== 'A4' && v.paper !== 'A3') throw new Error('用紙サイズが不正です。')
  if (v.alternatingRowColors !== undefined && typeof v.alternatingRowColors !== 'boolean') throw new Error('交互の背景色の設定が不正です。')
  if (v.showTodayLine !== undefined && typeof v.showTodayLine !== 'boolean') throw new Error('今日の日付線の設定が不正です。')
  if (v.orientation !== undefined && v.orientation !== 'landscape' && v.orientation !== 'portrait') throw new Error('用紙の向きが不正です。')
  if (v.logo !== null && (typeof v.logo !== 'string' || v.logo.length > MAX_LOGO_LENGTH || !/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+=*$/.test(v.logo))) throw new Error('会社ロゴは容量を抑えたPNGまたはJPEGにしてください。')
  const header: Pick<PdfExportSettings, 'projectName' | 'clientName' | 'projectNumber' | 'clientText' | 'projectNumberText'> = {}
  for (const key of ['projectName', 'clientName', 'projectNumber', 'clientText', 'projectNumberText'] as const) {
    if (v[key] === undefined) continue
    const text = v[key]
    if (typeof text !== 'string' || text.length > 120 || /[\u0000-\u001f\u007f]/.test(text)) throw new Error('PDFヘッダーの表示文字は改行なしの120文字以内で入力してください。')
    header[key] = text.trim()
  }
  if (v.referenceLine !== undefined && v.referenceLine !== 'today' && v.referenceLine !== 'progress') throw new Error('基準線の設定が不正です。')
  let elapsedTime: { elapsedTime: ElapsedTimeSettings } | Record<string, never> = {}
  if (v.elapsedTime !== undefined) {
    if (!v.elapsedTime || typeof v.elapsedTime !== 'object' || Array.isArray(v.elapsedTime)) throw new Error('経過日数の設定が不正です。')
    const e = v.elapsedTime as Record<string, unknown>
    if (typeof e.enabled !== 'boolean' || !validElapsedTimeUnit(e.unit) || (e.startDate !== null && !validIsoDate(e.startDate))) throw new Error('経過日数の設定が不正です。')
    elapsedTime = { elapsedTime: { enabled: e.enabled, unit: e.unit, startDate: e.startDate } }
  }
  const referenceLine = v.referenceLine === 'progress' ? { referenceLine: 'progress' as const } : {}
  const columns = new Set(v.columns)
  return { ...referenceLine, ...elapsedTime, ...header, title: normalizeProjectTitle(v.title ?? null), alternatingRowColors: v.alternatingRowColors ?? true, separatorHeight: v.separatorHeight ?? 26, separatorTopLine: v.separatorTopLine ?? false, separatorBottomLine: v.separatorBottomLine ?? true, sourceId: v.sourceId, startDate: v.startDate, endDate: v.endDate, columns: PDF_COLUMN_ORDER.filter(column => columns.has(column)), taskIds: [...new Set(v.taskIds)] as string[], collapsedPhaseIds: v.collapsedPhaseIds === undefined ? [] : [...new Set(v.collapsedPhaseIds as string[])], paper: v.paper, orientation: v.orientation ?? 'landscape', showTodayLine: v.showTodayLine ?? false, logo: v.logo as string | null }
}
export function sourceTasks(tasks: PdfTask[]) {
  const ordered = orderHierarchy(tasks)
  const counts = new Map<string | null, number>(), numbers = new Map<string, string>()
  const parents = new Set(tasks.map(t => t.parent_task_id).filter(Boolean))
  return ordered.map(task => {
    const index = (counts.get(task.parent_task_id) ?? 0) + 1
    counts.set(task.parent_task_id, index)
    const prefix = task.parent_task_id ? numbers.get(task.parent_task_id) : undefined
    const wbs = prefix ? `${prefix}.${index}` : String(index)
    numbers.set(task.id, wbs)
    return { ...task, wbs, isGroup: parents.has(task.id) }
  })
}
export function selectedPdfRows(tasks: PdfTask[], settings: PdfExportSettings) {
  const rows = sourceTasks(tasks), ids = new Set(rows.map(t => t.id))
  if (settings.taskIds.some(id => !ids.has(id))) throw new Error('選択したタスクが出力元・現在の閲覧範囲にありません。設定を選び直してください。')
  const selected = new Set(settings.taskIds)
  const collapsed = new Set((settings.collapsedPhaseIds ?? []).filter(id => selected.has(id)))
  return collapsedRows(rows, collapsed).filter(row => selected.has(row.task.id)).map(row => ({
    ...row.task, collapsed: row.collapsed, collapsedLeaves: row.leaves.filter(task => selected.has(task.id)),
  }))
}
export function taskDateRange(tasks: PdfTask[]) {
  const dates = tasks.flatMap(t => [t.start_date, t.end_date]).filter((d): d is string => !!d && Number.isFinite(dateDay(d))).sort()
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Tokyo' })
  return { startDate: dates[0] ?? today, endDate: dates.at(-1) ?? today }
}
export function clippedTaskRange(task: Pick<PdfTask, 'start_date' | 'end_date'>, settings: Pick<PdfExportSettings, 'startDate' | 'endDate'>) {
  if (!task.start_date || !task.end_date) return null
  const a = dateDay(task.start_date), b = dateDay(task.end_date), start = dateDay(settings.startDate), end = dateDay(settings.endDate)
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a || b < start || a > end) return null
  return { offset: Math.max(a, start) - start, days: Math.min(b, end) - Math.max(a, start) + 1, milestone: a === b }
}
export function readPdfPresets(value: unknown): PdfPreset[] {
  if (!Array.isArray(value)) return []
  const result: PdfPreset[] = []
  for (const item of value.slice(0, 10)) {
    if (!item || typeof item !== 'object' || typeof item.id !== 'string' || typeof item.name !== 'string' || !item.name.trim() || item.name.length > 60) continue
    try {
      const settings = parsePdfSettings(item.settings)
      const names = item.taskNames
      const taskNames = names && typeof names === 'object' && !Array.isArray(names)
        ? Object.fromEntries(settings.taskIds.filter(id => Object.hasOwn(names, id) && typeof names[id] === 'string' && names[id].length <= 1000).map(id => [id, names[id]]))
        : undefined
      result.push({ id: item.id, name: item.name, settings, ...(taskNames ? { taskNames } : {}) })
    } catch { /* Ignore damaged browser preferences. */ }
  }
  return result
}

export function pdfTodayLineOffset(settings: Pick<PdfExportSettings, 'startDate' | 'endDate' | 'showTodayLine'>, now = new Date()): number | null {
  if (!settings.showTodayLine) return null
  const today = dateDay(now.toLocaleDateString('sv-SE', { timeZone: 'Asia/Tokyo' }))
  const start = dateDay(settings.startDate), end = dateDay(settings.endDate)
  return today >= start && today <= end ? today - start + 0.5 : null
}

export function pdfHeaderTexts(project: { name: string; client_name: string | null; project_number: string | null }, settings: Pick<PdfExportSettings, 'projectName' | 'clientName' | 'projectNumber' | 'clientText' | 'projectNumberText'>) {
  const clientName = settings.clientName ?? project.client_name ?? ''
  const projectNumber = settings.projectNumber ?? project.project_number ?? ''
  return {
    projectName: settings.projectName ?? project.name,
    clientName: settings.clientText ?? (clientName ? `クライアント：${clientName}` : ''),
    projectNumber: settings.projectNumberText ?? (projectNumber ? `工事番号：${projectNumber}` : ''),
  }
}
