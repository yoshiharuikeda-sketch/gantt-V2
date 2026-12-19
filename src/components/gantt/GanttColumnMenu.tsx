'use client'

import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react'
import { ContextMenu } from '@base-ui/react/context-menu'
import { Menu as MenuPrimitive } from '@base-ui/react/menu'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { CheckboxBox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenuContent } from '@/components/ui/dropdown-menu'
import { useBarAppearanceStore } from '@/store/barAppearanceStore'
import { useProjectStore } from '@/store/projectStore'
import { useUiStore } from '@/store/uiStore'
import { useT } from '@/components/i18n/LocaleController'
import { DEFAULT_BAR_PREFERENCES } from '@/lib/utils/barAppearance'
import {
  MAX_CUSTOM_COLUMNS,
  MAX_CUSTOM_COLUMN_NAME_LENGTH,
  addCustomColumn,
  removeCustomColumn,
  renameCustomColumn,
  type CustomColumnDefinition,
} from '@/lib/utils/customColumns'
import type { CustomGanttColKey, GanttColKey } from '@/types'
import {
  COLUMN_MENU_DEFINITIONS,
  parseStoredColumnPreferences,
  reconcileVisibleCustomColumns,
  toggleVisibleColumn,
} from '@/lib/utils/columnPreferences'

const STORAGE_KEYS = {
  gantt: 'gantt-visible-columns',
  sheet: 'sheet-visible-columns',
} as const

type DialogMode =
  | { kind: 'add' }
  | { kind: 'rename'; col: CustomColumnDefinition }
  | { kind: 'delete'; col: CustomColumnDefinition }
  | null

