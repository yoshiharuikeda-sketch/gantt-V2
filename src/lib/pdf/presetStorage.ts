import { readPdfPresets, type PdfPreset } from './exportSettings'

export function loadPdfPresets(key: string): PdfPreset[] {
  try { return readPdfPresets(JSON.parse(localStorage.getItem(key) ?? '[]')) }
  catch { return [] }
}
export function savePdfPresets(key: string, presets: PdfPreset[]) {
  if (presets.length > 10) throw new Error('設定は10件まで保存できます。不要な設定を削除してください。')
  try { localStorage.setItem(key, JSON.stringify(presets)) }
  catch { throw new Error('設定を保存できませんでした。ブラウザの保存領域を確認してください。') }
}
