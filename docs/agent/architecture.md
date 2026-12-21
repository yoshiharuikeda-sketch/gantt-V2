# 構成と依存関係

パスはリポジトリルート基準。バージョン・開発状態は [current-state](current-state.md)、UI内部は [code-map](code-map.md) を参照。

| 領域 | 入口と依存先 |
|---|---|
| 画面・初期取得 | `src/app/(dashboard)/projects/[id]/page.tsx` → `lib/repositories/{project,task,snapshot}Repository.ts` → `components/project/ProjectView.tsx` |
| プロジェクトUI | `ProjectView` → `gantt/GanttChart.tsx` / `sheet/TaskSheet.tsx` / `snapshot/ReportView.tsx`。初期データ・ユーザー・権限をストアへ設定 |
| タスクレビュー | `ProjectDisplayControls` → `TaskReviewView` → `/api/projects/[id]/task-reviews` → `task_reviews`。会議日別の記録・確認済み・複数対応担当（ユーザーID配列）をversion付きで共有保存。初回表示時と会議確定後に下書きを自動準備し、直近の未完了記録から対応担当を自動引継ぎ。対応期限は共通タスクの終了日に統一し、下書き画面の終了日編集は既存タスク編集キューを使用（親タスクは配下の日付集計）。会議名・会議日は確定時に指定し、会議確定と次回下書き生成はRPCの同一トランザクションで実行。会議名は履歴・ゲスト会議一覧に表示し、確定後も修正可能。owner/editor編集・viewer閲覧、確定後は明示的な記録編集モードで会議時点の記録を修正できる。進捗更新は既存タスク編集キューを使用。 |
| Google Drive関連資料 | `ProjectView`／タスクの右クリック → `DriveMaterialsPanel` → `/api/projects/[id]/drive-materials` → `project_drive_materials`。資料本体はDrive、プロジェクト／タスク別の参照情報のみSupabaseに保存。[Phase 3](../drive-materials.md) |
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

- 工程移動はマイルストーンの右クリックから基準を指定し、同じメニューの「工程全体を移動」→`ScheduleShiftDialog`で新しい日付・全体／基準日以降・完了済みを含めるかを選ぶ。`scheduleShift.ts`は移動前の日付で末端タスクを抽出し、同じ暦日差で両日付を移動。開始日未設定時の範囲判定は終了日を使い、両日未設定は除外。基準自体は完了済みでも対象。親日付は既存集計に任せる。基準IDは既存appearance JSONの`scheduleAnchorTaskId`に共有保存し、owner/editorのみ変更可能。`scheduleShiftClient.ts`は既存編集キューへ各タスクのPATCHを送り、Undo/Redoを1操作にまとめる。未保存中・基準保存中・確認内容との不一致は適用前に拒否する。進捗・遅延日数・保存済み版・プロジェクト基本情報の日付は変更しない。DB一括トランザクションではなく、保存失敗時は既存の未保存表示と再試行を使う。

- 子タスクを持つフェーズの進捗%は対象外。ガント・シート・PDFは「—」表示、詳細も入力不可とし、セル編集・貼付・消去はスキップする。Repositoryは進捗更新前に子タスクを照会して拒否する。既存のDB値は消去せず、子を持たなくなったタスクは通常の進捗入力へ戻る。

