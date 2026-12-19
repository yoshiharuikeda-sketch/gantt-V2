import { GANTT_FONT_SIZES, validTaskPanelDateStyle, type GanttTextSettings } from '../utils/ganttTextSettings.ts'
import { normalizeProjectTitle } from '../utils/projectTitle.ts'
import { collapsedRows } from '../utils/collapsedTasks.ts'
import { validElapsedTimeUnit, validIsoDate, type ElapsedTimeSettings } from '../utils/elapsedTime.ts'
import { validTodayLineColor, validTodayLineStyle, type PdfTodayLineSettings } from '../utils/todayLineAppearance.ts'
import {
  DEFAULT_CALENDAR_STYLE,
  MAX_CUSTOM_HOLIDAYS,
  validCalendarHexColor,
  validCalendarShadePattern,
  type CalendarStyleSettings,
} from '../utils/calendarStyle.ts'
import { orderHierarchy } from '../utils/taskHierarchy.ts'
import { isLocale, type Locale } from '../i18n/locale.ts'

export const PDF_COLUMNS = { wbs: 'WBS', name: 'タスク名', start_date: '開始日', end_date: '終了日', delay_days: '遅延日数', progress: '進捗', status: '状態' } as const
export type PdfColumn = keyof typeof PDF_COLUMNS
export const PDF_COLUMN_ORDER = Object.keys(PDF_COLUMNS) as PdfColumn[]
export type PdfTask = { is_side_task?: boolean; id: string; name: string; parent_task_id: string | null; display_order: number; start_date: string | null; end_date: string | null; progress: number; delay_days?: number | null; status: string }
export type PdfExportSettings = { showTimeline?: boolean; textSettings?: GanttTextSettings; headingLocale?: Locale; monthLabelInterval?: number; title?: string | null; projectName?: string; clientName?: string; projectNumber?: string; clientText?: string; projectNumberText?: string; sourceId: string; startDate: string; endDate: string; columns: PdfColumn[]; taskIds: string[]; includeSideTasks?: boolean; paper: 'A4' | 'A3'; orientation?: 'landscape' | 'portrait'; showTodayLine?: boolean; referenceLine?: 'today' | 'progress'; todayLine?: PdfTodayLineSettings; calendarStyle?: CalendarStyleSettings; elapsedTime?: ElapsedTimeSettings; alternatingRowColors?: boolean; collapsedPhaseIds?: string[]; separatorHeight?: number; separatorTopLine?: boolean; separatorBottomLine?: boolean; logo: string | null; locale?: Locale }
export type PdfPresetSettings = Omit<PdfExportSettings, 'sourceId'>
export type PdfPreset = { id: string; name: string; settings: PdfPresetSettings; taskNames?: Record<string, string> }

