import { getLayoutViewport, toLayoutPixels } from '@/lib/utils/appZoom'
import React, { useState, useRef, useEffect } from 'react'
import { useT } from '@/components/i18n/LocaleController'

// ─── ContextMenu ──────────────────────────────────────────────────────────────

interface ContextMenuProps {
  insertRows?: boolean
  allowSeparators?: boolean
  sideTask?: boolean
  onToggleSideTask?: () => void
  onOpenMaterials?: () => void
  onOpenTaskReview?: () => void
  onAddChild?: () => void
  cellFormatting?: React.ReactNode
  onClose: () => void
  onOpenAppearance?: () => void
  appearanceTargetCount?: number
  onInsertSeparatorAbove?: () => void
  onInsertSeparatorBelow?: () => void
  x: number
  y: number
  canEdit: boolean
  hasRowClipboard: boolean
  rowClipboardMode: 'copy' | 'cut' | null
  onInsertAbove: () => void
  onInsertBelow: () => void
  onCopy: () => void
  onCut: () => void
  onPaste: () => void
  onPasteAbove: () => void
  onPasteBelow: () => void
  onDelete: () => void
  onDeleteRow?: () => void
}

export function ContextMenu({
  insertRows = true,
  allowSeparators = true,
  sideTask,
  onToggleSideTask,
  onOpenMaterials,
  onOpenTaskReview,
  onAddChild,
  cellFormatting,
  onClose,
  onOpenAppearance,
  appearanceTargetCount,
  onInsertSeparatorAbove,
  onInsertSeparatorBelow,
  x,
  y,
  canEdit,
  hasRowClipboard,
  rowClipboardMode,
  onInsertAbove,
  onInsertBelow,
  onCopy,
  onCut,
  onPaste,
  onPasteAbove,
  onPasteBelow,
  onDelete,
  onDeleteRow,
}: ContextMenuProps) {
  const t = useT()
  const modKey = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? 'Cmd' : 'Ctrl'
  const [showRowInsertion, setShowRowInsertion] = useState(insertRows)
  useEffect(() => {
    const isMac = /Mac|iPhone|iPad/.test(navigator.platform)
    const update = (event: KeyboardEvent) => setShowRowInsertion(!(isMac ? event.metaKey : event.ctrlKey))
    const reset = () => setShowRowInsertion(true)
    window.addEventListener('keydown', update, true)
    window.addEventListener('keyup', update, true)
    window.addEventListener('blur', reset)
    return () => {
      window.removeEventListener('keydown', update, true)
      window.removeEventListener('keyup', update, true)
      window.removeEventListener('blur', reset)
    }
  }, [])
  // Clamp to viewport so the menu doesn't overflow off-screen
  const [pos, setPos] = useState({ left: x, top: y })
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const menu = menuRef.current
    if (!menu) return
    const place = () => {
      const { offsetWidth, offsetHeight } = menu
      const left = Math.max(8, Math.min(toLayoutPixels(x), getLayoutViewport().width - offsetWidth - 8))
      const top = Math.max(8, Math.min(toLayoutPixels(y), getLayoutViewport().height - offsetHeight - 8))
      setPos(previous => previous.left === left && previous.top === top ? previous : { left, top })
    }
    place()
    menu.focus({ preventScroll: true })
    const observer = new ResizeObserver(place)
    observer.observe(menu)
    window.addEventListener('resize', place)
    return () => { observer.disconnect(); window.removeEventListener('resize', place) }
  }, [x, y])

  type MenuItem = {
    label: string
    shortcut?: string
    onClick: () => void
    disabled: boolean
    dividerAfter?: boolean
    dividerBefore?: boolean
  }

  const menuItems: MenuItem[] = []
  if (onToggleSideTask) menuItems.push({
    label: sideTask ? t('通常タスクにする', 'Make regular task') : t('サイドタスクにする', 'Make side task'),
    onClick: onToggleSideTask, disabled: !canEdit, dividerAfter: true,
  })
  if (onOpenTaskReview) menuItems.push({ label: t('フォローアップ', 'Follow-up'), onClick: onOpenTaskReview, disabled: false, dividerAfter: true })
  if (onOpenMaterials) menuItems.push({ label: t('関連資料', 'Related materials'), onClick: onOpenMaterials, disabled: false, dividerAfter: true })
  if (onAddChild) menuItems.push({ label: t('サブタスクを追加', 'Add subtask'), onClick: onAddChild, disabled: false, dividerAfter: true })
  if (showRowInsertion || !allowSeparators) {
    menuItems.push(
      { label: t('行を上に挿入', 'Insert row above'), shortcut: `${modKey}+Shift+Enter`, onClick: onInsertAbove, disabled: !canEdit },
      { label: t('行を下に挿入', 'Insert row below'), shortcut: `${modKey}+Enter`, onClick: onInsertBelow, disabled: !canEdit, dividerAfter: true },
    )
  } else {
    if (onInsertSeparatorAbove) menuItems.push({ label: t('区切り行を上に挿入', 'Insert separator above'), onClick: onInsertSeparatorAbove, disabled: false })
    if (onInsertSeparatorBelow) menuItems.push({ label: t('区切り行を下に挿入', 'Insert separator below'), onClick: onInsertSeparatorBelow, disabled: false, dividerAfter: true })
  }

  if (hasRowClipboard) {
    // When row clipboard is active, show paste-insert options at the top
    menuItems.push(
      {
        label: rowClipboardMode === 'cut' ? t('切り取った行を上に挿入', 'Insert cut row above') : t('コピーした行を上に挿入', 'Insert copied row above'),
        onClick: onPasteAbove,
        disabled: !canEdit,
      },
      {
        label: rowClipboardMode === 'cut' ? t('切り取った行を下に挿入', 'Insert cut row below') : t('コピーした行を下に挿入', 'Insert copied row below'),
        onClick: onPasteBelow,
        disabled: !canEdit,
        dividerAfter: true,
      },
    )
  }

  menuItems.push(
    { label: t('コピー', 'Copy'), shortcut: 'Ctrl+C', onClick: onCopy, disabled: !canEdit },
    { label: t('切り取り', 'Cut'), shortcut: 'Ctrl+X', onClick: onCut, disabled: !canEdit },
    { label: t('貼り付け', 'Paste'), shortcut: 'Ctrl+V', onClick: onPaste, disabled: false },
    { label: t('行を削除', 'Delete row'), onClick: onDeleteRow ?? onDelete, disabled: !canEdit || !onDeleteRow, dividerBefore: true },
  )
  if (onOpenAppearance) menuItems.push({
    label: appearanceTargetCount && appearanceTargetCount > 1 ? t(`チャート表示設定（${appearanceTargetCount}件）`, `Chart appearance (${appearanceTargetCount})`) : t('チャート表示設定', 'Chart appearance'),
    onClick: onOpenAppearance,
    disabled: false,
    dividerBefore: true,
  })

  return (
    <div
      ref={menuRef}
      data-task-context-menu
      tabIndex={-1}
      onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); onClose() } }}
      className="fixed z-50 bg-popover text-popover-foreground border border-border rounded shadow-lg py-1 min-w-[180px] max-h-[calc(calc(var(--app-vh)*100)-16px)] overflow-y-auto outline-none"
      style={{ left: pos.left, top: pos.top }}
      // Prevent the document click handler from firing immediately for this element
      onClick={(e) => e.stopPropagation()}
      onMouseDown={event => event.stopPropagation()}
    >
      {menuItems.map((item, i) => (
        <React.Fragment key={i}>
          {item.dividerBefore && (
            <div className="border-t border-border my-1" />
          )}
          <button
            disabled={item.disabled}
            onClick={item.onClick}
            className={[
              'w-full flex items-center justify-between px-3 py-1.5 text-xs text-left',
              item.disabled
                ? 'text-muted-foreground opacity-40 cursor-not-allowed'
                : 'text-popover-foreground hover:bg-accent hover:text-accent-foreground cursor-pointer',
            ].join(' ')}
          >
            <span>{item.label}</span>
            {item.shortcut && (
              <span className="ml-4 text-muted-foreground">{item.shortcut}</span>
            )}
          </button>
          {item.dividerAfter && (
            <div className="border-t border-border my-1" />
          )}
        </React.Fragment>
      ))}
      {cellFormatting}
    </div>
  )
}