export function GanttColumnMenu({
  disabled,
  scope = 'gantt',
  children,
}: {
  disabled: boolean
  scope?: 'gantt' | 'sheet'
  children: ReactElement
}) {
  const t = useT()
  const storageKey = STORAGE_KEYS[scope]
  const columns = useUiStore(s => (scope === 'sheet' ? s.sheetColumns : s.ganttColumns))
  const knownCustomKeys = useUiStore(s => (scope === 'sheet' ? s.sheetKnownCustomKeys : s.ganttKnownCustomKeys))
  const showWbs = useUiStore(s => (scope === 'sheet' ? s.showSheetWbs : s.showGanttWbs))

  const projectId = useProjectStore(s => s.currentProject?.id ?? null)
  const permissions = useProjectStore(s => s.permissions)
  const preferences = useBarAppearanceStore(s => (projectId ? s.preferences[projectId] ?? DEFAULT_BAR_PREFERENCES : DEFAULT_BAR_PREFERENCES))
  const appearanceStatus = useBarAppearanceStore(s => (projectId ? s.status[projectId] : undefined))
  const saveAppearance = useBarAppearanceStore(s => s.save)
  const customColumns = useMemo(() => preferences.customColumns ?? [], [preferences.customColumns])
  const canManageCustomColumns = !disabled
    && !!projectId
    && !!appearanceStatus
    && !appearanceStatus.loading
    && !appearanceStatus.error
    && (permissions?.role === 'owner' || permissions?.role === 'editor')

  const [menuOpen, setMenuOpen] = useState(false)
  const [dialog, setDialog] = useState<DialogMode>(null)
  const [draftName, setDraftName] = useState('')
  const [dialogError, setDialogError] = useState<string | null>(null)
  const [savingDialog, setSavingDialog] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    try {
      const parsed = parseStoredColumnPreferences(localStorage.getItem(storageKey), scope === 'gantt')
      if (!parsed) return
      const state = useUiStore.getState()
      if (scope === 'sheet') {
        state.setSheetColumns(parsed.columns, false, parsed.knownCustomKeys)
        state.setShowSheetWbs(parsed.showWbs, false)
      } else {
        state.setGanttColumns(parsed.columns, false, parsed.knownCustomKeys)
        state.setShowGanttWbs(parsed.showWbs, false)
      }
      if (parsed.needsMigration) {
        localStorage.setItem(storageKey, JSON.stringify({
          columns: parsed.columns,
          showWbs: parsed.showWbs,
          aligned: true,
          durationAligned: true,
          durationSingleAligned: true,
          knownCustomKeys: parsed.knownCustomKeys,
        }))
      }
    } catch { /* Keep defaults when storage is unavailable or invalid. */ }
  }, [scope, storageKey])

  useEffect(() => {
    if (!projectId || !appearanceStatus || appearanceStatus.loading) return
    const reconciled = reconcileVisibleCustomColumns(columns, customColumns, knownCustomKeys)
    if (!reconciled.changed) return
    const state = useUiStore.getState()
    if (scope === 'sheet') state.setSheetColumns(reconciled.columns, false, reconciled.knownCustomKeys)
    else state.setGanttColumns(reconciled.columns, false, reconciled.knownCustomKeys)
  }, [projectId, appearanceStatus, columns, customColumns, knownCustomKeys, scope])

  function update(nextColumns: GanttColKey[], nextWbs: boolean, nextKnownKeys: CustomGanttColKey[] = knownCustomKeys) {
    const state = useUiStore.getState()
    if (scope === 'sheet') {
      state.setSheetColumns(nextColumns, undefined, nextKnownKeys)
      state.setShowSheetWbs(nextWbs)
    } else {
      state.setGanttColumns(nextColumns, undefined, nextKnownKeys)
      state.setShowGanttWbs(nextWbs)
    }
    try {
      localStorage.setItem(storageKey, JSON.stringify({
        columns: nextColumns,
        showWbs: nextWbs,
        aligned: true,
        durationAligned: true,
        durationSingleAligned: true,
        knownCustomKeys: nextKnownKeys,
      }))
    } catch { /* The current session still reflects the selection. */ }
  }

  function openAddDialog() {
    setMenuOpen(false)
    setDraftName('')
    setDialogError(null)
    setDialog({ kind: 'add' })
  }

  function openRenameDialog(col: CustomColumnDefinition) {
    setMenuOpen(false)
    setDraftName(col.name)
    setDialogError(null)
    setDialog({ kind: 'rename', col })
  }

  function openDeleteDialog(col: CustomColumnDefinition) {
    setMenuOpen(false)
    setDialogError(null)
    setDialog({ kind: 'delete', col })
  }

  async function submitDialog() {
    if (!projectId || !dialog || savingDialog) return
    setDialogError(null)
    const latest = useBarAppearanceStore.getState().preferences[projectId] ?? DEFAULT_BAR_PREFERENCES
    const currentCustom = latest.customColumns ?? []
    let nextCustom: CustomColumnDefinition[]
    try {
      if (dialog.kind === 'add') nextCustom = addCustomColumn(currentCustom, draftName)
      else if (dialog.kind === 'rename') nextCustom = renameCustomColumn(currentCustom, dialog.col.key, draftName)
      else nextCustom = removeCustomColumn(currentCustom, dialog.col.key)
    } catch (error) {
      setDialogError(error instanceof Error ? error.message : t('列名を確認してください。', 'Please check the column name.'))
      return
    }
    setSavingDialog(true)
    const ok = await saveAppearance(projectId, { ...latest, customColumns: nextCustom })
    setSavingDialog(false)
    if (!ok) {
      setDialogError(t('列設定を保存できませんでした。再度お試しください。', 'Failed to save column settings. Please try again.'))
      return
    }
    setDialog(null)
  }

  return <>
    <ContextMenu.Root open={menuOpen} onOpenChange={setMenuOpen}>
      <ContextMenu.Trigger render={children} aria-label={t('表示列の設定（右クリック）', 'Column visibility settings (right-click)')} />
      <DropdownMenuContent className="min-w-56 p-1.5">
        <div className="px-2 py-1 text-xs font-semibold text-muted-foreground">{t('表示列', 'Visible columns')}</div>
        <ColumnCheckboxItem checked={showWbs} disabled={disabled} onCheckedChange={checked => update(columns, checked)}>
          {t('WBS（行番号）', 'WBS (Row #)')}
        </ColumnCheckboxItem>
        {COLUMN_MENU_DEFINITIONS.map(col => (
          <ColumnCheckboxItem
            key={col.key}
            checked={columns.includes(col.key)}
            disabled={disabled || col.key === 'name'}
            onCheckedChange={checked => update(toggleVisibleColumn(columns, col.key, checked), showWbs)}
          >
            {t(col.ja, col.en)}
          </ColumnCheckboxItem>
        ))}
        {(customColumns.length > 0 || canManageCustomColumns) && (
          <>
            <div className="my-1 border-t border-border" />
            <div className="px-2 py-1 text-xs font-semibold text-muted-foreground">
              {t(`任意列（最大${MAX_CUSTOM_COLUMNS}つ）`, `Custom columns (max ${MAX_CUSTOM_COLUMNS})`)}
            </div>
            {customColumns.map(col => (
              <div key={col.key} className="flex items-center gap-1 pr-1">
                <div className="min-w-0 flex-1">
                  <ColumnCheckboxItem
                    checked={columns.includes(col.key)}
                    disabled={disabled}
                    onCheckedChange={checked => update(toggleVisibleColumn(columns, col.key, checked), showWbs)}
                  >
                    {col.name}
                  </ColumnCheckboxItem>
                </div>
                {canManageCustomColumns && (
                  <>
                    <button
                      type="button"
                      aria-label={t(`${col.name}の名前を変更`, `Rename ${col.name}`)}
                      title={t('列名を変更', 'Rename column')}
                      onClick={e => { e.stopPropagation(); openRenameDialog(col) }}
                      className="inline-flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                    >
                      <Pencil className="size-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={t(`${col.name}を削除`, `Delete ${col.name}`)}
                      title={t('列を削除', 'Delete column')}
                      onClick={e => { e.stopPropagation(); openDeleteDialog(col) }}
                      className="inline-flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                    </button>
                  </>
                )}
              </div>
            ))}
            {canManageCustomColumns && (
              <button
                type="button"
                disabled={customColumns.length >= MAX_CUSTOM_COLUMNS}
                onClick={openAddDialog}
                className="mt-0.5 flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-sm text-indigo-600 hover:bg-accent disabled:cursor-not-allowed disabled:text-muted-foreground disabled:opacity-60"
              >
                <Plus className="size-4 shrink-0" aria-hidden="true" />
                <span>
                  {customColumns.length >= MAX_CUSTOM_COLUMNS
                    ? t(`最大${MAX_CUSTOM_COLUMNS}列まで追加済み`, `Max ${MAX_CUSTOM_COLUMNS} columns added`)
                    : t(`列を追加（${customColumns.length}/${MAX_CUSTOM_COLUMNS}）`, `Add column (${customColumns.length}/${MAX_CUSTOM_COLUMNS})`)}
                </span>
              </button>
            )}
          </>
        )}
      </DropdownMenuContent>
    </ContextMenu.Root>

    <Dialog open={dialog !== null} onOpenChange={open => { if (!open && !savingDialog) setDialog(null) }}>
      <DialogContent className="max-w-sm">
        <DialogTitle>
          {dialog?.kind === 'add'
            ? t('任意列を追加', 'Add Custom Column')
            : dialog?.kind === 'rename'
              ? t('列名を変更', 'Rename Custom Column')
              : t('任意列を削除', 'Delete Custom Column')}
        </DialogTitle>
        <DialogDescription>
          {dialog?.kind === 'delete'
            ? t(`列「${dialog.col.name}」を削除しますか？`, `Delete column "${dialog.col.name}"?`)
            : t(`タスクパネルとシートビューに表示する任意の名前（${MAX_CUSTOM_COLUMN_NAME_LENGTH}文字以内）を設定します。`, `Enter a custom column name (up to ${MAX_CUSTOM_COLUMN_NAME_LENGTH} characters) for both Gantt and Sheet views.`)}
        </DialogDescription>
        {(dialog?.kind === 'add' || dialog?.kind === 'rename') && (
          <input
            ref={inputRef}
            autoFocus
            type="text"
            maxLength={MAX_CUSTOM_COLUMN_NAME_LENGTH}
            value={draftName}
            placeholder={t('例：図番、発注番号、メモ', 'e.g. Drawing No., Memo')}
            onChange={e => setDraftName(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault()
                void submitDialog()
              }
            }}
            className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500"
          />
        )}
        {dialogError && <p className="text-xs text-destructive" role="alert">{dialogError}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="outline" size="sm" disabled={savingDialog} onClick={() => setDialog(null)}>
            {t('キャンセル', 'Cancel')}
          </Button>
          <Button
            type="button"
            variant={dialog?.kind === 'delete' ? 'destructive' : 'default'}
            size="sm"
            disabled={savingDialog}
            onClick={() => void submitDialog()}
          >
            {dialog?.kind === 'add'
              ? t('追加', 'Add')
              : dialog?.kind === 'rename'
                ? t('保存', 'Save')
                : t('削除', 'Delete')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  </>
}

function ColumnCheckboxItem({
  checked,
  disabled,
  onCheckedChange,
  children,
}: {
  checked: boolean
  disabled: boolean
  onCheckedChange: (checked: boolean) => void
  children: string
}) {
  return (
    <MenuPrimitive.CheckboxItem
      checked={checked}
      disabled={disabled}
      closeOnClick={false}
      onCheckedChange={onCheckedChange}
      className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50"
    >
      <CheckboxBox checked={checked} />
      <span className="truncate">{children}</span>
    </MenuPrimitive.CheckboxItem>
  )
}