export function pdfPresetSettings(settings: PdfPresetSettings): PdfPresetSettings {
  const saved: PdfPresetSettings & { sourceId?: string } = { ...settings }
  delete saved.sourceId
  return saved
}
export const MAX_LOGO_LENGTH = 250_000
const DAY = 86_400_000
export function dateDay(value: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN
  const time = Date.parse(value + 'T00:00:00Z')
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value ? Math.floor(time / DAY) : NaN
}
export function parsePdfSettings(value: unknown, errorLocale?: Locale): PdfExportSettings {
  const msg = (ja: string, en: string) => (msgLocale === 'en' ? en : ja)
  let msgLocale: Locale = errorLocale ?? 'ja'
  if (!value || typeof value !== 'object') throw new Error(msg('出力設定が不正です。', 'Invalid export settings.'))
  const v = value as Record<string, unknown>
  if (v.headingLocale !== undefined && !isLocale(v.headingLocale)) throw new Error(msg('見出し・時間軸の言語設定が不正です。', 'Invalid heading and timeline language.'))
  if (v.locale !== undefined && !isLocale(v.locale)) throw new Error(msg('表示言語の設定が不正です。', 'Invalid language setting.'))
  if (!errorLocale && isLocale(v.locale)) msgLocale = v.locale
  if (typeof v.sourceId !== 'string' || !v.sourceId || v.sourceId.length > 100) throw new Error(msg('出力元を選択してください。', 'Please select an export source.'))
  if (typeof v.startDate !== 'string' || typeof v.endDate !== 'string' || !Number.isFinite(dateDay(v.startDate)) || !Number.isFinite(dateDay(v.endDate)) || dateDay(v.endDate) < dateDay(v.startDate)) throw new Error(msg('表示期間の開始日・終了日を確認してください。', 'Please check the start and end dates.'))
  if (dateDay(v.endDate) - dateDay(v.startDate) > 3660) throw new Error(msg('表示期間は10年以内にしてください。', 'Display range must be within 10 years.'))
  if (!Array.isArray(v.columns) || !v.columns.length || !v.columns.every(c => typeof c === 'string' && Object.hasOwn(PDF_COLUMNS, c)) || !v.columns.includes('name')) throw new Error(msg('表示列を選択してください。タスク名は必須です。', 'Please select visible columns. Task Name is required.'))
  if (!Array.isArray(v.taskIds) || !v.taskIds.length || v.taskIds.length > 5000 || !v.taskIds.every(id => typeof id === 'string' && id.length > 0 && id.length <= 100)) throw new Error(msg('表示タスクを1〜5,000件選択してください。', 'Please select between 1 and 5,000 tasks.'))
  if (v.separatorHeight !== undefined && (typeof v.separatorHeight !== 'number' || !Number.isFinite(v.separatorHeight) || v.separatorHeight < 4 || v.separatorHeight > 120)) throw new Error(msg('区切り行の高さは4〜120ptで指定してください。', 'Divider row height must be between 4 and 120pt.'))
  if (v.separatorTopLine !== undefined && typeof v.separatorTopLine !== 'boolean') throw new Error(msg('区切り行の上側の太線設定が不正です。', 'Invalid top border setting for divider rows.'))
  if (v.separatorBottomLine !== undefined && typeof v.separatorBottomLine !== 'boolean') throw new Error(msg('区切り行の下側の太線設定が不正です。', 'Invalid bottom border setting for divider rows.'))
  if (v.collapsedPhaseIds !== undefined && (!Array.isArray(v.collapsedPhaseIds) || v.collapsedPhaseIds.length > 5000 || !v.collapsedPhaseIds.every(id => typeof id === 'string' && id.length > 0 && id.length <= 100))) throw new Error(msg('折りたたみ設定が不正です。', 'Invalid collapsed phase setting.'))
  if (v.paper !== 'A4' && v.paper !== 'A3') throw new Error(msg('用紙サイズが不正です。', 'Invalid paper size.'))
  if (v.includeSideTasks !== undefined && typeof v.includeSideTasks !== 'boolean') throw new Error(msg('サイドタスク設定が不正です。', 'Invalid side task setting.'))
  if (v.alternatingRowColors !== undefined && typeof v.alternatingRowColors !== 'boolean') throw new Error(msg('交互の背景色の設定が不正です。', 'Invalid alternating row shading setting.'))
  if (v.showTodayLine !== undefined && typeof v.showTodayLine !== 'boolean') throw new Error(msg('今日の日付線の設定が不正です。', 'Invalid today line setting.'))
  if (v.monthLabelInterval !== undefined && (typeof v.monthLabelInterval !== 'number' || ![1, 2, 3, 6, 12].includes(v.monthLabelInterval))) throw new Error(msg('月名の表示間隔が不正です。', 'Invalid month label interval.'))
  if (v.orientation !== undefined && v.orientation !== 'landscape' && v.orientation !== 'portrait') throw new Error(msg('用紙の向きが不正です。', 'Invalid paper orientation.'))
  if (v.logo !== null && (typeof v.logo !== 'string' || v.logo.length > MAX_LOGO_LENGTH || !/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+=*$/.test(v.logo))) throw new Error(msg('会社ロゴは容量を抑えたPNGまたはJPEGにしてください。', 'Company logo must be a compact PNG or JPEG image.'))
  const header: Pick<PdfExportSettings, 'projectName' | 'clientName' | 'projectNumber' | 'clientText' | 'projectNumberText'> = {}
  for (const key of ['projectName', 'clientName', 'projectNumber', 'clientText', 'projectNumberText'] as const) {
    if (v[key] === undefined) continue
    const text = v[key]
    if (typeof text !== 'string' || text.length > 120 || /[\u0000-\u001f\u007f]/.test(text)) throw new Error(msg('PDFヘッダーの表示文字は改行なしの120文字以内で入力してください。', 'PDF header text must be 120 characters or fewer without line breaks.'))
    header[key] = text.trim()
  }
  if (v.referenceLine !== undefined && v.referenceLine !== 'today' && v.referenceLine !== 'progress') throw new Error(msg('基準線の設定が不正です。', 'Invalid reference line setting.'))
  let elapsedTime: { elapsedTime: ElapsedTimeSettings } | Record<string, never> = {}
  if (v.elapsedTime !== undefined) {
    if (!v.elapsedTime || typeof v.elapsedTime !== 'object' || Array.isArray(v.elapsedTime)) throw new Error(msg('経過日数の設定が不正です。', 'Invalid elapsed time setting.'))
    const e = v.elapsedTime as Record<string, unknown>
    if (typeof e.enabled !== 'boolean' || !validElapsedTimeUnit(e.unit) || (e.startDate !== null && !validIsoDate(e.startDate))) throw new Error(msg('経過日数の設定が不正です。', 'Invalid elapsed time setting.'))
    elapsedTime = { elapsedTime: { enabled: e.enabled, unit: e.unit, startDate: e.startDate } }
  }
  let todayLine: { todayLine: PdfTodayLineSettings } | Record<string, never> = {}
  if (v.todayLine !== undefined) {
    if (!v.todayLine || typeof v.todayLine !== 'object' || Array.isArray(v.todayLine)) throw new Error(msg('今日の日付線の表示設定が不正です。', 'Invalid today line style setting.'))
    const t = v.todayLine as Record<string, unknown>
    if (!validTodayLineColor(t.color) || !validTodayLineStyle(t.style) || typeof t.showDate !== 'boolean') throw new Error(msg('今日の日付線の表示設定が不正です。', 'Invalid today line style setting.'))
    todayLine = { todayLine: { color: t.color, style: t.style, showDate: t.showDate } }
  }
  let calendarStyle: { calendarStyle: CalendarStyleSettings } | Record<string, never> = {}
  if (v.calendarStyle !== undefined) {
    if (!v.calendarStyle || typeof v.calendarStyle !== 'object' || Array.isArray(v.calendarStyle)) throw new Error(msg('カレンダー表示の設定が不正です。', 'Invalid calendar display setting.'))
    const c = v.calendarStyle as Record<string, unknown>
    if (
      (c.weekStartsOn !== undefined && c.weekStartsOn !== 0 && c.weekStartsOn !== 1) ||
      typeof c.showWeekdays !== 'boolean' ||
      typeof c.shadeHolidays !== 'boolean' ||
      typeof c.shadeInWeekView !== 'boolean' ||
      (c.shadeInMonthView !== undefined && typeof c.shadeInMonthView !== 'boolean') ||
      typeof c.emphasizeBoundaries !== 'boolean' ||
      !Array.isArray(c.shadedWeekdays) ||
      !c.shadedWeekdays.every(d => typeof d === 'number' && Number.isInteger(d) && d >= 0 && d <= 6) ||
      !Array.isArray(c.customHolidays) ||
      c.customHolidays.length > MAX_CUSTOM_HOLIDAYS ||
      !c.customHolidays.every(d => validIsoDate(d)) ||
      (c.customWorkdays !== undefined && (
        !Array.isArray(c.customWorkdays) ||
        c.customWorkdays.length > MAX_CUSTOM_HOLIDAYS ||
        !c.customWorkdays.every(d => validIsoDate(d))
      )) ||
      (c.shadePattern !== undefined && !validCalendarShadePattern(c.shadePattern)) ||
      (c.satColor !== undefined && !validCalendarHexColor(c.satColor)) ||
      (c.sunColor !== undefined && !validCalendarHexColor(c.sunColor)) ||
      (c.weekdayColor !== undefined && !validCalendarHexColor(c.weekdayColor))
    ) {
      throw new Error(msg('カレンダー表示の設定が不正です。', 'Invalid calendar display setting.'))
    }
    calendarStyle = {
      calendarStyle: {
        weekStartsOn: c.weekStartsOn ?? 1,
        showWeekdays: c.showWeekdays,
        shadedWeekdays: [...new Set(c.shadedWeekdays as number[])].sort((a, b) => a - b),
        shadeHolidays: c.shadeHolidays,
        customHolidays: [...new Set(c.customHolidays as string[])].sort(),
        customWorkdays: Array.isArray(c.customWorkdays) ? [...new Set(c.customWorkdays as string[])].sort() : DEFAULT_CALENDAR_STYLE.customWorkdays,
        shadeInWeekView: c.shadeInWeekView,
        shadeInMonthView: c.shadeInMonthView ?? DEFAULT_CALENDAR_STYLE.shadeInMonthView,
        emphasizeBoundaries: c.emphasizeBoundaries,
        shadePattern: c.shadePattern ?? DEFAULT_CALENDAR_STYLE.shadePattern,
        satColor: c.satColor ?? DEFAULT_CALENDAR_STYLE.satColor,
        sunColor: c.sunColor ?? DEFAULT_CALENDAR_STYLE.sunColor,
        weekdayColor: c.weekdayColor ?? DEFAULT_CALENDAR_STYLE.weekdayColor,
      },
    }
  }
  let textSettings: { textSettings: GanttTextSettings } | Record<string, never> = {}
  if (v.textSettings !== undefined) {
    const value = v.textSettings
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(msg('文字サイズの設定が不正です。', 'Invalid text size settings.'))
    const panel: unknown = Reflect.get(value, 'panel'), chart: unknown = Reflect.get(value, 'chart')
    if (!GANTT_FONT_SIZES.some(size => size === panel) || !GANTT_FONT_SIZES.some(size => size === chart)) throw new Error(msg('文字サイズは10〜14で指定してください。', 'Text sizes must be between 10 and 14.'))
    const panelDateStyle: unknown = Reflect.get(value, 'panelDateStyle')
    if (panelDateStyle !== undefined && !validTaskPanelDateStyle(panelDateStyle)) throw new Error(msg('日付表示形式が不正です。', 'Invalid date format.'))
    textSettings = { textSettings: { panel: panel as number, chart: chart as number, ...(panelDateStyle === undefined ? {} : { panelDateStyle }) } }
  }
  const referenceLine = v.referenceLine === 'progress' ? { referenceLine: 'progress' as const } : {}
  const headingLocale = isLocale(v.headingLocale) ? { headingLocale: v.headingLocale } : {}
  const locale = v.locale ? { locale: v.locale } : {}
  const includeSideTasks = v.includeSideTasks === undefined ? {} : { includeSideTasks: v.includeSideTasks as boolean }
  const columns = new Set(v.columns)
  return { ...(v.showTimeline === true ? { showTimeline: true } : {}), ...textSettings, ...headingLocale, ...(v.monthLabelInterval === undefined ? {} : { monthLabelInterval: v.monthLabelInterval as number }), ...referenceLine, ...todayLine, ...calendarStyle, ...elapsedTime, ...header, ...locale, ...includeSideTasks, title: normalizeProjectTitle(v.title ?? null), alternatingRowColors: v.alternatingRowColors ?? true, separatorHeight: v.separatorHeight ?? 26, separatorTopLine: v.separatorTopLine ?? false, separatorBottomLine: v.separatorBottomLine ?? true, sourceId: v.sourceId, startDate: v.startDate, endDate: v.endDate, columns: PDF_COLUMN_ORDER.filter(column => columns.has(column)), taskIds: [...new Set(v.taskIds)] as string[], collapsedPhaseIds: v.collapsedPhaseIds === undefined ? [] : [...new Set(v.collapsedPhaseIds as string[])], paper: v.paper, orientation: v.orientation ?? 'landscape', showTodayLine: v.showTodayLine ?? false, logo: v.logo as string | null }
}
export function sourceTasks(tasks: PdfTask[]) {
  const ordered = orderHierarchy(tasks)
  const counts = new Map<string | null, number>(), numbers = new Map<string, string>()
  const parents = new Set(tasks.map(t => t.parent_task_id).filter(Boolean))
  const byId = new Map(tasks.map(task => [task.id, task]))
  return ordered.map(task => {
    if (task.is_side_task) return { ...task, wbs: '', isGroup: parents.has(task.id) }
    let parent = task.parent_task_id
    const seen = new Set([task.id])
    while (parent && !numbers.has(parent) && !seen.has(parent)) {
      seen.add(parent)
      parent = byId.get(parent)?.parent_task_id ?? null
    }
    if (parent && !numbers.has(parent)) parent = null
    const index = (counts.get(parent) ?? 0) + 1
    counts.set(parent, index)
    const prefix = parent ? numbers.get(parent) : undefined
    const wbs = prefix ? `${prefix}.${index}` : String(index)
    numbers.set(task.id, wbs)
    return { ...task, wbs, isGroup: parents.has(task.id) }
  })
}
export function selectedPdfRows(tasks: PdfTask[], settings: PdfExportSettings) {
  const rows = sourceTasks(tasks), ids = new Set(rows.map(t => t.id))
  if (settings.taskIds.some(id => !ids.has(id))) throw new Error(settings.locale === 'en' ? 'Selected tasks were not found in the source or current visibility scope. Please update your selection.' : '選択したタスクが出力元・現在の閲覧範囲にありません。設定を選び直してください。')
  const selected = new Set(settings.taskIds)
  const collapsed = new Set((settings.collapsedPhaseIds ?? []).filter(id => selected.has(id)))
  return collapsedRows(rows, collapsed).filter(row => selected.has(row.task.id)).map(row => ({
    ...row.task, collapsed: row.collapsed, collapsedLeaves: row.leaves.filter(task => selected.has(task.id)),
  }))
}
export function defaultPdfTaskIds(tasks: readonly Pick<PdfTask, 'id' | 'is_side_task'>[], includeSideTasks = false): string[] {
  return (includeSideTasks ? tasks : tasks.filter(task => !task.is_side_task)).map(task => task.id)
}
export function toggleSideTaskSelection(
  tasks: readonly Pick<PdfTask, 'id' | 'is_side_task'>[],
  selectedIds: readonly string[],
  include: boolean,
): string[] {
  const sideTaskIds = tasks.filter(task => task.is_side_task).map(task => task.id)
  if (!sideTaskIds.length) return [...selectedIds]
  if (include) return [...new Set([...selectedIds, ...sideTaskIds])]
  const sideSet = new Set(sideTaskIds)
  return selectedIds.filter(id => !sideSet.has(id))
}
export function defaultPdfDateRange(tasks: PdfTask[], includeSideTasks = false) {
  const scoped = includeSideTasks ? tasks : tasks.filter(task => !task.is_side_task)
  return taskDateRange(scoped.length ? scoped : tasks)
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
      if (!item.settings || typeof item.settings !== 'object' || Array.isArray(item.settings)) continue
      const settings = pdfPresetSettings(parsePdfSettings({ ...item.settings, sourceId: 'current' }))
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

export function pdfHeaderTexts(
  project: { name: string; client_name: string | null; project_number: string | null },
  settings: Pick<PdfExportSettings, 'projectName' | 'clientName' | 'projectNumber' | 'clientText' | 'projectNumberText' | 'locale' | 'headingLocale'>,
) {
  const clientName = settings.clientText ?? settings.clientName ?? project.client_name ?? ''
  const projectNumber = settings.projectNumberText ?? settings.projectNumber ?? project.project_number ?? ''
  return {
    projectName: settings.projectName ?? project.name,
    clientName: clientName.replace(/^(?:クライアント|Client)\s*[:：]\s*/i, ''),
    projectNumber: projectNumber.replace(/^(?:工事番号|Project No\.?)\s*[:：]\s*/i, ''),
  }
}
