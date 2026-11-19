export const DIRECTORY_FIELDS = ['name', 'email', 'company_name', 'kind', 'name_kana', 'employee_number', 'employee_category', 'primary_department'] as const
export type DirectoryField = typeof DIRECTORY_FIELDS[number]
export type DirectoryInput = { name: string; email: string; company_name: string; kind: 'internal' | 'external'; name_kana?: string; employee_number?: string; employee_category?: string; primary_department?: string }

export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = [], cell = '', quoted = false, closed = false
  const source = text.replace(/^\uFEFF/, '')
  for (let i = 0; i < source.length; i++) {
    const ch = source[i]
    if (quoted) {
      if (ch === '"' && source[i + 1] === '"') { cell += '"'; i++ }
      else if (ch === '"') { quoted = false; closed = true }
      else cell += ch
    } else if (ch === '"' && cell === '' && !closed) quoted = true
    else if (ch === ',' || ch === '\n' || ch === '\r') {
      row.push(cell); cell = ''; closed = false
      if (ch !== ',') {
        if (row.some(value => value.trim())) rows.push(row)
        row = []
        if (ch === '\r' && source[i + 1] === '\n') i++
      }
    } else {
      if (closed || ch === '"') throw new Error('CSVの引用符を確認してください。')
      cell += ch
    }
  }
  if (quoted) throw new Error('CSVの引用符が閉じられていません。')
  row.push(cell)
  if (row.some(value => value.trim())) rows.push(row)
  if (rows.length < 2) throw new Error('見出し行とデータ行が必要です。')
  if (rows.length > 1001) throw new Error('一度に取り込めるのは1,000件までです。')
  if (rows.some(values => values.length !== rows[0].length)) throw new Error('CSVの列数が一致していません。')
  return rows
}

export function normalizeDirectoryInput(value: unknown): DirectoryInput {
  if (!value || typeof value !== 'object') throw new Error('連絡先の形式が不正です。')
  const input = value as Record<string, unknown>
  const name = typeof input.name === 'string' ? input.name.trim() : ''
  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : ''
  const company_name = typeof input.company_name === 'string' ? input.company_name.trim() : ''
  if (!name || name.length > 200) throw new Error('氏名は1〜200文字で入力してください。')
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('メールアドレスを確認してください。')
  if (company_name.length > 200) throw new Error('会社名は200文字以内で入力してください。')
  if (input.kind !== 'internal' && input.kind !== 'external') throw new Error('社内／社外を選択してください。')
  const result: DirectoryInput = { name, email, company_name, kind: input.kind }
  for (const field of ['name_kana', 'employee_number', 'employee_category', 'primary_department'] as const) {
    if (input[field] === undefined) continue
    if (typeof input[field] !== 'string' || input[field].length > 200) throw new Error('追加項目は200文字以内の文字列で入力してください。')
    result[field] = input[field].trim()
  }
  return result
}

export function mapCsvRow(row: string[], mapping: Partial<Record<DirectoryField, number>>): DirectoryInput {
  const cell = (field: DirectoryField) => { const index = mapping[field]; return index === undefined || index < 0 ? undefined : row[index] }
  const rawKind = cell('kind')?.trim() || 'external'
  const kind = ['社内', 'internal'].includes(rawKind) ? 'internal' : ['社外', 'ベンダー', 'external'].includes(rawKind) ? 'external' : rawKind
  return normalizeDirectoryInput({ name: cell('name'), email: cell('email'), company_name: cell('company_name') ?? '', kind, ...Object.fromEntries(['name_kana', 'employee_number', 'employee_category', 'primary_department'].filter(field => cell(field as DirectoryField) !== undefined).map(field => [field, cell(field as DirectoryField)])) })
}

export function csvFieldsForKind(kind: 'internal' | 'external'): Exclude<DirectoryField, 'kind'>[] {
  return kind === 'internal'
    ? ['name', 'email', 'name_kana', 'employee_number', 'employee_category', 'primary_department', 'company_name']
    : ['name', 'email', 'company_name', 'primary_department']
}

export function mapTypedCsvRow(row: string[], mapping: Partial<Record<DirectoryField, number>>, kind: 'internal' | 'external'): DirectoryInput {
  const selected = Object.fromEntries(csvFieldsForKind(kind).map(field => [field, mapping[field]]))
  return { ...mapCsvRow(row, selected), kind }
}

export function previewDirectoryCsv(csv: string[][], mapping: Partial<Record<DirectoryField, number>>, kind: 'internal' | 'external', existingEmails: string[]) {
  const seen = new Set<string>()
  const existing = new Set(existingEmails)
  return csv.slice(1).map((row, index) => {
    let value: DirectoryInput | null = null
    try {
      const mapped = mapTypedCsvRow(row, mapping, kind)
      value = mapped
      if (seen.has(mapped.email)) throw new Error('CSV内でメールアドレスが重複しています。')
      seen.add(mapped.email)
      return { line: index + 2, value, error: '', duplicate: existing.has(mapped.email) }
    } catch (err) { return { line: index + 2, value, error: err instanceof Error ? err.message : '入力不備', duplicate: false } }
  })
}
