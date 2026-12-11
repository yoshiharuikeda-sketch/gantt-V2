export const GANTT_TEXT_STORAGE_KEY = 'gantt-text-settings'
export const GANTT_FONT_SIZES = [10, 11, 12, 13, 14] as const
export const TASK_PANEL_FONTS = ['system', 'serif', 'monospace'] as const
export type TaskPanelFont = typeof TASK_PANEL_FONTS[number]
export const TASK_PANEL_DATE_STYLES = ['yy/MM/dd', 'yyyy/MM/dd', 'yyyy-MM-dd', 'MM/dd', 'M/d', 'M月d日'] as const
export type TaskPanelDateStyle = typeof TASK_PANEL_DATE_STYLES[number]
export interface GanttTextSettings { panel: number; chart: number; panelFont?: TaskPanelFont; panelDateStyle?: TaskPanelDateStyle }
export const DEFAULT_GANTT_TEXT_SETTINGS: GanttTextSettings = { panel: 12, chart: 12, panelFont: 'system', panelDateStyle: 'yy/MM/dd' }
export const TASK_PANEL_FONT_FAMILIES: Record<TaskPanelFont, string> = {
  system: 'inherit',
  serif: '"Yu Mincho", "Hiragino Mincho ProN", "Noto Serif JP", serif',
  monospace: 'ui-monospace, "SFMono-Regular", Consolas, "BIZ UDGothic", monospace',
}

export function validTaskPanelDateStyle(value: unknown): value is TaskPanelDateStyle {
  return TASK_PANEL_DATE_STYLES.some(style => style === value)
}

export function formatTaskPanelDate(value: string | null | undefined, style: TaskPanelDateStyle = 'yy/MM/dd') {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return '-'
  const date = new Date(`${value}T00:00:00Z`)
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) return '-'
  const year = value.slice(0, 4), month = value.slice(5, 7), day = value.slice(8, 10)
  switch (style) {
    case 'yyyy/MM/dd': return `${year}/${month}/${day}`
    case 'yyyy-MM-dd': return value
    case 'MM/dd': return `${month}/${day}`
    case 'M/d': return `${Number(month)}/${Number(day)}`
    case 'M月d日': return `${Number(month)}月${Number(day)}日`
    default: return `${year.slice(2)}/${month}/${day}`
  }
}

export function readGanttTextSettings(value: string | null): GanttTextSettings {
  try {
    const parsed: unknown = JSON.parse(value ?? 'null')
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { ...DEFAULT_GANTT_TEXT_SETTINGS }
    const font = (key: 'panel' | 'chart') => {
      const size = Reflect.get(parsed, key)
      return typeof size === 'number' && GANTT_FONT_SIZES.some(allowed => allowed === size) ? size : 12
    }
    const panelFont: unknown = Reflect.get(parsed, 'panelFont'), panelDateStyle: unknown = Reflect.get(parsed, 'panelDateStyle')
    return { panel: font('panel'), chart: font('chart'),
      panelFont: TASK_PANEL_FONTS.find(font => font === panelFont) ?? 'system',
      panelDateStyle: validTaskPanelDateStyle(panelDateStyle) ? panelDateStyle : 'yy/MM/dd' }
  } catch { return { ...DEFAULT_GANTT_TEXT_SETTINGS } }
}
