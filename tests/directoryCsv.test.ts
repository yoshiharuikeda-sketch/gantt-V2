import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseCsv, mapCsvRow, normalizeDirectoryInput, mapTypedCsvRow, csvFieldsForKind, previewDirectoryCsv } from '../src/lib/utils/directoryCsv.ts'

test('CSV handles BOM, CRLF, quoted commas, escaped quotes and newlines', () => {
  assert.deepEqual(parseCsv('\uFEFF氏名,メール,会社\r\n"山田,太郎",a@example.com,"会社""A\n事業部"\r\n'), [['氏名', 'メール', '会社'], ['山田,太郎', 'a@example.com', '会社"A\n事業部']])
})
test('CSV rejects broken quoting, inconsistent columns and more than 1000 contacts', () => {
  for (const csv of ['a,b\n"未完,b', 'a,b\n"x"oops,b', 'a,b\nx', 'a,b\nx,"bad"quote']) assert.throws(() => parseCsv(csv))
  assert.throws(() => parseCsv('a,b\n' + 'a,b\n'.repeat(1001)))
})
test('mapping reuses existing column order and normalizes address and category', () => {
  assert.deepEqual(mapCsvRow(['会社A', ' A@EXAMPLE.COM ', '山田', '社内'], { name: 2, email: 1, company_name: 0, kind: 3 }), { name: '山田', email: 'a@example.com', company_name: '会社A', kind: 'internal' })
  assert.equal(mapCsvRow(['山田', 'a@example.com'], { name: 0, email: 1, company_name: -1, kind: -1 }).kind, 'external')
})
test('invalid required fields and unknown classifications do not silently import', () => {
  for (const value of [{ name: '', email: 'a@example.com', kind: 'external' }, { name: 'A', email: 'a@', kind: 'external' }, { name: 'A', email: 'a@example.com', kind: 'other' }]) assert.throws(() => normalizeDirectoryInput(value))
})

test('employee CSV imports kana, leading-zero employee numbers, category and primary department as text', () => {
  const rows = parseCsv('氏名,メール,名前（カナ）,職番,社員区分,所属１（主務）\n池田太郎,taro@example.com,イケダタロウ,00123,正社員,技術部')
  const contact = mapCsvRow(rows[1], { name: 0, email: 1, name_kana: 2, employee_number: 3, employee_category: 4, primary_department: 5 })
  assert.deepEqual(contact, { name: '池田太郎', email: 'taro@example.com', company_name: '', kind: 'external', name_kana: 'イケダタロウ', employee_number: '00123', employee_category: '正社員', primary_department: '技術部' })
})
test('unmapped employee fields are omitted to preserve previously saved values', () => {
  const contact = mapCsvRow(['氏名', 'a@example.com'], { name: 0, email: 1 })
  assert.equal('employee_number' in contact, false)
  assert.throws(() => normalizeDirectoryInput({ ...contact, employee_number: 123 }))
  assert.throws(() => normalizeDirectoryInput({ ...contact, name_kana: 'a'.repeat(201) }))
})

test('internal import sets internal category without a CSV kind column', () => {
  const contact = mapTypedCsvRow(['山田','a@example.com','00123'], { name: 0, email: 1, employee_number: 2 }, 'internal')
  assert.equal(contact.kind, 'internal')
  assert.equal(contact.employee_number, '00123')
})
test('vendor import exposes only contact fields and department, not employee classification', () => {
  assert.deepEqual(csvFieldsForKind('external'), ['name', 'email', 'company_name', 'primary_department'])
  const contact = mapTypedCsvRow(['山田','vendor@example.com','A社','設計部','正社員','00123'], { name: 0, email: 1, company_name: 2, primary_department: 3, employee_category: 4, employee_number: 5 }, 'external')
  assert.equal(contact.kind, 'external')
  assert.equal(contact.primary_department, '設計部')
  assert.equal('employee_number' in contact, false)
  assert.equal('employee_category' in contact, false)
})

test('preview isolates invalid and repeated emails, preserves their details and original line numbers', () => {
  const rows = previewDirectoryCsv([['氏名','メール'], ['先頭','A@example.com'], ['不備','invalid'], ['重複','a@example.com'], ['次','b@example.com']], { name: 0, email: 1 }, 'internal', ['b@example.com'])
  assert.deepEqual(rows.filter(row => row.error).map(row => row.line), [3, 4])
  assert.equal(rows[2].value?.name, '重複')
  assert.match(rows[1].error, /メール/)
  assert.deepEqual(rows.filter(row => !row.error).map(row => row.value?.email), ['a@example.com', 'b@example.com'])
  assert.equal(rows[3].duplicate, true)
})
