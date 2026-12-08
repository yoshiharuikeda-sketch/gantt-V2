import type { Locale } from './locale.ts'
import type { ThemePreference } from '../utils/theme.ts'
import type { BarStyle, LabelAlignment, LineEndCap, LinePattern } from '../utils/barAppearance.ts'
import type { TodayLineStyle } from '../utils/todayLineAppearance.ts'
import type { ElapsedTimeUnit } from '../utils/elapsedTime.ts'
import type { DirectoryColumn } from '../utils/directoryColumns.ts'

export function themeOptionLabel(theme: ThemePreference, locale: Locale): string {
  if (locale === 'ja') {
    return theme === 'light' ? 'ライト' : 'ダーク'
  }
  return theme === 'light' ? 'Light' : 'Dark'
}

export function statusLabel(status: string, locale: Locale): string {
  const ja: Record<string, string> = {
    not_started: '未着手',
    in_progress: '進行中',
    completed: '完了',
    blocked: '保留',
  }
  const en: Record<string, string> = {
    not_started: 'Not Started',
    in_progress: 'In Progress',
    completed: 'Completed',
    blocked: 'On Hold',
  }
  return (locale === 'en' ? en : ja)[status] ?? status
}

export function roleLabel(role: string, locale: Locale): string {
  const ja: Record<string, string> = {
    owner: 'オーナー',
    editor: '編集者',
    viewer: '閲覧者',
    limited_viewer: '限定閲覧者',
    vendor: 'ベンダー',
  }
  const en: Record<string, string> = {
    owner: 'Owner',
    editor: 'Editor',
    viewer: 'Viewer',
    limited_viewer: 'Limited Viewer',
    vendor: 'Vendor',
  }
  return (locale === 'en' ? en : ja)[role] ?? role
}

export function barStyleLabel(style: BarStyle, locale: Locale): string {
  const labels: Record<BarStyle, { ja: string; en: string }> = {
    standard: { ja: '標準', en: 'Standard' },
    rounded: { ja: '角丸', en: 'Rounded' },
    striped: { ja: 'ストライプ', en: 'Striped' },
    line: { ja: '直線', en: 'Line' },
  }
  return labels[style][locale]
}

export function linePatternLabel(pattern: LinePattern, locale: Locale): string {
  const ja: Record<LinePattern, string> = {
    solid: '実線',
    wavy: '波線',
    dotted: '点線',
    dashed: '破線',
  }
  const en: Record<LinePattern, string> = {
    solid: 'Solid',
    wavy: 'Wavy',
    dotted: 'Dotted',
    dashed: 'Dashed',
  }
  return (locale === 'en' ? en : ja)[pattern]
}

export function lineEndCapLabel(cap: LineEndCap, locale: Locale): string {
  const ja: Record<LineEndCap, string> = {
    none: 'なし',
    arrow: '矢印',
    dot: '丸',
    bar: '縦線',
  }
  const en: Record<LineEndCap, string> = {
    none: 'None',
    arrow: 'Arrow',
    dot: 'Dot',
    bar: 'Bar',
  }
  return (locale === 'en' ? en : ja)[cap]
}

export function labelAlignmentLabel(align: LabelAlignment, locale: Locale): string {
  const ja: Record<LabelAlignment, string> = {
    left: '左',
    center: '中央',
    right: '右',
  }
  const en: Record<LabelAlignment, string> = {
    left: 'Left',
    center: 'Center',
    right: 'Right',
  }
  return (locale === 'en' ? en : ja)[align]
}

export function todayLineStyleLabel(style: TodayLineStyle, locale: Locale): string {
  const ja: Record<TodayLineStyle, string> = {
    solid: '実線',
    dashed: '破線',
    dotted: '点線',
    dashdot: '鎖線',
  }
  const en: Record<TodayLineStyle, string> = {
    solid: 'Solid',
    dashed: 'Dashed',
    dotted: 'Dotted',
    dashdot: 'Dash-Dot',
  }
  return (locale === 'en' ? en : ja)[style]
}

export function elapsedUnitLabel(unit: ElapsedTimeUnit, locale: Locale): string {
  if (locale === 'ja') return unit === 'day' ? '日' : unit === 'week' ? '週' : '月'
  return unit === 'day' ? 'Days' : unit === 'week' ? 'Weeks' : 'Months'
}

export function pdfColumnLabel(column: 'wbs' | 'name' | 'start_date' | 'end_date' | 'delay_days' | 'progress' | 'status', locale: Locale): string {
  const ja = {
    wbs: 'WBS',
    name: 'タスク名',
    start_date: '開始日',
    end_date: '終了日',
    delay_days: '遅延日数',
    progress: '進捗',
    status: '状態',
  }
  const en = {
    wbs: 'WBS',
    name: 'Task Name',
    start_date: 'Start Date',
    end_date: 'End Date',
    delay_days: 'Delay days',
    progress: 'Progress',
    status: 'Status',
  }
  return (locale === 'en' ? en : ja)[column]
}

export function directoryColumnLabel(key: DirectoryColumn, locale: Locale): string {
  const ja: Record<DirectoryColumn, string> = {
    name: '氏名',
    name_kana: '名前（カナ）',
    employee_number: '職番',
    employee_category: '社員区分',
    primary_department: '所属',
    email: 'メール',
    company_name: '会社',
    membership: 'アプリ参加状態',
    actions: '操作',
  }
  const en: Record<DirectoryColumn, string> = {
    name: 'Name',
    name_kana: 'Name (Kana)',
    employee_number: 'Employee ID',
    employee_category: 'Category',
    primary_department: 'Department',
    email: 'Email',
    company_name: 'Company',
    membership: 'App Access',
    actions: 'Actions',
  }
  return (locale === 'en' ? en : ja)[key]
}

export function ganttColumnLabel(key: string, locale: Locale): string {
  const ja: Record<string, string> = {
    wbs: 'WBS',
    name: 'タスク名',
    assignee: '担当',
    start_date: '開始日',
    end_date: '終了日',
    duration: '期間',
    progress: '進捗',
    status: '状態',
    actions: '操作',
  }
  const en: Record<string, string> = {
    wbs: 'WBS',
    name: 'Task Name',
    assignee: 'Assignee',
    start_date: 'Start',
    end_date: 'End',
    duration: 'Duration',
    progress: 'Progress',
    status: 'Status',
    actions: 'Actions',
  }
  return (locale === 'en' ? en : ja)[key] ?? key
}
