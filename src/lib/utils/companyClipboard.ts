export function companyPasteValues(text: string, selectedRows: number): string[] {
  const rows = text.replace(/\r\n?/g, '\n').split('\n')
  if (rows.length > 1 && rows.at(-1) === '') rows.pop()
  if (rows.some(row => row.includes('\t'))) throw new Error('会社の列だけをコピーして貼り付けてください。')
  if (rows.length === 1 && selectedRows > 1) return Array.from({ length: selectedRows }, () => rows[0])
  return rows
}
