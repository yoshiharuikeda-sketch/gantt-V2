# 構成と依存関係

パスはリポジトリルート基準。バージョン・開発状態は [current-state](current-state.md)、UI内部は [code-map](code-map.md) を参照。

| 領域 | 入口と依存先 |
|---|---|
| 画面・初期取得 | `src/app/(dashboard)/projects/[id]/page.tsx` → `lib/repositories/{project,task,snapshot}Repository.ts` → `components/project/ProjectView.tsx` |
| プロジェクトUI | `ProjectView` → `gantt/GanttChart.tsx` / `sheet/TaskSheet.tsx` / `snapshot/ReportView.tsx`。初期データ・ユーザー・権限をストアへ設定 |
| 工程表の切り替え | `Sidebar`は選択先へdocument navigationで再読み込み。dashboard layoutで所属プロジェクト一覧を取得して初期表示へ渡す。`projectsLoaded`で未取得と取得済み空配列を区別。ガント／シートはproject IDで再マウント |
| ガント | `GanttChart` → `GanttLeftPanel` / `GanttHeader` / `GanttBar` / `CollapsedPhaseBar`、`gantt/hooks/useGanttDrag.ts`。階層保存は `lib/taskHierarchyClient.ts` |
| ガント区切り行 | `ganttSeparators.ts`が表示タスクの前後に区切り行を挿入し、左右で共通の並びを使用。`GanttSeparatorRow`から線表示切替・削除。通常タスク・WBS・階層計算には含めない |
| 保存・報告 | `components/snapshot/` → `app/api/snapshots/` → `snapshotRepository`。`SavedSchedule.tsx` は保存JSONを描画する閲覧専用UI |
| PDF出力 | `components/pdf/PdfExportDialog.tsx` → `app/api/projects/[id]/pdf/route.ts` → `lib/pdf/`。現在／保存済み工程、期間・列・タスク・ロゴを選択。名前付き設定はユーザー・プロジェクト別のlocalStorageに最大10件 |
| 状態 | `src/store/` の task / project / ui / snapshot ストア。共通操作は `hooks/useUndoRedo.ts` |
| 画面テーマ | `Header`の`ThemeSelector` → `theme/ThemeController.tsx`。`lib/utils/theme.ts`の設定をブラウザのlocalStorageへ保存し、rootの`dark`クラスと`color-scheme`を切替。root layoutで初期描画前にも適用 |
| API・DB | `src/app/api/` → RepositoryまたはSupabase直接呼び出し → PostgreSQLのRLS／RPC。SQL定義は `supabase/migrations/` |
| 認証 | `src/proxy.ts`、`app/auth/`、`lib/supabase/{client,server,admin}.ts`。ブラウザ用・サーバー用・管理用クライアントを区別 |
| 共通型・UI | `src/types/{database,index,rbac}.ts`、`components/ui/`。Providerは `app/providers.tsx` |

## タスクの読み書き

- 子タスクを持つフェーズの進捗%は対象外。ガント・シート・PDFは「—」表示、詳細も入力不可とし、セル編集・貼付・消去はスキップする。Repositoryは進捗更新前に子タスクを照会して拒否する。既存のDB値は消去せず、子を持たなくなったタスクは通常の進捗入力へ戻る。

