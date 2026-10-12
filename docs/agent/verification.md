# 変更に応じた検証

ルートで実行。関連する行だけ選択し、失敗・追加変更がなければ同じ検証を繰り返さない。

| 変更 | 検証 |
|---|---|
| ドキュメントのみ | 対象diff・リンク先・索引名・`git diff --check -- AGENTS.md docs/agent/`。アプリのbuildやDB操作は不要 |
| TS/TSX・API・型 | 対象Lint＋型検査。業務ロジック変更は下表の単体テストも実行 |
| ガント／表の入力・表示 | 上記＋画面でIME確定、Enter/Tab/Escape、選択、貼付、Undo/Redo、保存・再取得を変更箇所に絞って確認 |
| 権限・閲覧範囲 | `taskResponsibility`単体＋関係するSQL検証。許可・拒否の両方を該当ロールで確認 |
| DB・RPC・RLS | 接続先・適用済み移行・テスト前提を確認後、対応SQLを実行。共有DBへの適用は別途明示承認を得る |
| 依存・Next設定・ルーティング | 型検査・関連Lint・`npm run build`＋対象画面／経路 |

## コマンド

- 単体全体：`npm test`（Node標準ランナー、SQLは含まない）。TypeScript直接実行に対応したNodeを使用。確認環境は [current-state](current-state.md)。
- 単体個別：`node --test tests/taskHierarchy.test.ts`（下表の名前へ置換）。
- 対象Lint：`npx eslint src/components/sheet/TaskSheet.tsx`。全体は `npm run lint`。
- 型検査：`npx tsc --noEmit --incremental false`（検証でtsbuildinfoを更新しない）。
- 開発画面：`npm run dev`。`predev`が`.next`を削除するので、稼働中サーバーと重複起動しない。

| 領域 | `tests/`内の単体テスト | SQLテスト（必要時） |
|---|---|---|
| 階層・WBS | `taskHierarchy.test.ts` | `taskHierarchy.sql` |
| 折りたたみ | `collapsedTasks.test.ts` | — |
| 担当・追加閲覧 | `taskResponsibility.test.ts` | `phaseAssignees.sql`（016後）、`vendorViewScope.sql`（021後） |
| 招待・メンバー | `memberInvite.test.ts` | `memberInvites.sql`（017後）、`memberMutations.sql` |
| 報告比較 | `reportComparison.test.ts` | — |
| 個人用一覧整理 | `dashboardOrganization.test.ts` | — |
| プロジェクト削除 | — | `deleteProject.sql`（019後） |

SQLは自動接続コマンド未整備。各ファイルのfixture／権限条件を読み、検証用DBを優先する。BEGIN〜ROLLBACK全体を実行し、失敗時も同一セッションでROLLBACKを確認する。本番への移行一括適用を検証の代わりにしない。
報告には実行コマンド・成功／失敗・未実行と理由を残す。単体成功を画面・実DBの確認済みと扱わない。
