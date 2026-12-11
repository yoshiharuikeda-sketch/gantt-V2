'use client'

import { useMemo, useSyncExternalStore } from 'react'
import { Button } from '@/components/ui/button'
import { useT } from '@/components/i18n/LocaleController'
import { TASK_PANEL_DATE_STYLES, TASK_PANEL_FONTS, TASK_PANEL_FONT_FAMILIES, formatTaskPanelDate, DEFAULT_GANTT_TEXT_SETTINGS, GANTT_FONT_SIZES, GANTT_TEXT_STORAGE_KEY, readGanttTextSettings, type GanttTextSettings } from '@/lib/utils/ganttTextSettings'

const CHANGE_EVENT = 'gantt-text-settings-change'
let temporarySettings: string | null = null
function subscribe(listener: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === GANTT_TEXT_STORAGE_KEY || event.key === null) {
      temporarySettings = null
      listener()
    }
  }
  window.addEventListener(CHANGE_EVENT, listener)
  window.addEventListener('storage', onStorage)
  return () => {
    window.removeEventListener(CHANGE_EVENT, listener)
    window.removeEventListener('storage', onStorage)
  }
}
function getSnapshot() {
  if (temporarySettings !== null) return temporarySettings
  try { return localStorage.getItem(GANTT_TEXT_STORAGE_KEY) }
  catch { return temporarySettings }
}
const getServerSnapshot = () => null

export function useGanttTextSettings() {
  const saved = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
  return useMemo(() => readGanttTextSettings(saved), [saved])
}

function saveSettings(settings: GanttTextSettings) {
  const value = JSON.stringify(settings)
  try { localStorage.setItem(GANTT_TEXT_STORAGE_KEY, value); temporarySettings = null }
  catch { temporarySettings = value }
  window.dispatchEvent(new Event(CHANGE_EVENT))
}

function FontSizeSelect({ target }: { target: 'panel' | 'chart' }) {
  const settings = useGanttTextSettings()
  const t = useT()
  return <label className="flex items-center justify-between gap-3 text-sm">
    <span>{target === 'panel' ? t('タスクパネルの文字サイズ', 'Task panel text size') : t('チャートの文字サイズ', 'Chart text size')}</span>
    <select className="h-8 rounded-md border border-input bg-background px-2" value={settings[target]}
      onChange={event => saveSettings({ ...settings, [target]: Number(event.target.value) })}>
      {GANTT_FONT_SIZES.map(size => <option key={size} value={size}>{size}px{size === 12 ? t('（標準）', ' (default)') : ''}</option>)}
    </select>
  </label>
}

export function ChartTextSettingsControls() {
  const settings = useGanttTextSettings()
  const t = useT()
  return <div className="space-y-3 border-t border-border pt-3">
    <FontSizeSelect target="chart" />
    <p className="text-xs text-muted-foreground">{t('チャート全体に適用します。狭い場所の注記は小さい文字を維持します。', 'Applies to the whole chart. Compact annotations remain small.')}</p>
    <div className="flex justify-end"><Button variant="ghost" size="xs" disabled={settings.chart === 12}
      onClick={() => saveSettings({ ...settings, chart: 12 })}>{t('チャートの文字サイズを標準に戻す', 'Reset chart text size')}</Button></div>
  </div>
}

export function TaskPanelSettingsControls() {
  const settings = useGanttTextSettings()
  const t = useT()
  const panelFont = settings.panelFont ?? 'system'
  const dateStyle = settings.panelDateStyle ?? 'yy/MM/dd'
  const fontLabel = (font: string) => font === 'serif' ? t('明朝', 'Serif') : font === 'monospace' ? t('等幅', 'Monospace') : t('標準', 'Default')
  return <fieldset className="grid max-w-lg gap-4">
    <legend className="mb-3 text-sm font-medium">{t('タスクパネルの表示', 'Task panel appearance')}</legend>
    <FontSizeSelect target="panel" />
    <label className="flex items-center justify-between gap-3 text-sm">
      <span>{t('フォント', 'Font')}</span>
      <select className="h-8 rounded-md border border-input bg-background px-2" value={panelFont}
        onChange={event => { const panelFont = TASK_PANEL_FONTS.find(font => font === event.target.value); if (panelFont) saveSettings({ ...settings, panelFont }) }}>
        {TASK_PANEL_FONTS.map(font => <option key={font} value={font}>{fontLabel(font)}</option>)}
      </select>
    </label>
    <label className="flex items-center justify-between gap-3 text-sm">
      <span>{t('開始日・終了日の表示形式', 'Start/end date format')}</span>
      <select className="h-8 rounded-md border border-input bg-background px-2" value={dateStyle}
        onChange={event => { const panelDateStyle = TASK_PANEL_DATE_STYLES.find(style => style === event.target.value); if (panelDateStyle) saveSettings({ ...settings, panelDateStyle }) }}>
        {TASK_PANEL_DATE_STYLES.map(style => <option key={style} value={style}>{formatTaskPanelDate('2026-12-09', style)}</option>)}
      </select>
    </label>
    <div className="rounded-md border border-border bg-muted/30 p-3" aria-label={t('タスクパネルの表示見本', 'Task panel preview')}>
      <p className="mb-2 text-xs text-muted-foreground">{t('表示見本', 'Preview')}</p>
      <div className="flex items-center justify-between gap-3 overflow-hidden" style={{ fontFamily: TASK_PANEL_FONT_FAMILIES[panelFont], fontSize: settings.panel, lineHeight: '16px', height: 32 }}>
        <span className="truncate">{t('基本設計・施工工程', 'Design and construction')}</span><span className="shrink-0">{formatTaskPanelDate('2026-12-09', dateStyle)}</span>
      </div>
    </div>
    <p className="text-xs text-muted-foreground">{t('行の高さは固定です。長い文字は列内で省略します。設定はこのブラウザに保存され、文字サイズと日付形式はPDFにも反映されます。フォントは画面表示用です。', 'Row heights stay fixed and long text is truncated. Saved in this browser; text size and date format also apply to PDFs. Font choice applies to the screen.')}</p>
    <Button variant="outline" size="xs" disabled={settings.panel === 12 && panelFont === 'system' && dateStyle === 'yy/MM/dd'}
      onClick={() => saveSettings({ ...settings, panel: 12, panelFont: DEFAULT_GANTT_TEXT_SETTINGS.panelFont, panelDateStyle: DEFAULT_GANTT_TEXT_SETTINGS.panelDateStyle })}>{t('タスクパネルを標準に戻す', 'Reset task panel')}</Button>
  </fieldset>
}

export function GanttTextSettingsControls() {
  return <div className="grid gap-4"><TaskPanelSettingsControls /><ChartTextSettingsControls /></div>
}
