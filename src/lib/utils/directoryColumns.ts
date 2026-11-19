export const DIRECTORY_COLUMNS = [
  { key: 'name', label: '氏名' },
  { key: 'name_kana', label: '名前（カナ）' },
  { key: 'employee_number', label: '職番' },
  { key: 'employee_category', label: '社員区分' },
  { key: 'primary_department', label: '所属／部署' },
  { key: 'email', label: 'メール' },
  { key: 'company_name', label: '会社' },
  { key: 'kind', label: '区分' },
  { key: 'active', label: '連絡先の状態' },
  { key: 'membership', label: 'アプリ参加状態' },
  { key: 'actions', label: '操作' },
] as const
export type DirectoryColumn = typeof DIRECTORY_COLUMNS[number]['key']
export const DIRECTORY_COLUMNS_KEY = 'directory_hidden_columns'

export function readHiddenDirectoryColumns(value: unknown): DirectoryColumn[] {
  if (!Array.isArray(value)) return []
  const keys = new Set<string>(DIRECTORY_COLUMNS.map(column => column.key))
  const hidden = [...new Set(value.filter((key): key is DirectoryColumn => typeof key === 'string' && keys.has(key)))]
  return hidden.length < DIRECTORY_COLUMNS.length ? hidden : []
}