- 初期取得はサーバー画面 → Repository。UI更新は主に `/api/tasks`、順序は `/api/tasks/reorder`、階層は `/api/tasks/hierarchy` を通る。
- `hooks/useRealtimeProject.ts` がRealtime通知をストアへ反映。vendor / limited_viewerはフォーカス時・30秒周期でも再取得し、閲覧範囲の変更を反映する。
- 編集は`lib/taskMutationClient.ts` → `utils/taskEditSession.ts`へ集約。`taskRequest`の応答はローカル編集の受理（`X-Local-Edit: queued`）であり、DB保存完了ではない。画面は先に更新し、実リクエストを順に送信する。`EditSaveStatus`が保存中／未保存と再試行を表示する。失敗時は入力を保持して送信を止め、再試行時に権限付きGETで現在値と照合し、取り消し済みの中間状態を再送しない。
- 履歴は`utils/editHistory.ts`のプロジェクト別メモリに保持し、`useUndoRedo`は購読とキーボード操作を担当。1イベント内の非同期待機はローカル受理までなので、複数セル・行追加＋並替え・切取元の消去も1操作になる。ポインタ操作は押下〜解放でまとめる。Undo/Redoも画面を即時更新し、保存待ち中の操作を許可する。子孫の全行・担当・依存関係・階層／順序を復元し、日付の両端は同一PATCHで戻す。DELETEにも既知のversionを付ける。
- セル書式（文字色・太字・取り消し線）はタスクID・列キー別の`cellTextStyles`として既存`project_appearance.preferences`に保存。`readCellTextStyles`で列・値を検証し、既存のowner/editor書込権限・バージョン競合処理・Undo/Redoを使用する。タスクパネルの右クリックメニューから対象セル／選択範囲に適用し、PDFの対応セルにも反映。タスクの値や行高は変更しない。
- バー／休日／日付線／経過／行・期間の折りたたみ／区切りは`barAppearanceStore.save`から同じ履歴へ入る。表示設定のUndoは変更したキーだけを復元。表示倍率・列表示・WBS・列幅／パネル幅・期間プリセット・シートの並替えはUI履歴として扱い、DB保存しない。列・パネルのドラッグは解放時に1件記録する。選択・スクロール・フォーム入力中のネイティブUndoは対象外。
- 古い保存応答はメタデータだけを反映し、表示済みの後続編集を置き換えない。保存中のRealtimeは再取得を予約し、保存後に現行データを取得する。プロジェクトを移動しても履歴と待機保存を維持し、アカウント変更時は旧セッションを停止して履歴を分離する。履歴と未保存キューはページ再読み込みでは引き継がず、未保存時は離脱確認を出す。
- ガントの区切り行は`BarPreferences.separators`へプロジェクト共通でDB保存する表示設定（030適用後）。タスクIDの前／後へ追従し、アンカーが折りたたみ・権限・削除で表示されなければ区切り行も描画しない。タスク・保存バージョン・PDFには追加しない。
- ガントの月間は今日の3日前から36日間、週間は1日前から10日間。バーエリア幅を各日数で割って日幅を決め、表示開始日に合わせる。今日を20%へ固定しない。今日の前後が工程の期間外でも描画余白を追加。プリセット中の幅変更はResizeObserverで追従し、手動拡縮・全体表示で追従を解除する。全体表示は元の工程期間へ戻す。
- `TimelineViewportProvider`が横スクロール・幅変更を1フレーム単位で集約し、表示範囲をラベルへ渡す。`TaskBarLabel`はバーと表示範囲の交差部分に配置し、左／中央／右の設定を維持する。通常・線・グループ・折りたたみ内の長いバーで共通使用。バーの日付・幅・操作範囲は変更しない。
- 期間の折りたたみは`BarPreferences.foldedRanges`へプロジェクト共通でDB保存（030適用後）。`timelineAxis.ts`で実日付と圧縮座標を相互変換し、ヘッダー・罫線・バー・ドラッグで共用する。日／週／月の列を選択して右クリックで折りたたみ、12pxの`//`から個別／全件再表示する。重複・隣接期間は結合し、拡縮しても実日付の範囲を維持する。タスク日付は変更しない。保存済み工程・報告のヘッダーは`StaticGanttHeader`を使い、PDFを含め折りたたみを適用しない。

## PDF出力

- 設定画面は先頭の「出力設定」に保存済み設定の選択・名前入力・保存・削除をまとめ、出力範囲とともに初期展開の折りたたみ枠で表示する。ヘッダー・ロゴ／表示・装飾／表示列・表示タスクは要約付きで折りたたむ。入力DOMは維持し、出力元・タスク不一致や設定エラーは上部へ表示する。

- 名前付き出力設定には出力元（`sourceId`）を保存しない。旧設定の出力元も読み込み時に無視し、画面で選択中の出力元を維持する。期間・列・タスクなど他の設定は従来どおり適用し、選択中の出力元に存在しないタスクは確認画面で扱う。PDF生成リクエストには選択中の出力元を含める。

- プレビューは初回表示と保存済み出力設定の選択時に自動生成する。個別の設定変更は「プレビューを更新」ボタンで手動反映し、更新前は既存プレビューを維持して設定未反映の案内を表示する。ダウンロードは現在の設定で生成する。

