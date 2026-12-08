# 大きなUIの索引

2026-10-12の作業ツリーを基準とする。行番号は変わるため関数名で検索し、前後の必要範囲だけ読む。

```sh
rg -n 'commitEditWithValues|handleGridKeyDown' src/components/gantt/GanttLeftPanel.tsx
# 検索で得た行番号の前後だけをsed等で読む
```

## `src/components/gantt/GanttLeftPanel.tsx`

切り出し先（`src/components/gantt/left-panel/`）：`cellValues.ts`（日付・セル値の純粋関数）、`DatePickerButton.tsx`（日付UI）、`ContextMenu.tsx`（通常行／空行メニュー）。下表の同名定義は切り出し先で検索する。編集・選択・IME・保存制御は引き続き本体にある。

| 機能 | 検索する定義・識別子 |
|---|---|
| 表示値・日付変換 | `fmtDate`, `normalizeDateInput`, `getRawValue`, `getDisplayValue` |
| 列幅・保存 | `loadColWidths`, `effectiveColWidths`, `handleColResizeMouseDown` |
| 行・日付UI | `TaskRow`, `DatePickerButton`, `EmptyRow` |
| 編集開始・権限 | `canEditTask`, `selectCell`, `openCell`, `vendorLockedPhaseIds` |
| IME・フォーカス | `handleHiddenInputCompositionStart/Update/End`, `handleHiddenInputChange`, `handleHiddenInputKeyDown`, `handleHiddenInputBlur` |
| 保存・日付・取消 | `commitEditWithValues`, `commitEdit`, `handleDatePickerCommit`, `cancelEdit`。保存直前の最新ストア権限確認あり |
| セル／行／WBS選択 | `handleRowSelect`, `handleTaskWbsClick`, `handleWbsMouseDown/Enter`, `handleCellMouseDown/Enter`, `selectionRange`, `effectiveSelectedIds` |
| セルのコピー・切取・貼付・消去 | `resolveSelectionRect`, `copyCellsToClipboard`, `handleCellCopy/Cut/Paste/Delete` |
| 行の貼付・クリア・削除 | `pasteRows`, `deleteSingleRow`, `deleteRow`, `deleteRowWithReorder`。`deleteSingleRow`はPATCHによる内容クリア、実削除は`deleteRowWithReorder` |
| 新規行・子タスク | `submitEmptyRow`, `cancelEmptyRow`, `insertRow`, `addChildTask`, `doPasteIntoEmpty` |
| キーボード・メニュー | `handleCellKeyDown`, `handleGridKeyDown`, `ContextMenu`, `EmptyRowContextMenu`, `handleContextMenu` |
| 階層・折りたたみ描画 | `displayedTaskIds`, `collapsedRows`, `buildWbsNumberMap`と末尾JSX |

スラッシュ表記は共通接頭辞を省略（例：`handleCellCopy/Cut` → `handleCellCopy`, `handleCellCut`）。
関連先：`gantt/GanttChart.tsx`（階層操作・表示列・Undo接続）、`PhaseAssigneeCell.tsx`（担当）、`task/TaskDetailModal.tsx`（詳細）、`store/uiStore.ts`（表示設定）。

## `src/components/sheet/TaskSheet.tsx`

| 機能 | 検索する定義・識別子 |
|---|---|
| セル描画・入力 | `EditableTextCell`, `EditableDateCell`, `EditableProgressCell`, `EditableStatusCell`, `makeEditKeyHandler` |
| 値・スタイル | `formatDate`, `rawValue`, `cellClass` |
| 選択・移動・編集 | `selectionRange`, `canEditTask`, `selectCell`, `selectEmptyCell`, `editCell`, `cancelCell`, `navigateCell` |
| 保存・消去・削除 | `commitCell`, `clearCell`, `deleteTaskById` |
| 新規行・貼付 | `EmptyRow`, `handleNewTask`, `handlePasteIntoEmpty` |
| キーボード・クリップボード | `handleTableKeyDown`, `writeClipboard`, `SheetContextMenu`。複数セル／行の操作分岐はキーハンドラ内 |
| 列・ソート・WBS・描画 | `columns`, `useReactTable`, `getSortedRowModel`, `wbsNumberMap`と末尾JSX |

両UIの共通依存：`hooks/useUndoRedo.ts`（プロジェクト共通履歴の購読）、`lib/taskMutationClient.ts`・`utils/taskEditSession.ts`（即時受理・直列保存・再試行）、`utils/editHistory.ts`（操作の集約）、`hooks/useProjectViewState.ts`（表示履歴）、`lib/utils/{taskResponsibility,taskHierarchy,taskTree}.ts`、task / projectストア、タスクAPI。表はさらに `hooks/usePermissions.ts`, `hooks/useVendorFilter.ts` を利用。
