'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { DIRECTORY_FIELDS, csvFieldsForKind, previewDirectoryCsv, parseCsv, type DirectoryField } from '@/lib/utils/directoryCsv'
import type { DirectoryContact } from '@/lib/vendor/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { columnsForDirectoryKind, getVisibleDirectoryColumns, matchesDirectoryQuery, type DirectoryColumn, type DirectoryKind } from '@/lib/utils/directoryColumns'
import { Plus, Upload, Columns3 } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { useLocale, useT } from '@/components/i18n/LocaleController'
import { directoryColumnLabel } from '@/lib/i18n/messages'

const jaLabels: Record<DirectoryField, string> = { name: '氏名', email: 'メールアドレス', company_name: '会社名', kind: '社内／社外', name_kana: '名前（カナ）', employee_number: '職番', employee_category: '社員区分', primary_department: '所属１（主務）' }
const enLabels: Record<DirectoryField, string> = { name: 'Name', email: 'Email', company_name: 'Company', kind: 'Internal / External', name_kana: 'Name (Kana)', employee_number: 'Employee ID', employee_category: 'Category', primary_department: 'Primary Department' }
const empty = { name_kana: '', employee_number: '', employee_category: '', primary_department: '', name: '', email: '', company_name: '', kind: 'external' as DirectoryKind }
export function MemberDirectory({ initialHiddenColumns = [] }: { initialHiddenColumns?: DirectoryColumn[] }) {
  const locale = useLocale()
  const t = useT()
  const fieldLabel = (field: DirectoryField, targetKind: DirectoryKind) =>
    targetKind === 'external' && field === 'primary_department'
      ? t('部署', 'Department')
      : locale === 'en' ? enLabels[field] : jaLabels[field]
  const columnLabel = (column: { key: DirectoryColumn }, targetKind: DirectoryKind) => {
    if (targetKind === 'external' && column.key === 'primary_department') {
      return locale === 'en' ? 'Department' : '部署'
    }
    return directoryColumnLabel(column.key, locale)
  }
  const [hiddenColumns, setHiddenColumns] = useState(initialHiddenColumns)
  const [columnsOpen, setColumnsOpen] = useState(false)
  const [columnsSaving, setColumnsSaving] = useState(false)
  const [columnsError, setColumnsError] = useState('')
  const [kind, setKind] = useState<DirectoryKind>('internal')
  const tabColumns = columnsForDirectoryKind(kind)
  const visibleColumns = getVisibleDirectoryColumns(kind, hiddenColumns)
  const tabColumnKeys = new Set(tabColumns.map(column => column.key))
  const effectiveHiddenForTab = tabColumns.filter(column => !visibleColumns.some(visible => visible.key === column.key)).map(column => column.key)
  const otherTabHidden = hiddenColumns.filter(key => !tabColumnKeys.has(key))
  async function saveColumns(next: DirectoryColumn[]) {
    setColumnsSaving(true); setColumnsError('')
    try {
      const res = await fetch('/api/directory/preferences', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ hiddenColumns: next }) })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error)
      setHiddenColumns(json.hiddenColumns)
    } catch (err) { setColumnsError(err instanceof Error ? err.message : t('保存できませんでした。', 'Failed to save.')) }
    finally { setColumnsSaving(false) }
  }
  const [formOpen, setFormOpen] = useState(false)
  const [csvOpen, setCsvOpen] = useState(false)
  const [employeeFieldsAvailable, setEmployeeFieldsAvailable] = useState(false)
  const [contacts, setContacts] = useState<DirectoryContact[]>([])
  const [membershipReady, setMembershipReady] = useState(true)
  const [people, setPeople] = useState<{ email: string; status: string }[]>([])
  const [query, setQuery] = useState('')
  const [draft, setDraft] = useState(empty)
  const [editing, setEditing] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [skipInvalid, setSkipInvalid] = useState(false)
  const [errorsOnly, setErrorsOnly] = useState(false)
  const [csvKind, setCsvKind] = useState<'internal' | 'external'>('internal')
  const csvFields = csvFieldsForKind(csvKind)
  const csvLabel = (field: DirectoryField) => fieldLabel(field, csvKind)
  const [csv, setCsv] = useState<string[][]>([])
  const [mapping, setMapping] = useState<Record<DirectoryField, number>>({ name: 0, email: 1, company_name: 2, kind: 3, name_kana: -1, employee_number: -1, employee_category: -1, primary_department: -1 })
  const [duplicates, setDuplicates] = useState('skip')
  const [encoding, setEncoding] = useState('utf-8')
  const load = useCallback(async () => {
    const res = await fetch('/api/directory')
    const json = await res.json()
    if (!res.ok) throw new Error(json.error)
    setEmployeeFieldsAvailable(json.employeeFieldsAvailable === true); setContacts(json.data); setPeople(json.people || []); setMembershipReady(json.membershipReady !== false)
  }, [])
  useEffect(() => { const timer = window.setTimeout(() => { void load().catch(err => setError(err.message)) }, 0); return () => window.clearTimeout(timer) }, [load])
  const internalContacts = useMemo(() => contacts.filter(c => c.kind === 'internal'), [contacts])
  const externalContacts = useMemo(() => contacts.filter(c => c.kind === 'external'), [contacts])
  const internalMatches = useMemo(() => internalContacts.filter(c => matchesDirectoryQuery(c, query)), [internalContacts, query])
  const externalMatches = useMemo(() => externalContacts.filter(c => matchesDirectoryQuery(c, query)), [externalContacts, query])
  const preview = useMemo(() => previewDirectoryCsv(csv, mapping, csvKind, contacts.map(c => c.email)), [csv, mapping, contacts, csvKind])
  const invalidRows = preview.filter(row => row.error)
  const importRows = preview.filter(row => !row.error)
  const schemaBlocked = !employeeFieldsAvailable && csvFields.some(field => ['name_kana', 'employee_number', 'employee_category', 'primary_department'].includes(field) && mapping[field] >= 0)
  const importBlocked = busy || !importRows.length || schemaBlocked || (!skipInvalid && invalidRows.length > 0) || mapping.name < 0 || mapping.email < 0
  async function mutate(method: string, body: unknown) {
    setBusy(true); setError(''); setNotice('')
    try {
      const res = await fetch('/api/directory', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error)
      await load()
      return json
    } catch (err) { setError(err instanceof Error ? err.message : t('保存できませんでした。', 'Failed to save.')); return null }
    finally { setBusy(false) }
  }
  return <div className="mx-auto max-w-6xl space-y-6 p-6">
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="max-w-2xl"><h1 className="text-xl font-semibold">{t('メンバー管理', 'Member Directory')}</h1><p className="mt-2 text-sm text-muted-foreground">{t('社内全員で閲覧・登録・編集できる共通の連絡先台帳です。プロジェクトへの参加状況に関係なく利用できます。', 'A shared contact directory that everyone in your organization can view, add, and edit, regardless of project membership.')}</p></div>
      <div className="flex shrink-0 flex-wrap gap-2">
        <Dialog open={formOpen} onOpenChange={next => { if (!busy) setFormOpen(next) }}>
          <DialogTrigger render={<Button disabled={busy} onClick={() => { setEditing(null); setDraft({ ...empty, kind }); setError('') }} />}><Plus className="size-4" />{t('メンバーを登録', 'Add Member')}</DialogTrigger>
          <DialogContent showCloseButton={!busy} className="max-h-[calc(var(--app-vh)*85)] overflow-y-auto sm:max-w-xl">
            <DialogHeader className="pr-8"><DialogTitle>{editing ? t('連絡先の編集', 'Edit Contact') : t('メンバーを登録', 'Add Member')}</DialogTitle><DialogDescription>{t('連絡先を台帳に登録します。アプリへの招待やプロジェクトへの共有は別途設定します。', 'Add a contact to the directory. App invitations and project sharing are configured separately.')}</DialogDescription></DialogHeader>