- 初期取得はサーバー画面 → Repository。UI更新は主に `/api/tasks`、順序は `/api/tasks/reorder`、階層は `/api/tasks/hierarchy` を通る。
- `hooks/useRealtimeProject.ts` がRealtime通知をストアへ反映。vendor / limited_viewerはフォーカス時・30秒周期でも再取得し、閲覧範囲の変更を反映する。
- 編集は`lib/taskMutationClient.ts` → `utils/taskEditSession.ts`へ集約。`taskRequest`の応答はローカル編集の受理（`X-Local-Edit: queued`）であり、DB保存完了ではない。画面は先に更新し、実リクエストを順に送信する。`EditSaveStatus`が保存中／未保存と再試行を表示する。失敗時は入力を保持して送信を止め、再試行時に権限付きGETで現在値と照合し、取り消し済みの中間状態を再送しない。
- 履歴は`utils/editHistory.ts`のプロジェクト別メモリに保持し、`useUndoRedo`は購読とキーボード操作を担当。1イベント内の非同期待機はローカル受理までなので、複数セル・行追加＋並替え・切取元の消去も1操作になる。ポインタ操作は押下〜解放でまとめる。Undo/Redoも画面を即時更新し、保存待ち中の操作を許可する。子孫の全行・担当・依存関係・階層／順序を復元し、日付の両端は同一PATCHで戻す。DELETEにも既知のversionを付ける。
- バー／休日／日付線／経過／行・期間の折りたたみ／区切りは`barAppearanceStore.save`から同じ履歴へ入る。表示設定のUndoは変更したキーだけを復元。表示倍率・列表示・WBS・列幅／パネル幅・期間プリセット・シートの並替えはUI履歴として扱い、DB保存しない。列・パネルのドラッグは解放時に1件記録する。選択・スクロール・フォーム入力中のネイティブUndoは対象外。
- 古い保存応答はメタデータだけを反映し、表示済みの後続編集を置き換えない。保存中のRealtimeは再取得を予約し、保存後に現行データを取得する。プロジェクトを移動しても履歴と待機保存を維持し、アカウント変更時は旧セッションを停止して履歴を分離する。履歴と未保存キューはページ再読み込みでは引き継がず、未保存時は離脱確認を出す。
- ガントの区切り行は`BarPreferences.separators`へプロジェクト共通でDB保存する表示設定（030適用後）。タスクIDの前／後へ追従し、アンカーが折りたたみ・権限・削除で表示されなければ区切り行も描画しない。タスク・保存バージョン・PDFには追加しない。
- ガントの月間は今日の3日前から36日間、週間は1日前から10日間。バーエリア幅を各日数で割って日幅を決め、表示開始日に合わせる。今日を20%へ固定しない。今日の前後が工程の期間外でも描画余白を追加。プリセット中の幅変更はResizeObserverで追従し、手動拡縮・全体表示で追従を解除する。全体表示は元の工程期間へ戻す。
- `TimelineViewportProvider`が横スクロール・幅変更を1フレーム単位で集約し、表示範囲をラベルへ渡す。`TaskBarLabel`はバーと表示範囲の交差部分に配置し、左／中央／右の設定を維持する。通常・線・グループ・折りたたみ内の長いバーで共通使用。バーの日付・幅・操作範囲は変更しない。
- 期間の折りたたみは`BarPreferences.foldedRanges`へプロジェクト共通でDB保存（030適用後）。`timelineAxis.ts`で実日付と圧縮座標を相互変換し、ヘッダー・罫線・バー・ドラッグで共用する。日／週／月の列を選択して右クリックで折りたたみ、12pxの`//`から個別／全件再表示する。重複・隣接期間は結合し、拡縮しても実日付の範囲を維持する。タスク日付は変更しない。保存済み工程・報告のヘッダーは`StaticGanttHeader`を使い、PDFを含め折りたたみを適用しない。

## PDF出力

- 設定画面は先頭に保存済み設定の選択と出力範囲を常時表示し、ヘッダー・ロゴ／表示・装飾／表示タスク／設定の保存・管理を要約付きで折りたたむ。入力DOMは維持し、出力元・タスク不一致や設定エラーは上部へ表示する。

- プレビューは初回表示と保存済み出力設定の選択時に自動生成する。個別の設定変更は「プレビューを更新」ボタンで手動反映し、更新前は既存プレビューを維持して設定未反映の案内を表示する。ダウンロードは現在の設定で生成する。

- ガントの今日線設定で日付線／進捗稲妻線を選択でき、PDFは出力設定の基準線から別途選択する。`delayDays.ts`で「今日 − delay_days」（暦日、今日の中央基準）を計算し、報告済みの末端行を結ぶ。`delay_days`は＋が遅延、−が前倒し、0が予定どおり、nullが未報告。未報告・区切り・子を持つフェーズ行は接続点に含めない。予定日と進捗率は変更しない。031で列・フェーズ更新ガード・ゲストRPC・保存版の記録を追加する（2026-12-06に共有DB適用済み。検証根拠はverification参照）。画面は折りたたみ期間の座標へ変換し、PDFは用紙範囲へクリップする。

- 工程表タイトル（120文字以内・任意）はPDF出力設定で入力し、名前付き設定とともにブラウザ保存する。PDF中央上部に表示し、未入力時はタイトルを表示しない。プロジェクト名はタイトルの有無にかかわらず左上に表示する。プロジェクト名・クライアント・工事番号の表示文字はPDF設定で上書き・空欄化でき、プロジェクトDBを変更しない。右上に会社ロゴ、その下に接頭辞なしの保存バージョン名を表示する。中央タイトルと左のプロジェクト名は同じ高さへ配置し、ヘッダーは82ptに収める。基本情報・プロジェクトDBのタイトルは使用しない。

