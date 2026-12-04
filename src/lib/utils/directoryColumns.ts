export const DIRECTORY_COLUMNS = [
  { key: 'name', label: '氏名' },
  { key: 'name_kana', label: '名前（カナ）' },
  { key: 'employee_number', label: '職番' },
  { key: 'employee_category', label: '社員区分' },
  { key: 'primary_department', label: '所属／部署' },
  { key: 'email', label: 'メール' },
  { key: 'company_name', label: '会社' },
  { key: 'membership', label: 'アプリ参加状態' },
  { key: 'actions', label: '操作' },
] as const
export type DirectoryColumn = typeof DIRECTORY_COLUMNS[number]['key']
export type DirectoryKind = 'internal' | 'external'
export const DIRECTORY_COLUMNS_KEY = 'directory_hidden_columns'

const INTERNAL_COLUMNS: readonly { key: DirectoryColumn; label: string }[] = [
  { key: 'name', label: '氏名' },
  { key: 'name_kana', label: '名前（カナ）' },
  { key: 'employee_number', label: '職番' },
  { key: 'employee_category', label: '社員区分' },
  { key: 'primary_department', label: '所属' },
  { key: 'email', label: 'メール' },
  { key: 'company_name', label: '会社' },
  { key: 'membership', label: 'アプリ参加状態' },
  { key: 'actions', label: '操作' },
]

const EXTERNAL_COLUMNS: readonly { key: DirectoryColumn; label: string }[] = [
  { key: 'name', label: '氏名' },
  { key: 'company_name', label: '会社' },
  { key: 'primary_department', label: '部署' },
  { key: 'email', label: 'メール' },
  { key: 'actions', label: '操作' },
]

export function columnsForDirectoryKind(kind: DirectoryKind) {
  return kind === 'internal' ? INTERNAL_COLUMNS : EXTERNAL_COLUMNS
}

export function getVisibleDirectoryColumns(kind: DirectoryKind, hiddenColumns: readonly DirectoryColumn[]) {
  const columns = columnsForDirectoryKind(kind)
  const visible = columns.filter(column => !hiddenColumns.includes(column.key))
  return visible.length ? visible : columns
}

export function readHiddenDirectoryColumns(value: unknown): DirectoryColumn[] {
  if (!Array.isArray(value)) return []
  const keys = new Set<string>(DIRECTORY_COLUMNS.map(column => column.key))
  const hidden = [...new Set(value.filter((key): key is DirectoryColumn => typeof key === 'string' && keys.has(key)))]
  return hidden.length < DIRECTORY_COLUMNS.length ? hidden : []
}

export function matchesDirectoryQuery(
  contact: { name: string; email: string; company_name: string; name_kana?: string; primary_department?: string },
  query: string,
): boolean {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (!terms.length) return true
  const haystack = [contact.name, contact.name_kana, contact.primary_department, contact.email, contact.company_name]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
  return terms.every(term => haystack.includes(term))
}