// ─── EmptyRowContextMenu ─────────────────────────────────────────────────────

export function EmptyRowContextMenu({ x, y, rowIndex, onAddTask, onPaste }: {
  x: number; y: number; rowIndex: number
  onAddTask: (rowIndex: number) => void
  onPaste: (rowIndex: number) => void
}) {
  const t = useT()
  // Clamp to viewport so the menu does not overflow off-screen
  const [pos, setPos] = useState({ left: x, top: y })
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!menuRef.current) return
    const { offsetWidth, offsetHeight } = menuRef.current
    const left = Math.max(8, Math.min(toLayoutPixels(x), getLayoutViewport().width - offsetWidth - 8))
    const top = Math.max(8, Math.min(toLayoutPixels(y), getLayoutViewport().height - offsetHeight - 8))
    setPos({ left, top })
  }, [x, y])

  return (
    <div
      ref={menuRef}
      className="fixed z-50 bg-popover text-popover-foreground border border-border rounded shadow-lg py-1 min-w-[180px]"
      style={{ left: pos.left, top: pos.top }}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        onClick={() => onAddTask(rowIndex)}
        className="w-full flex items-center px-3 py-1.5 text-xs text-left text-popover-foreground hover:bg-accent hover:text-accent-foreground cursor-pointer"
      >
        {t('タスクを追加', 'Add task')}
      </button>
      <button
        onClick={() => onPaste(rowIndex)}
        className="w-full flex items-center justify-between px-3 py-1.5 text-xs text-left text-popover-foreground hover:bg-accent hover:text-accent-foreground cursor-pointer"
      >
        <span>{t('貼り付け', 'Paste')}</span>
        <span className="ml-4 text-muted-foreground">Ctrl+V</span>
      </button>
    </div>
  )
}