- サーバーで認証・プロジェクト所属を確認し、現在のタスクは既存Repository／RLS経由で再取得する。保存済み工程はowner / editorのみ、プロジェクトIDとsnapshot IDを照合する。要求されたタスクが閲覧範囲外なら出力を拒否する。
- `pdf-lib` / `@pdf-lib/fontkit`でA4・A3横のPDFを生成。日本語フォントは`assets/fonts/NotoSansJP-Regular.ttf`を全文埋め込みする。サブセット化は日本語グリフの欠落があるため使用しない。Nextの出力トレース対象にフォントが含まれることを確認する。
- ロゴはブラウザでPNGへ縮小し、出力設定とともに保存・送信する。DBやStorageへのアップロード、設定の端末間同期は行わない。DB移行は不要。

## 権限を調べる順序

`types/rbac.ts`（画面全体）→ `lib/utils/taskResponsibility.ts`（タスク別）→ `hooks/useVendorFilter.ts`（表示）→ 対象API／Repository → 関連RLS／RPC。
追加閲覧は編集権限を増やさない。非表示祖先を持つvendorの編集可否は、`taskRepository.getTasks` が `vendor_task_access` RPCから付加する `access` も関係する。UI判定だけでDB権限を判断しない。

## プロジェクト内のベンダー会社

- 024未適用時もプロジェクト取得・工程表表示を維持する。会社一覧は別クエリで取得し、テーブル未作成（PGRST205 / 42P01）のみ会社機能を無効にする。その他のDBエラーを404として扱わない。

- `project_vendor_companies`が会社ID・名称・追加閲覧のルートIDを保持する。`project_members.vendor_company_id`が所属、`tasks.assigned_company_id`が担当。すべてプロジェクトとの複合外部キーで分離する。
- メンバー管理のベンダー区分は会社セルを直接編集する表。未登録名は会社を作成して所属させ、既存名はその会社へ所属、空欄は所属解除。複数行のコピー・貼り付け・クリアに対応する。会社一覧ポップアップで改称・未使用会社の削除を行う。削除APIは認証と対象プロジェクトのownerを確認後に管理クライアントで実行し、追加閲覧の条件付きDELETEと外部キーで利用中・履歴ありの削除を防ぐ。ブラウザにはDELETE権限を付与しない。`/api/vendor-companies`と`PATCH /api/members/[id]/company`はユーザー用クライアントとRLSを使用する。会社名・所属・追加閲覧はownerのみ変更可能。担当会社はowner / editorが設定可能。
- プロフィールの会社名は旧データとして保持し、権限に使用しない。プロフィール画面/APIからの会社名編集を廃止し、DBトリガーでも更新を拒否する。旧個人担当・フェーズ・共有設定はvendorの権限に使用しない。社内ロールの個人担当は維持する。
- 担当会社の全参加者が担当工程と配下を閲覧できる。追加閲覧は会社ごとに設定し、編集権限は増やさない。担当設定のある工程自体はvendorが編集・削除できない。
- 新規所属者は会社の範囲と進行中依頼を引き継ぐ。所属変更・解除後はDBで新しい所属に基づき判定する。画面の範囲はフォーカス・定期再取得で反映する。

## ベンダー会社への更新依頼

- `VendorUpdateControl` → `/api/vendor-update-requests` → `create_vendor_update_request` / `finish_vendor_update_request` RPC。リクエストと宛先の取得時に会社・現在の所属会社も再取得する。
- `vendor_update_requests`が依頼内容、`vendor_update_recipients.company_id`が会社別の未完了／完了／取消、`responded_by`が操作した個人を保持する。owner / editorが参加者のいる会社へ依頼する。アカウント型vendorへはアプリ内通知し、026のゲストには専用画面で表示する。更新依頼のメール送信は含まない（リンク発行時の招待メールは別機能）。
- 023〜024では会社宛の未完了依頼中だけ編集を許可していたが、026以降は依頼と編集許可を分離する。一人の完了で会社の依頼が完了するが編集は継続可能。同じプロジェクト・会社の進行中依頼は1件まで。依頼によって別会社・別プロジェクトの権限を付与しない。
- 024のRLS・トリガー・RPCが会社単位で制御する。所属・会社設定・依頼操作・タスク書き込みは共通のproject transaction advisory lockを使用し、保存時にはロック後の権限も再確認する。
- `vendor_task_access`が閲覧可能なタスクにscope / edit / createを付加する。026以降は担当範囲から計算し、依頼の完了・取消によって編集・作成を取り消さない。旧`update_requests`は既存の別用途として保持する。
- 024で個人宛の未完了依頼を取消・通知し、履歴は保存する。会社名からの自動所属判定・個人範囲の自動合算は行わない。適用と切替の注意は[会社単位への移行](vendor-companies-migration.md)を参照。

