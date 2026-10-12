'use client'

import { useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { datedNewParents } from '@/lib/utils/taskDates'
import type { Task } from '@/types'

const KEY = 'gantt-skip-parent-date-confirmation'
export async function confirmParentDates(tasks: Task[], parentIds: string[]): Promise<boolean> {
  const parents = datedNewParents(tasks, parentIds)
  if (!parents.length) return true
  try { if (localStorage.getItem(KEY) === 'true') return true } catch { /* Show confirmation. */ }
  return new Promise(resolve => {
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    function finish(accepted: boolean, skip = false) {
      if (accepted && skip) {
        try { localStorage.setItem(KEY, 'true') } catch { /* Keep showing confirmation. */ }
      }
      resolve(accepted)
      setTimeout(() => { root.unmount(); host.remove() }, 0)
    }
    function Confirmation() {
      const [skip, setSkip] = useState(false)
      return <Dialog open onOpenChange={open => { if (!open) finish(false) }}>
        <DialogContent>
          <DialogHeader><DialogTitle>親タスクの日付を自動集計に変更しますか？</DialogTitle></DialogHeader>
          <p className="text-sm">「{parents.map(t => t.name || '名称未設定').join('」「')}」に入力済みの開始日・終了日はクリアされ、下位タスクの最も早い開始日と最も遅い終了日から再計算されます。下位タスクに日付がない場合は空欄になります。</p>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={skip} onChange={e => setSkip(e.target.checked)} />今後この確認を表示しない</label>
          <DialogFooter><Button variant="outline" onClick={() => finish(false)}>キャンセル</Button><Button onClick={() => finish(true, skip)}>変更する</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    }
    root.render(<Confirmation />)
  })
}
