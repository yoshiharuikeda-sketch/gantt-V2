'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useT } from '@/components/i18n/LocaleController'
import { maxShortcutBytes, shortcutPath } from '@/lib/utils/projectShortcut'

export function ShortcutOpen() {
  const input = useRef<HTMLInputElement>(null)
  const [failed, setFailed] = useState(false)
  const router = useRouter()
  const t = useT()

  async function open(files: FileList | null) {
    if (!files?.length) return
    const file = files[0]
    setFailed(false)
    try {
      if (files.length !== 1 || !/\.gantt$/i.test(file.name) || file.size > maxShortcutBytes) throw new Error()
      router.push(shortcutPath(await file.text()))
    } catch {
      setFailed(true)
    }
  }

  return (
    <div>
      <input hidden ref={input} type="file" accept=".gantt" onChange={event => {
        void open(event.target.files)
        event.target.value = ''
      }} />
      <button type="button" className="rounded-md border border-dashed px-3 py-2 text-sm hover:border-indigo-500"
        onClick={() => input.current?.click()}
        onDragOver={event => event.preventDefault()}
        onDrop={event => { event.preventDefault(); void open(event.dataTransfer.files) }}>
        {t('.gantt を開く・ここにドロップ', 'Open or drop a .gantt file')}
      </button>
      {failed && <p role="alert" className="text-sm text-red-600">{t('有効な .gantt ファイルを1件選択してください。', 'Choose one valid .gantt file.')}</p>}
    </div>
  )
}