## 共通台帳とベンダー専用リンク（026〜027）

- `/directory`と`/api/directory`は027以降、社内全員が閲覧・登録・編集できるアプリ内共通台帳を管理する。`member_directory`の有効な社内登録と、確認済みAuthメールの一致で認可し、プロジェクト所属に依存しない。026の登録者別分離は廃止し、`owner_id`は登録者の記録として維持する。CSVは列対応・プレビュー後に確定し、台帳登録とプロジェクト共有を分離する。
- `ProjectDirectorySharing`→`/api/vendor-links`→`manage_vendor_links`で社外参加を設定。会社の権限はプロジェクトごとに維持する。`/vendor/[token]`は通常dashboardとは独立し、`/api/guest`がHttpOnlyセッションとメール一致を検証してservice_role限定RPCを呼ぶ。
- 026以降、更新依頼は編集を開閉しない。最寄りの担当工程自体は保護し、その配下だけ追加・編集・削除・同じ担当起点内の階層変更を認める。ゲストの変更前後・入力メールは削除から独立した履歴へ保存する。
- 期限・停止・所属・プロジェクト状態をDBトランザクション内でも確認。リンク再発行は既存セッションを無効化する。仕様・設定・適用前提は[ベンダー専用リンク](vendor-guest-sharing.md)を参照。026未適用の環境では新機能を運用開始しない。

- 027の`is_directory_staff`をAPI・ページ・サイドバー・RLSで利用する。既存のownerとvendor以外の参加者は初回移行で社内登録し、以後の社内登録は台帳で管理する。公開アカウント登録や新規プロジェクト作成だけでは権限を付与しない。CSVは全社共通のメール単位で更新・スキップし、元の登録者・無効状態を維持する。最後の確認済み社内アカウントの無効化を拒否する。
- `save_member_directory` / `import_member_directory`が共通台帳のtransaction advisory lockを先に取得する。社員が別の社員の登録した連絡先を案件へ追加できるよう、リンクRPCの登録者一致条件を廃止する。プロジェクト所属と案件の共有権限は増やさない。

## アプリ参加登録（028・共有DB未適用）

`app_members` のAuth user_id・kind・role・statusをアプリ認可の根拠にする。台帳のメール・区分は連絡先情報で、登録・CSVから参加権限は付与しない。案件の権限は従来の `project_members` を併用し、アプリ管理者にも全案件は自動公開しない。招待・停止・再開は管理者専用RPC、ゲスト専用リンクは独立したservice_role限定経路を維持する。

入口は `/app-members`、`/join/[token]`、`/membership`。APIガードは `lib/app-members/access.ts`、停止検出は `MembershipMonitor`。移行・検証の詳細と残件は [実装手順](app-membership-implementation.md) を参照。

## プロジェクト共通の表示設定（030）

- `barAppearanceStore` → `/api/projects/[id]/appearance` → `project_appearance`。バー・文字・グループ・今日線・区切り行・期間の折りたたみ・タスク行の折りたたみをプロジェクトIDだけで保存し、PDFのバー設定も同じストアを参照する。読み取りは全参加ロール、変更はowner / editorのみ。APIとRLSの両方で所属を確認する。
- 初回にDBが未設定なら、owner / editorのブラウザにある従来のユーザー別設定を引き継ぐ。DBに設定があればブラウザ設定で上書きしない。旧localStorageは削除しない。フォーカス復帰・30秒周期で他の利用者の変更を再取得する。
- バージョン照合により競合を拒否し、同一画面の保存は直列化する。保存失敗は確定済み設定へ復元して画面に通知する。030未適用・取得失敗では設定編集を無効にし、ブラウザだけへの保存へ切り替えない。
- タスク行の折りたたみは`BarPreferences.collapsedPhaseIds`に保存し、ガント左右とPDFが同じ共有状態を参照する。共有フィールドが未設定の場合のみ、owner / editorの旧`gantt-collapsed:{userId}:{projectId}`を取り込む。共有値が空配列の場合も旧端末設定で上書きしない。JSON列の追加項目なので追加DB移行は不要。
- 画面テーマ、ズーム・パネル幅・列幅・表示列、およびPDFの名前付き出力設定は共有対象外。
