import React, { useState, useRef, useEffect } from 'react'

// ─── ContextMenu ──────────────────────────────────────────────────────────────

interface ContextMenuProps {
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
  // Clamp to viewport so the menu doesn't overflow off-screen
  const [pos, setPos] = useState({ left: x, top: y })
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!menuRef.current) return
    const { offsetWidth, offsetHeight } = menuRef.current
    const left = Math.min(x, window.innerWidth - offsetWidth - 8)
    const top = Math.min(y, window.innerHeight - offsetHeight - 8)
    setPos({ left, top })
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
  if (onInsertSeparatorAbove) menuItems.push({ label: '区切り行を上に挿入', onClick: onInsertSeparatorAbove, disabled: false })
  if (onInsertSeparatorBelow) menuItems.push({ label: '区切り行を下に挿入', onClick: onInsertSeparatorBelow, disabled: false, dividerAfter: true })

  if (hasRowClipboard) {
    // When row clipboard is active, show paste-insert options at the top
    const pasteLabel = rowClipboardMode === 'cut' ? '切り取った行を' : 'コピーした行を'
    menuItems.push(
      { label: `${pasteLabel}上に挿入`, onClick: onPasteAbove, disabled: !canEdit },
      { label: `${pasteLabel}下に挿入`, onClick: onPasteBelow, disabled: !canEdit, dividerAfter: true },
    )
  }

  menuItems.push(
    { label: '行を上に挿入', onClick: onInsertAbove, disabled: !canEdit },
    { label: '行を下に挿入', onClick: onInsertBelow, disabled: !canEdit },
    { label: 'コピー', shortcut: 'Ctrl+C', onClick: onCopy, disabled: !canEdit },
    { label: '切り取り', shortcut: 'Ctrl+X', onClick: onCut, disabled: !canEdit },
    { label: '貼り付け', shortcut: 'Ctrl+V', onClick: onPaste, disabled: false },
    { label: '内容をクリア', shortcut: 'Delete', onClick: onDelete, disabled: !canEdit },
    { label: '行を削除', onClick: onDeleteRow ?? onDelete, disabled: !canEdit || !onDeleteRow, dividerBefore: true },
  )
  if (onOpenAppearance) menuItems.push({
    label: appearanceTargetCount && appearanceTargetCount > 1 ? `表示設定（${appearanceTargetCount}件）` : '表示設定',
    onClick: onOpenAppearance,
    disabled: false,
    dividerBefore: true,
  })

  return (
    <div
      ref={menuRef}
      className="fixed z-50 bg-popover text-popover-foreground border border-border rounded shadow-lg py-1 min-w-[180px]"
      style={{ left: pos.left, top: pos.top }}
      // Prevent the document click handler from firing immediately for this element
      onClick={(e) => e.stopPropagation()}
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
    </div>
  )
}

// ─── EmptyRowContextMenu ─────────────────────────────────────────────────────

export function EmptyRowContextMenu({ x, y, rowIndex, onAddTask, onPaste }: {
  x: number; y: number; rowIndex: number
  onAddTask: (rowIndex: number) => void
  onPaste: (rowIndex: number) => void
}) {
  // Clamp to viewport so the menu does not overflow off-screen
  const [pos, setPos] = useState({ left: x, top: y })
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!menuRef.current) return
    const { offsetWidth, offsetHeight } = menuRef.current
    const left = Math.min(x, window.innerWidth - offsetWidth - 8)
    const top = Math.min(y, window.innerHeight - offsetHeight - 8)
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
        タスクを追加
      </button>
      <button
        onClick={() => onPaste(rowIndex)}
        className="w-full flex items-center justify-between px-3 py-1.5 text-xs text-left text-popover-foreground hover:bg-accent hover:text-accent-foreground cursor-pointer"
      >
        <span>貼り付け</span>
        <span className="ml-4 text-muted-foreground">Ctrl+V</span>
      </button>
    </div>
  )
}

