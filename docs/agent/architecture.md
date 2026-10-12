# 構成と依存関係

パスはリポジトリルート基準。バージョン・開発状態は [current-state](current-state.md)、UI内部は [code-map](code-map.md) を参照。

| 領域 | 入口と依存先 |
|---|---|
| 画面・初期取得 | `src/app/(dashboard)/projects/[id]/page.tsx` → `lib/repositories/{project,task,snapshot}Repository.ts` → `components/project/ProjectView.tsx` |
| プロジェクトUI | `ProjectView` → `gantt/GanttChart.tsx` / `sheet/TaskSheet.tsx` / `snapshot/ReportView.tsx`。初期データ・ユーザー・権限をストアへ設定 |
| ガント | `GanttChart` → `GanttLeftPanel` / `GanttHeader` / `GanttBar` / `CollapsedPhaseBar`、`gantt/hooks/useGanttDrag.ts`。階層保存は `lib/taskHierarchyClient.ts` |
| 保存・報告 | `components/snapshot/` → `app/api/snapshots/` → `snapshotRepository`。`SavedSchedule.tsx` は保存JSONを描画する閲覧専用UI |
| 状態 | `src/store/` の task / project / ui / snapshot ストア。共通操作は `hooks/useUndoRedo.ts` |
| API・DB | `src/app/api/` → RepositoryまたはSupabase直接呼び出し → PostgreSQLのRLS／RPC。SQL定義は `supabase/migrations/` |
| 認証 | `src/proxy.ts`、`app/auth/`、`lib/supabase/{client,server,admin}.ts`。ブラウザ用・サーバー用・管理用クライアントを区別 |
| 共通型・UI | `src/types/{database,index,rbac}.ts`、`components/ui/`。Providerは `app/providers.tsx` |

## タスクの読み書き

- 初期取得はサーバー画面 → Repository。UI更新は主に `/api/tasks`、順序は `/api/tasks/reorder`、階層は `/api/tasks/hierarchy` を通る。
- `hooks/useRealtimeProject.ts` がRealtime通知をストアへ反映。vendor / limited_viewerはフォーカス時・30秒周期でも再取得し、閲覧範囲の変更を反映する。
- 編集では `version`、楽観更新・失敗時の復元、Undo/Redoとの整合を確認する。

## 権限を調べる順序

`types/rbac.ts`（画面全体）→ `lib/utils/taskResponsibility.ts`（タスク別）→ `hooks/useVendorFilter.ts`（表示）→ 対象API／Repository → 関連RLS／RPC。
追加閲覧は編集権限を増やさない。非表示祖先を持つvendorの編集可否は、`taskRepository.getTasks` が `vendor_task_access` RPCから付加する `access` も関係する。UI判定だけでDB権限を判断しない。