- ガントの今日線設定で日付線／進捗稲妻線を選択でき、PDFは出力設定の基準線から別途選択する。`delayDays.ts`で「今日 − delay_days」（暦日、今日の中央基準）を計算し、報告済みの末端行を結ぶ。`delay_days`は＋が遅延、−が前倒し、0が予定どおり、nullが未報告。未報告・区切り・子を持つフェーズ行は接続点に含めない。予定日は変更しない。進捗との相互計算は入力時に`progressReporting.ts`で行う。031で列・フェーズ更新ガード・ゲストRPC・保存版の記録を追加する（2026-12-06に共有DB適用済み。検証根拠はverification参照）。画面は折りたたみ期間の座標へ変換し、PDFは用紙範囲へクリップする。

- 工程表タイトル（120文字以内・任意）はPDF出力設定で入力し、名前付き設定とともにブラウザ保存する。PDF中央上部に表示し、未入力時はタイトルを表示しない。左上はタイトルの有無にかかわらず工事番号とクライアントをラベルなしの値だけで同じ行に並べ、その下18ptの位置にプロジェクト名を13.5ptで表示する。中央タイトルがある場合は重ならない幅に収める。プロジェクト名・クライアント・工事番号の表示文字はPDF設定で上書き・空欄化でき、プロジェクトDBを変更しない。右上に会社ロゴ、その下に接頭辞なしの保存バージョン名を表示する。中央タイトルは左上の工事番号より1行（16pt）下へ配置し、ヘッダーは82ptに収める。基本情報・プロジェクトDBのタイトルは使用しない。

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
- 023〜024では会社宛の未完了依頼中だけ編集を許可していたが、026では依頼と編集許可を分離していたが、`20261212071754_vendor_request_edit_window.sql`で依頼中のみの編集へ戻す（2026-12-12共有DB適用済み）。一人の完了で会社全体が閲覧のみに戻る。同じプロジェクト・会社の進行中依頼は1件まで。依頼によって別会社・別プロジェクトの権限を付与しない。
- 024のRLS・トリガー・RPCが会社単位で制御する。所属・会社設定・依頼操作・タスク書き込みは共通のproject transaction advisory lockを使用し、保存時にはロック後の権限も再確認する。
- `vendor_task_access`が閲覧可能なタスクにscope / edit / createを付加する。026では担当範囲から計算していた。新移行後は会社宛のpending依頼と担当範囲の両方を条件とし、完了・取消後は編集・作成を取り消す。旧`update_requests`は既存の別用途として保持する。
- 024で個人宛の未完了依頼を取消・通知し、履歴は保存する。会社名からの自動所属判定・個人範囲の自動合算は行わない。適用と切替の注意は[会社単位への移行](vendor-companies-migration.md)を参照。

## 共通台帳とベンダー専用リンク（026〜027）

- `/directory`と`/api/directory`は027以降、社内全員が閲覧・登録・編集できるアプリ内共通台帳を管理する。`member_directory`の有効な社内登録と、確認済みAuthメールの一致で認可し、プロジェクト所属に依存しない。026の登録者別分離は廃止し、`owner_id`は登録者の記録として維持する。CSVは列対応・プレビュー後に確定し、台帳登録とプロジェクト共有を分離する。
- `ProjectDirectorySharing`→`/api/vendor-links`→`manage_vendor_links`で社外参加を設定。会社の権限はプロジェクトごとに維持する。`/vendor/[token]`は通常dashboardとは独立し、`/api/guest`がHttpOnlyセッションとメール一致を検証してservice_role限定RPCを呼ぶ。
- 専用リンク型は受付期間外も下書き編集できる。最新のゲストセッションと担当範囲を毎回確認し、非公開の `vendor_draft_private.guest_drafts` にリンク・会社別・version付きの操作列を保存する。既存ゲスト操作をサブトランザクションで試行し、結果の表示データだけ保持してタスク・履歴をROLLBACKする。受付中の明示的な確定時に全操作を1トランザクションで適用し、競合・権限変更・受付終了時は全体を拒否する。担当工程自体の保護と追加閲覧のみの工程の編集禁止は維持する。
- 専用リンクのタスクレビューは担当範囲の会議記録のみ取得し、本人のコメントを下書き追加・修正できる。確定したコメントは `vendor_review_comments` に会社・連絡先・会議・タスク・受付中の依頼・投稿/更新日時を記録する。社内レビューは公開済みコメントのみRLS付きで読む。旧アカウント型vendorの編集期間制御は従来どおり。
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