<form className="space-y-4" onSubmit={async e => {
      e.preventDefault()
      if (await mutate(editing ? 'PATCH' : 'POST', { name: draft.name, email: draft.email, company_name: draft.company_name, kind: draft.kind, ...(employeeFieldsAvailable ? { name_kana: draft.name_kana, employee_number: draft.employee_number, employee_category: draft.employee_category, primary_department: draft.primary_department } : {}), ...(editing ? { id: editing } : {}) })) { setKind(draft.kind); setDraft(empty); setEditing(null); setNotice(t('連絡先を保存しました。', 'Contact saved.')); setFormOpen(false) }
    }}>
      <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm">{t('氏名', 'Name')}<Input required maxLength={200} value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} /></label>
        <label className="text-sm">{t('メールアドレス', 'Email')}<Input required type="email" value={draft.email} onChange={e => setDraft({ ...draft, email: e.target.value })} /></label>
        <label className="text-sm">{t('会社名', 'Company')}<Input maxLength={200} value={draft.company_name} onChange={e => setDraft({ ...draft, company_name: e.target.value })} /></label>
        <label className="text-sm">{t('区分', 'Type')}<select className="mt-1 block w-full rounded border p-2" value={draft.kind} onChange={e => setDraft({ ...draft, kind: e.target.value as 'internal' | 'external' })}><option value="internal">{t('社内', 'Internal')}</option><option value="external">{t('社外', 'External')}</option></select></label>
        {(draft.kind === 'internal' ? ['name_kana', 'employee_number', 'employee_category', 'primary_department'] as const : ['primary_department'] as const).map(field => <label className="text-sm" key={field}>{fieldLabel(field, draft.kind)}<Input disabled={!employeeFieldsAvailable} maxLength={200} value={draft[field]} onChange={e => setDraft({ ...draft, [field]: e.target.value })} /></label>)}
        {!employeeFieldsAvailable && <p className="text-xs text-muted-foreground sm:col-span-2">{t('追加4項目はデータベースへの反映後に保存できます。', 'The 4 additional fields will be available after the database migration is applied.')}</p>}
      </fieldset>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <Button type="submit" disabled={busy}>{editing ? t('変更を保存', 'Save Changes') : t('登録する', 'Add')}</Button><Button type="button" variant="ghost" disabled={busy} onClick={() => setFormOpen(false)}>{t('キャンセル', 'Cancel')}</Button>
    </form>
          </DialogContent>
        </Dialog>
        <Dialog open={csvOpen} onOpenChange={next => { if (!busy) setCsvOpen(next) }}>
          <DialogTrigger render={<Button variant="outline" disabled={busy} onClick={() => setError('')} />}><Upload className="size-4" />{t('CSVから取り込む', 'Import CSV')}</DialogTrigger>
          <DialogContent showCloseButton={!busy} className="max-h-[calc(var(--app-vh)*85)] overflow-y-auto sm:max-w-3xl">
            <DialogHeader className="pr-8"><DialogTitle>{t('CSVから取り込む', 'Import CSV')}</DialogTitle><DialogDescription>{t('ファイルを選び、列の対応と取り込み内容を確認してください。', 'Select a file and review column mappings and rows before importing.')}</DialogDescription></DialogHeader>

      <fieldset disabled={busy} className="min-w-0 space-y-4">
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <p className="text-sm text-muted-foreground">{t('先頭行は見出しにしてください。最大1,000件。任意列は「使用しない」を選択できます。選択した対象に合わせて社内／社外を一括設定します。区分列は不要です。更新時はCSVの値で上書きし、空の会社名は既存の会社名を消去します。無効状態は維持します。', 'The first row must be headers (up to 1,000 rows). Optional columns can be set to "Do not use". Internal/External is set automatically based on the selected target, so no type column is needed. Updates overwrite with CSV values (an empty company clears the existing company), while inactive status is preserved.')}</p>
        <label className="block text-sm">{t('取り込み対象', 'Import Target')}<select className="ml-2 rounded border p-2" value={csvKind} onChange={e => { setCsvKind(e.target.value as 'internal' | 'external'); setCsv([]); setSkipInvalid(false); setErrorsOnly(false); setError('') }}><option value="internal">{t('社内メンバー', 'Internal Members')}</option><option value="external">{t('社外メンバー・ベンダー', 'External Members / Vendors')}</option></select></label>
        <p className="rounded border bg-muted/40 p-3 text-sm">{t('見出しの例：', 'Example headers:')}<span className="block mt-1 select-all font-mono text-xs">{csvKind === 'internal' ? t('氏名,メール,名前（カナ）,職番,社員区分,所属１（主務）', 'name,email,name_kana,employee_number,employee_category,primary_department') : t('氏名,メール,会社名,部署', 'name,email,company_name,department')}</span><span className="mt-2 block text-xs text-muted-foreground">{t('氏名とメールは必須です。その他の項目は省略できます。', 'Name and email are required. All other columns are optional.')}</span></p>
        <label className="block text-sm">{t('文字コード', 'Encoding')}<select className="ml-2 rounded border p-2" value={encoding} onChange={e => { setEncoding(e.target.value); setCsv([]) }}><option value="utf-8">UTF-8</option><option value="shift_jis">{t('Shift_JIS（日本語Excel）', 'Shift_JIS (Japanese Excel)')}</option></select></label>
        <input key={`${csvKind}-${encoding}`} aria-label={t('CSVファイル', 'CSV file')} type="file" accept=".csv,text/csv" disabled={busy} onChange={async e => {
          setError(''); setCsv([]); setSkipInvalid(false); setErrorsOnly(false)
          const file = e.target.files?.[0]
          if (!file) return
          try {
            if (file.size > 2 * 1024 * 1024) throw new Error(t('CSVは2MB以下にしてください。', 'CSV file must be 2MB or smaller.'))
            const rows = parseCsv(new TextDecoder(encoding, { fatal: true }).decode(await file.arrayBuffer()))
            setCsv(rows)
            const aliases: Record<DirectoryField, string[]> = { name: ['氏名', '名前', 'name'], email: ['メールアドレス', 'メール', 'email'], company_name: ['会社名', '会社', 'company', 'company_name'], kind: ['区分', '社内／社外', 'kind'], name_kana: ['名前（カナ）', '名前(カナ)', '氏名（カナ）', 'name_kana'], employee_number: ['職番', '社員番号', 'employee_number'], employee_category: ['社員区分', 'employee_category'], primary_department: ['部署', '部署名', '所属', 'department', '所属１（主務）', '所属1（主務）', '所属１(主務)', '所属1(主務)', 'primary_department'] }
            setMapping(Object.fromEntries(DIRECTORY_FIELDS.map(field => [field, rows[0].findIndex(header => aliases[field].includes(header.trim().toLowerCase()))])) as Record<DirectoryField, number>)
          } catch (err) { setError(err instanceof Error ? err.message : t('CSVを読み取れませんでした。', 'Failed to read CSV file.')) }
        }} />
        {csv.length > 0 && <>
          <div className="grid gap-3 sm:grid-cols-4">{csvFields.map(field => <label key={field} className="text-sm">{csvLabel(field)}<select className="mt-1 block w-full rounded border p-2" value={mapping[field]} onChange={e => setMapping({ ...mapping, [field]: Number(e.target.value) })}><option value={-1}>{field === 'name' || field === 'email' ? t('列を選択', 'Select column') : t('使用しない', 'Do not use')}</option>{csv[0].map((header, i) => <option key={i} value={i}>{header || t(`列${i + 1}`, `Column ${i + 1}`)}</option>)}</select></label>)}</div>
          <label className="block text-sm">{t('登録済みメールアドレス', 'Existing Email Addresses')}<select className="ml-2 rounded border p-2" value={duplicates} onChange={e => setDuplicates(e.target.value)}><option value="skip">{t('スキップ', 'Skip')}</option><option value="update">{t('CSVの値で更新', 'Update with CSV values')}</option></select></label>
          <p className="text-sm">{t(`${preview.length}件 ／ 登録済み ${preview.filter(row => row.duplicate).length}件 ／ 不備 ${preview.filter(row => row.error).length}件`, `${preview.length} rows / ${preview.filter(row => row.duplicate).length} existing / ${preview.filter(row => row.error).length} invalid`)}</p>
          {invalidRows.length > 0 && <div className="space-y-3 rounded-lg border p-3 text-sm [background-color:light-dark(#fffbeb,#302414)] [color:light-dark(#78350f,#fde68a)] [border-color:light-dark(#fcd34d,#805c22)]">
            <p role="alert">{t(`${invalidRows.length}行に不備があります。CSVの該当行を修正して読み込み直すか、下のチェックで不備の行を除外してください。`, `${invalidRows.length} rows have errors. Fix them in the CSV and re-upload, or check below to exclude invalid rows.`)}</p>
            <p>{t(`該当行：${invalidRows.map(row => row.line).join('、')}`, `Affected rows: ${invalidRows.map(row => row.line).join(', ')}`)}</p>
            <label className="flex items-center gap-2"><input type="checkbox" checked={errorsOnly} onChange={e => setErrorsOnly(e.target.checked)} />{t('不備のある行だけ表示', 'Show only invalid rows')}</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={skipInvalid} onChange={e => setSkipInvalid(e.target.checked)} />{t(`不備のある${invalidRows.length}行を除外して取り込む（${importRows.length}件を確認）`, `Exclude ${invalidRows.length} invalid rows and import (${importRows.length} valid)`)}</label>
            <p className="text-xs text-inherit">{t('CSV内の重複は先に出現した行を残し、後の重複行を除外します。登録済みデータの扱いは上の選択に従います。', 'For duplicate rows within the CSV, the first occurrence is kept and later duplicates are skipped. Existing directory entries follow the option selected above.')}</p>
          </div>}
          <div className="max-h-64 overflow-auto"><table className="w-full whitespace-nowrap text-left text-sm"><thead><tr><th>{t('行', 'Row')}</th>{csvFields.map(field => <th className="px-2" key={field}>{csvLabel(field)}</th>)}<th>{t('確認', 'Status')}</th></tr></thead><tbody>{preview.filter(row => !errorsOnly || row.error).map(row => <tr key={row.line} className="border-t"><td>{row.line}</td>{csvFields.map(field => <td className="px-2" key={field}>{row.value?.[field] ?? csv[row.line - 1]?.[mapping[field]]}</td>)}<td className={row.error ? '[color:light-dark(#b91c1c,#fca5a5)]' : ''}>{row.error || (row.duplicate ? duplicates === 'skip' ? t('スキップ', 'Skip') : t('更新', 'Update') : t('新規', 'New'))}</td></tr>)}</tbody></table></div>
          {!employeeFieldsAvailable && csvFields.some(field => ['name_kana', 'employee_number', 'employee_category', 'primary_department'].includes(field) && mapping[field] >= 0) && <p role="alert" className="text-sm text-amber-700">{t('追加4項目の保存にはデータベースへの反映が必要です。反映前の取り込みは実行できません。', 'Saving the 4 additional fields requires a database migration. Import cannot run before it is applied.')}</p>}
          <Button disabled={importBlocked} onClick={async () => {
            if (importBlocked) return
            const result = await mutate('POST', { action: 'import', rows: importRows.map(row => row.value), duplicates })
            if (result) { setCsv([]); setCsvOpen(false); setNotice(t(`${result.count}件を取り込み、登録済み${result.skipped}件をスキップしました。${skipInvalid && invalidRows.length ? ` 不備のある${invalidRows.length}行は除外しました。` : ''}`, `Imported ${result.count} contacts and skipped ${result.skipped} existing.${skipInvalid && invalidRows.length ? ` Excluded ${invalidRows.length} invalid rows.` : ''}`)) }
          }}>{skipInvalid && invalidRows.length ? t(`不備の${invalidRows.length}行を除外して取り込む`, `Exclude ${invalidRows.length} Invalid Rows & Import`) : t('確認した内容で取り込む', 'Confirm & Import')}</Button>
        </>}
      </fieldset>
    
          </DialogContent>
        </Dialog>
      </div>
    </div>
    {error && !formOpen && !csvOpen && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {notice && <p role="status" className="text-sm text-green-700">{notice}</p>}
    <Tabs value={kind} onValueChange={next => { if (next === 'internal' || next === 'external') setKind(next) }} className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <TabsList aria-label={t('連絡先の区分', 'Contact type')}>
          <TabsTrigger value="internal">{t(`社内（${internalMatches.length}）`, `Internal (${internalMatches.length})`)}</TabsTrigger>
          <TabsTrigger value="external">{t(`社外（${externalMatches.length}）`, `External (${externalMatches.length})`)}</TabsTrigger>
        </TabsList>
        <Input className="max-w-md" aria-label={t('氏名・所属・メール・会社を検索', 'Search by name, department, email, or company')} placeholder={t('氏名・所属・メール・会社を検索', 'Search by name, department, email, or company')} value={query} onChange={e => setQuery(e.target.value)} />
        <Dialog open={columnsOpen} onOpenChange={next => { if (!columnsSaving) setColumnsOpen(next) }}>
          <DialogTrigger render={<Button variant="outline" className="sm:ml-auto" />}><Columns3 className="size-4" />{t('表示する列', 'Visible Columns')}</DialogTrigger>
          <DialogContent showCloseButton={!columnsSaving} className="max-h-[calc(var(--app-vh)*85)] overflow-y-auto sm:max-w-md">
            <DialogHeader><DialogTitle>{t('表示する列', 'Visible Columns')}</DialogTitle><DialogDescription>{t('この設定はあなたのアカウントだけに保存されます。他のユーザーの表示は変わりません。', 'This setting is saved only for your account and does not affect other users.')}</DialogDescription></DialogHeader>
            <fieldset disabled={columnsSaving} className="grid gap-3 sm:grid-cols-2">{tabColumns.map(column => {
              const checked = visibleColumns.some(visible => visible.key === column.key)
              return <label key={column.key} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={checked} disabled={visibleColumns.length === 1 && checked} onChange={e => {
                const nextTabHidden = e.target.checked
                  ? effectiveHiddenForTab.filter(key => key !== column.key)
                  : [...effectiveHiddenForTab, column.key]
                void saveColumns([...otherTabHidden, ...nextTabHidden])
              }} />{columnLabel(column, kind)}</label>
            })}</fieldset>
            {columnsError && <p role="alert" className="text-sm text-red-700">{columnsError}</p>}
            <div className="flex items-center justify-between gap-3"><Button variant="outline" disabled={columnsSaving || !effectiveHiddenForTab.length} onClick={() => { void saveColumns(otherTabHidden) }}>{t('すべて表示', 'Show All')}</Button><span className="text-xs text-muted-foreground" role="status">{columnsSaving ? t('保存中…', 'Saving…') : t('変更は自動保存されます', 'Changes are saved automatically')}</span></div>
          </DialogContent>
        </Dialog>
      </div>
      {(['internal', 'external'] as const).map(tabKind => {
        const rows = tabKind === 'internal' ? internalMatches : externalMatches
        const totalForTab = tabKind === 'internal' ? internalContacts.length : externalContacts.length
        const cols = getVisibleDirectoryColumns(tabKind, hiddenColumns)
        return <TabsContent key={tabKind} value={tabKind} className="mt-0">
          <div className="overflow-auto rounded-lg border"><table className="w-full whitespace-nowrap text-left text-sm"><thead className="bg-muted"><tr>{cols.map(column => <th className="p-3" key={column.key}>{columnLabel(column, tabKind)}</th>)}</tr></thead><tbody>
            {rows.map(c => <tr key={c.id} className="border-t">{cols.map(column => <td className="p-3" key={column.key}>{column.key === 'actions' ? <Button variant="outline" size="sm" disabled={busy} onClick={() => { setError(''); setFormOpen(true); setEditing(c.id); setDraft({ name_kana: c.name_kana || '', employee_number: c.employee_number || '', employee_category: c.employee_category || '', primary_department: c.primary_department || '', name: c.name, email: c.email, company_name: c.company_name, kind: c.kind }) }}>{t('編集', 'Edit')}</Button> : column.key === 'membership' ? !membershipReady ? t('移行前', 'Pre-migration') : people.find(p => p.email === c.email)?.status === 'active' ? t('参加中', 'Active') : people.find(p => p.email === c.email)?.status === 'suspended' ? t('停止中', 'Suspended') : t('未参加', 'Not Joined') : c[column.key] || '—'}</td>)}</tr>)}
            {!rows.length && <tr><td colSpan={cols.length} className="p-6 text-center text-muted-foreground">{totalForTab ? t('条件に一致する連絡先がありません。', 'No matching contacts found.') : tabKind === 'internal' ? t('社内の連絡先はまだ登録されていません。', 'No internal contacts have been added yet.') : t('社外の連絡先はまだ登録されていません。', 'No external contacts have been added yet.')}</td></tr>}
          </tbody></table></div>
        </TabsContent>
      })}
    </Tabs>
  </div>
}