## サイドタスク

- `tasks.is_side_task`（20261211055508移行、未適用時は未定義を通常扱い）は階層・担当・権限から独立した区分。名前の先頭の`!!`／`！！`で指定し、保存名から記号を除く。通常への変更は行の右クリックメニュー。名前の再編集では区分を解除しない。
- ガント／シート上部の「サイドタスクを表示」は`useProjectViewState('show-side-tasks', false)`を共有し、初期は非表示。サイドタスクを作成・指定すると表示へ切り替える。表示切り替えはDBを変更せず、権限で絞った後の一覧へ適用する。非表示のサイドタスクに通常の子があっても、その子は除外しない。
- サイドタスクはタスクパネル・バー名を斜体／青灰色／標準の太さで表示し、既存のセル文字書式は通常タスクだけへ適用する。区分列・入力ポップアップは追加しない。WBSは採番対象外とし、通常の子は最寄りの採番対象祖先の配下で採番する。表示切り替えでは通常タスクの番号を変えない。PDFの採番も同じ規則。
- 通常のタスク保存・コピー・階層変更・Undo/Redoを使用する。保存版は作成時の区分をJSONへ記録し、古い保存版では通常扱い。移行は既存のRLS・担当範囲を変更しない。共有DBへは別途承認後に移行を適用する。

## 進捗の相互計算と再確認（2026-12-12・共有DB適用済み）

- `progressReporting.ts`で日本時間の今日を基準に、予定期間（両端を含む暦日）と経過日数から換算。遅延入力は`(経過日数−遅延日数)/予定日数×100`を0〜100の整数%、進捗入力は`経過日数−予定日数×進捗/100`を整数日へ丸める。日付未設定／逆転は換算しない。入力後は自動で数値を変えない。
- `tasks.progress_reported_at`は進捗／遅延の明示入力時だけ更新。同値の再入力でも更新し、遅延のクリアは未確認へ戻す。通常編集キュー・Repository・ゲストAPIで共通計算し、Undo/Redoは両値と確認日を一緒に保存する。詳細・ゲストフォームは最後に編集した項目を計算元にし、名称等の編集だけでは確認日を更新しない。
- `projects.progress_review_days`は既定7日、1〜3650日またはnull（無効）。owner/editorが基本情報で設定し、既存のプロジェクトRLSを使用する。`ProgressReviewValue`は日本時間の日付差で期限判定し、未完了（進捗100%も除外）の両値を薄字＋時計で表示。既存の報告値に確認日がない場合は未確認として表示する。空の初期タスクは警告しない。
- 移行`20261212065618_progress_reporting.sql`は既存データへ確認日を捏造せず、ゲストRPCのscope/version検証と許可リストを保持して新しい値を読み書きする。2026-12-12に共有DBへ適用済み。履歴番号対応・検証根拠・未完了はverification参照。

## 更新依頼の編集期間と認証切れ（2026-12-12・共有DB適用済み）

`20261212071754_vendor_request_edit_window.sql`は会社宛pending依頼をvendorの書込条件へ戻す。担当範囲・閲覧範囲は広げず、アカウントvendorのRLS/トリガー/階層RPC、ゲストのread権限メタデータとcreate/update/move/delete/restoreを同じ条件で制御。完了・取消と同じproject advisory lockの取得後に依頼状態を再確認する。owner/editorは影響を受けない。ゲストの開いたフォームは完了／取消後の保存を停止し、表示文言も閲覧のみへ統一する。

`MembershipMonitor`は401で入力を消して自動遷移させず、再ログイン用リンクを表示する。通信失敗・10秒タイムアウトは接続案内と再接続を表示し、15秒周期／フォーカスで再試行。403では従来どおりデータ／権限を消去し、参加状態への案内を表示する。認証の復旧と、保存エラーを持つ編集キューの再試行は別操作。
