# 変更に応じた検証

ルートで実行。関連する行だけ選択し、失敗・追加変更がなければ同じ検証を繰り返さない。

| 変更 | 検証 |
|---|---|
| ドキュメントのみ | 対象diff・リンク先・索引名・`git diff --check -- AGENTS.md docs/agent/`。アプリのbuildやDB操作は不要 |
| TS/TSX・API・型 | 対象Lint＋型検査。業務ロジック変更は下表の単体テストも実行 |
| ガント／表の入力・表示 | 上記＋画面でIME確定、Enter/Tab/Escape、選択、貼付、Undo/Redo、保存・再取得を変更箇所に絞って確認 |
| アプリ全体の表示倍率 | `appZoom.test.ts`＋`popupPlacement.test.ts`・`ganttPeriodViewport.test.ts`。50〜200%、100%復帰、再読込、パネル移動・幅変更、右クリック・カラーパレットの位置、狭い画面で倍率操作が残ることを確認。倍率ボタンは同じ画面座標で連続クリックし、50〜200%で位置・大きさが変わらずテーマ切替と高さが揃うことも確認。PDFプレビューはChromeで拡大・縮小時のページ幅と複数ページの表示を確認 |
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
| 基準マイルストーンからの工程移動 | `scheduleShift.test.ts`・`taskEditSession.test.ts`・`barAppearance.test.ts`・`bulkBarAppearance.test.ts`。基準指定／解除、日付選択、全体／基準日以降、完了済みの除外、日付未設定・親集計、1操作のUndo/Redo・保存再取得を確認。実案件の全体日付変更と、テスト用保存先での検証は区別する | 新規移行なし |
| 階層・WBS | `taskHierarchy.test.ts` | `taskHierarchy.sql` |
| 折りたたみ | `collapsedTasks.test.ts` | — |
| 期間の折りたたみ | `timelineAxis.test.ts`＋`barAppearance.test.ts`・`ganttPeriodViewport.test.ts`。画面でドラッグ／Shift列選択、右クリック、日週月の切替、期間結合、個別／全件再表示、再読込を確認。日付を変更する実ドラッグの検証は別途区別する | — |
| ガント区切り行 | `ganttSeparators.test.ts`＋`collapsedTasks.test.ts`・`taskHierarchy.test.ts`。画面で上下挿入・左右整列・線表示切替・復元・折りたたみ・削除を確認 | — |
| 工程切替・期間表示 | `ganttPeriodViewport.test.ts`＋`timelineAxis.test.ts`。左パネルから往復して一覧・タスクを再取得、月間36日（3日前開始）／週間10日（1日前開始）・カレンダーから任意期間（両端含む／1日／逆転拒否／工程外／折りたたみ）・幅変更追従・全体表示の復帰を画面確認 | — |
| バー文字・今日列 | `barAppearance.test.ts`。長期間バーを拡大・横スクロールして文字の追従、折りたたみ表示、今日列の罫線が行背景・区切り行で途切れないことを目視確認 | — |
| 担当・追加閲覧 | `taskResponsibility.test.ts` | `projectVendorCompanies.sql`（024後）。`phaseAssignees.sql`・`vendorViewScope.sql`は個人単位の旧仕様（023まで）の検証 |
| 招待・メンバー | `memberInvite.test.ts` | `memberInvites.sql`（017後）、`memberMutations.sql` |
| ベンダー会社・所属 | `projectVendorCompanies.test.ts`・`companyClipboard.test.ts`＋対象Lint・型検査。会社セルの範囲コピー・貼り付け・クリア、Enter/Tab保存、Escape取消、ポップアップを確認。削除は`vendorCompanyDeletion.sql`で参照・追加閲覧ありの拒否、未使用の削除、ブラウザ直接削除不可を確認。会社の追加・改称、所属の変更／解除、owner制限、担当・閲覧の会社共有を確認 | — |
| ベンダー更新依頼 | `vendorUpdateRequest.test.ts`・`taskResponsibility.test.ts` | `vendorGuestAccess.sql`（026後）。`projectVendorCompanies.sql`は024、`vendorUpdateRequests.sql`は023までの旧ロック仕様の検証 |
| 報告比較 | `reportComparison.test.ts` | — |
| 個人用一覧整理 | `dashboardOrganization.test.ts` | — |
| PDF出力 | `pdfExport.test.ts`＋`pdfPresetStorage.test.ts`。保存JSONから出力元が除外されること、旧設定の読み込み、画面での出力元維持・設定保存・再読込・ロゴ・ダウンロード、生成PDFを画像化して日本語・改ページを確認 | — |
| プロジェクト削除 | — | `deleteProject.sql`（019後） |

SQLは自動接続コマンド未整備。各ファイルのfixture／権限条件を読み、検証用DBを優先する。BEGIN〜ROLLBACK全体を実行し、失敗時も同一セッションでROLLBACKを確認する。本番への移行一括適用を検証の代わりにしない。
報告には実行コマンド・成功／失敗・未実行と理由を残す。単体成功を画面・実DBの確認済みと扱わない。

会社単位への切替では、[移行手順](vendor-companies-migration.md)も確認する。`projectVendorCompanies.sql`は同一会社2名、追加閲覧と編集の分離、他社／他プロジェクト／非参加者の拒否、所属変更、完了・取消・再依頼、通知、操作記録、プロジェクト削除をBEGIN〜ROLLBACKで検証する。PGliteなどの単一接続検証は、実SupabaseのRealtime・複数接続での競合検証とは区別する。

## メンバー台帳・専用リンク（026）

`directoryCsv.test.ts`、対象Lint・型検査、および`vendorGuestAccess.sql`を実行する。既存の023/024向けSQLは「完了でロック」の旧仕様を含むため、026の受け入れ判定には使用しない。026では依頼完了後も担当配下の編集が可能であることを検証する。実SupabaseではゲストCookie、PostgREST、複数接続の競合、招待メールを追加確認する。設定と適用前提は[vendor-guest-sharing](vendor-guest-sharing.md)を参照。

## 社内共通台帳（027）

`tests/runVendorGuestSql.mjs`は027までの移行と`vendorGuestAccess.sql`・`sharedDirectory.sql`を使い捨てPGliteで検証する。Auth fixtureには確認済みメール列を含める。`sharedDirectory.sql`はプロジェクト未参加の社員による共有閲覧・他社員の登録した連絡先の編集、CSVの共通重複・登録者と無効状態の保持、他社員の連絡先からのゲスト共有、社外／未確認メール／自己登録からの昇格拒否、権限取消をBEGIN〜ROLLBACKで確認する。実Supabaseでも同じSQLを実行し、テスト用Authユーザー・プロジェクトの残存0件を確認済み。最後の社員の保護は他の社員がいない使い捨てDBで検証する。

## アプリ参加登録（028）

[実装・移行手順](app-membership-implementation.md) を参照。`tests/runVendorGuestSql.mjs` は027で旧台帳・ゲストの回帰検証を実施してから、明示したfixture管理者で028を適用し、`appMembership.sql` と028後のゲスト回帰を実行する。PGliteは外部配置の `PGLITE_MODULE` を指定可能。SQLのトランザクションはROLLBACKし、使い捨てDB自体も終了する。実SupabaseのRealtime・複数接続・既存セッション・メール・画面検証は別に行う。

## 社員情報のCSV取り込み（029）

`directoryCsv.test.ts` は氏名・メールと追加4項目の対応、職番の先頭ゼロ、未指定項目の省略、長さ・型の拒否を検証する。`directoryEmployeeFields.sql` は保存・再取得、重複スキップ、列未指定時の既存値維持、明示的な空欄更新、不正行を含む一括処理のロールバックを検証する。

2026-11-19：対象Lint・型検査・CSV単体6件、PGliteで001〜029と027→029（028を適用しない経路）の両方が成功。`DIRECTORY_ONLY=1` をSQLランナーに指定すると後者を検証できる。画面で一覧・登録ポップアップの4項目と未反映時の入力保護を確認。当初029は未適用として準備し、その後のユーザー承認で反映済み（下記）。029は027の共通台帳だけを前提にし、028のアプリ権限切替は実施しない。

2026-11-19 承認後：共有DB `clhhzwfofydvkdgvaanw` に029をトランザクションで適用し、移行台帳1件・追加列4件を確認。適用前後で連絡先・案件・タスク・ゲストリンクの件数および `is_directory_staff` の関数定義ハッシュが一致。RESTでも追加4列を確認し、028の関数が未適用のままであることを確認。実DBで `directoryEmployeeFields.sql`（既存の社内ユーザーIDへ置換）をBEGIN〜ROLLBACKで実行し、成功・テスト連絡先残存0件を確認した。029のソースSHA256は `7a257cb47a0781e8ad91ecb49a9a6624047d001533c8fa217d600134c1655083`。

取り込み対象を社内／社外で分離。社内は `氏名,メール,名前（カナ）,職番,社員区分,所属１（主務）`、社外は `氏名,メール,会社名,部署` を見出し例として案内する。社内／社外の区分は選択した対象を一括設定し、CSVの区分列は使わない。外部CSVに社員項目が含まれていても取り込み対象外とし、所属／部署は共通の `primary_department` に保存する。`directoryCsv.test.ts` 8件・対象Lint・型検査成功。画面で対象切替・見出し例・追加項目の編集可能状態を確認。ユーザーの実CSVファイルは未取得のため取り込んでいない。

## 台帳の個人用列表示設定

`directoryColumns.test.ts` 4件で未設定・不正値・重複・全列非表示の防止を確認。対象Lint・型検査、隔離コピーで本番build成功（2026-11-19）。画面で列の非表示、自動保存、再読込後の維持を確認し、テスト後に全列表示へ戻した。

設定はAuthの本人 `user_metadata.directory_hidden_columns` に保存する。`/api/directory/preferences` は台帳利用権限と同一Originを確認し、本人セッションの `auth.updateUser` だけを使う。対象ユーザーIDを受け付けず、他のユーザーや台帳データは更新しない。DB移行は不要。全Authユーザーのメタデータを比較する読み取りは自動承認が過剰アクセスとして拒否したため未実施。本人の画面での実保存と、本人限定APIのコード確認を根拠とする。

2026-11-19 CSV取り込みの無効理由：ユーザーのプレビュー448件中10件にメール不備またはCSV内重複があり、全件取り込みを停止していた。該当行番号・不備だけの絞り込み・明示的な不備行除外を追加。除外は初期オフで、不備修正または明示選択なしでは保存しない。重複は先行した正常行を残す。不備の行でも元のセル値を表示する。対象Lint・型検査・CSV単体9件成功。取込操作は未実行、DB変更なし。開発画面更新でファイル選択がリセットされたため、再選択が必要。

## プロジェクト共通の表示設定（030）

- `node --test tests/sharedAppearanceClient.test.ts tests/barAppearance.test.ts tests/bulkBarAppearance.test.ts tests/timelineAxis.test.ts tests/ganttSeparators.test.ts`：41件成功。
- `node --test tests/sharedAppearanceClient.test.ts tests/taskResponsibility.test.ts tests/pdfExport.test.ts`：40件成功（共有クライアント6件は上記と重複）。連続保存の直列化・失敗復元・競合拒否・古い取得結果の無視・初期取得失敗・プロジェクト分離を検証。
- `npx tsc --noEmit --incremental false`：成功。変更対象Lintは`GanttLeftPanel.tsx`に既存18エラー・9警告があり、チェックポイント`9622be2`とルール別件数が一致。他の変更対象は成功。
- `PGLITE_MODULE=/private/tmp/gantt-appearance-validation/node_modules/@electric-sql/pglite/dist/index.js node tests/runVendorGuestSql.mjs` と `DIRECTORY_ONLY=1` を付けた実行が成功。後者は028を飛ばす共有DB互換経路。`projectAppearance.sql`で全参加ロールの共有読み取り、owner / editor更新、閲覧者の更新・挿入拒否、他案件・非参加者・匿名の拒否、version条件付き更新、直接削除拒否、案件削除時の連動削除をBEGIN〜ROLLBACKで確認。
- 隔離コピーで`npm run build -- --webpack`成功。制限環境でGoogle Fonts取得に失敗したため、ネットワーク権限付きで再実行した。
- 共有DBへの030適用、実ブラウザで別アカウント・別環境の保存再取得、実Supabaseの同時接続は未確認。DB適用は別途明示承認後に行う。

### 030の共有DB適用（2026-12-03）

ユーザーの明示承認後、接続先 `clhhzwfofydvkdgvaanw`（gantt-v2 / main PRODUCTION）と029までの関連履歴、030テーブル／履歴の未作成を照合。SQL Editorで030本体と移行履歴登録を同じトランザクションでコミットし、PostgRESTへスキーマ再読込を通知した。`030 applied`、履歴1件、RLS有効、3ポリシーを確認。DBに記録した移行本体とローカルSQLのSHA256はともに `ac287d7f41de31c86d3e57c20c10dbee02dec8a884af2aee53caf21a0756e8b9`。028の`app_members`は未作成のままで、030以外の移行は適用していない。

`projectAppearance.sql`相当の検証を実DBでもBEGIN〜ROLLBACKで実行。既存案件に触れないよう、保存・削除対象をテスト案件IDに絞った。owner保存、editor更新、viewer / limited_viewer / vendorの同一設定取得、読み取り専用ロールの保存拒否、非参加者・他案件・匿名の拒否、古いversion更新の不成立、直接削除の拒否、テスト案件削除時の連動削除が成功。結果`030 permission tests passed; rolled back`を確認し、テストAuthユーザー・テスト案件の残存はいずれも0件。

適用前後・検証後に案件3件、タスク70件、連絡先440件が一致。参加判定関数の定義MD5も `9e8b41410294f2351346dd8bff4f1b86` のまま。匿名SELECT不可、authenticatedのSELECT / INSERT / UPDATE可・DELETE不可を確認し、実際の行単位許可／拒否は上記ロール切替SQLで検証した。RESTで`project_appearance?select=project_id,version&limit=0`が200となり、データを取得せずスキーマ反映を確認。制限環境では名前解決に失敗したため、REST確認はネットワーク権限付きで実行した。

未確認：別アカウント・別環境での実画面操作、実Supabaseの複数接続競合。本番アプリコードの配備は今回実施していない。

### タスク行の折りたたみ共有（2026-12-03）

`collapsedPersistence.test.ts`を端末保存の旧仕様から共有保存へ更新。`collapsedPhaseIds`のAPI正規化・JSON往復、IDの検証・重複排除・件数制限、既存バー設定を維持した旧端末状態の移行、共有値（空配列を含む）の優先、別クライアントでの保存・再取得・プロジェクト分離を5件で確認。`collapsedTasks`・`sharedAppearanceClient`・`barAppearance`・`bulkBarAppearance`を合わせた39件、PDF関連23件、型検査が成功。対象Lintは左パネルの既存18エラー・9警告のみで、それ以外は成功。JSON列内の項目追加なのでDB移行・RLS変更はない。

ブラウザ確認では、組み込みブラウザは未ログイン、Chromeは別アカウントで対象案件へアクセスできず、閲覧可能なテスト工程表でも編集権限がなかったため、実画面での折りたたみ保存操作は未確認。単体テストの別クライアント確認を実アカウントでの画面確認とは扱わない。

2026-12-03：修正コミット`053fb54`をVercel本番へ配備。ビルド・TypeScript検査成功、デプロイ`dpl_3VvMdoEHPRCraDtn4TpJmvpswptt`がREADYとなり、`gantt-v2.vercel.app`への割当を確認。認証後の実画面保存・別アカウントでの同期は上記のとおり未確認。


## 遅延日数（031）

`node --test tests/delayDays.test.ts tests/taskProgress.test.ts tests/taskClipboard.test.ts tests/taskResponsibility.test.ts tests/optimisticCellClear.test.ts tests/pdfExport.test.ts`（52件）と型検査が成功。`PGLITE_MODULE=/private/tmp/gantt-appearance-validation/node_modules/@electric-sql/pglite/dist/index.js node tests/runVendorGuestSql.mjs`で001〜031・`taskDelayDays.sql`・ゲスト回帰を使い捨てDBで検証。＋／−／0／null、予定日と進捗の保持、フェーズ拒否、閲覧者書込拒否、非参加者読取拒否、保存版への記録、ゲスト更新・小数拒否を確認。対象Lintは既存24エラー・13警告、GanttLeftPanel／TaskDetailModal／TaskSheetはHEADと同数・同種で増加なし。画面は遅延列の表示と負数入力・Escape取消まで確認し、実DBへの適用・保存検証は未実施。


### 031の共有DB適用（2026-12-06）

ユーザー承認後、ChromeのSQL Editorで `clhhzwfofydvkdgvaanw`（gantt-v2 / main PRODUCTION）を確認。履歴030まで・delay_days未作成を確認し、031と移行履歴登録を同じトランザクションでコミット、PostgRESTへスキーマ再読込を通知した。成功結果 `031 applied`、履歴1件、nullable integer列、2トリガーを確認。履歴のソース記録でドル記号の表記を補正し、記録本文とローカル移行のSHA256が `75479fbfcd6da5f1f6fbe916b937ed020ef301f58647cb58322c1bb4bee94bbc` で一致した。移行本体の再実行はしていない。他の移行は適用していない。

実DBで `taskDelayDays.sql` の検証項目に沿い、使い捨てAuthユーザー・案件・親子タスクをBEGIN〜ROLLBACK内に作成。-2／0／3／nullの保存再取得、予定日と進捗の保持、保存版への記録、古いversionの更新0件、フェーズ更新拒否、viewer更新拒否、非参加者読取拒否が成功。最後のROLLBACKと、案件3件・タスク70件・保存版6件、検証用Authユーザー残存0件を確認。既存タスク（delay_days追加分を除く）のMD5 `d29058aee4b743c90064ebae3e2a9f51` と保存版MD5 `1e5646cccfd9b3a78675062bc5a567b9` が適用前後で一致。社内判定関数MD5も `c20e5aeb14aa7eeebcbf3701f1dd02b9` のまま。既存70タスクのdelay_daysは全件nullで、状況報告値は設定していない。

RESTの `tasks?select=delay_days&limit=0` は200・空配列で列の反映を確認（データ行は取得せず）。制限環境では名前解決に失敗したため、ネットワーク権限付きで確認。画面での実保存／再取得・Undo／Redo・貼付、Realtime／複数接続、PDF目視、本番アプリコード配備は今回未実施。

## 操作履歴・背景保存（2026-12-08）

- `npm test`：272件成功。新規の`taskEditSession.test.ts`は保存待ち中の連続Undo/Redo、複数行／日付の同時復元、全子孫・担当・依存関係、挿入＋並替え、詳細／階層、失敗保持、再試行・競合拒否、応答喪失後の重複作成防止、Realtimeの古い値、20件超の履歴、ドラッグ集約、取り消し済み中間操作の省略、旧アカウントの待機保存停止を検証。`changedValues.test.ts`は他の設定を保持した部分復元、`sharedAppearanceClient.test.ts`の追加ケースは未保存値の保持と自動再取得による消失防止・再試行／競合を検証する。
- `npx tsc --noEmit --incremental false`：成功。対象Lintは新規共通処理・各ストア・ProjectView／状態表示・ガント本体・列メニュー・Realtime・API／Repositoryで指摘なし。左パネルは修正前と同じ23エラー・9警告、シートは同じ4警告。既存差分を復元した入力を`eslint --stdin --stdin-filename`へ渡し、ルール別件数を比較した。
- ブラウザ：既存プロジェクトの別タブでセル名を一時変更し、Undo/Redo後に元へ戻して背景保存終了を確認。名称＋開始日＋終了日のTSV貼付を1回のUndoで戻し、再読み込みで`Contract / 26/11/30 / 26/11/30`を確認。折りたたみ・月間／ズームをUndo。ズーム、パネル幅（+40px）、開始日列幅（90→120px）を別ビューからUndoし、戻ったガントで元の100%・パネル位置・90pxを確認。セル選択用の不可視入力にフォーカスがある状態でもCmd+Zが機能。作業用タブを閉じ、元のPDFプレビューは維持。最終版の新規タブでコンソールエラー0件。
- DBのスキーマ・移行・権限は変更していない。既存セッション／既存API経由の保存・再取得を画面で確認した。複数アカウントの実同時編集・実通信断・IME合成入力は未確認で、単体の疑似通信テストをその代替証拠とは扱わない。

## サイドタスク（2026-12-11）

- `npm test`：310件成功（入力記号、WBS、通常の子を持つサイドタスク、階層変更、貼付、コピー、Undo/Redo、背景保存・再取得を含む）。変更後の追加検証として`node --test tests/sideTasks.test.ts tests/taskEditSession.test.ts`も成功。
- `npx tsc --noEmit --incremental false`：成功。対象Lintは左パネルの既存31件、シートの既存4件、詳細画面の既存1件のみ。作業開始時のファイルを`eslint --stdin --stdin-filename`へ渡し、ルール別件数に増加がないことを確認。
- `PGLITE_MODULE=/private/tmp/gantt-side-task-verify/node_modules/@electric-sql/pglite/dist/index.js node tests/runVendorGuestSql.mjs`と`DIRECTORY_ONLY=1`付き実行が成功。`sideTasks.sql`で通常の初期値、半角・全角記号、単独作成、階層変更時の区分維持、通常への変更、空の記号の拒否、保存版への記録、viewer更新拒否・非参加者閲覧拒否をBEGIN〜ROLLBACKで確認。既存ゲスト・台帳・表示設定の回帰も成功。実Supabaseの保存・Realtime・複数接続の代替証拠とは扱わない。
- 稼働中の`.next`を変更しない隔離コピーで`npm run build -- --webpack`成功。制限環境でGoogle Fontsの名前解決に失敗したため、ネットワーク権限付きで再実行した。
- 実画面にあった保存待ちのサイドタスクについて、文字が`italic`・`rgb(93, 120, 141)`・太さ400、WBS欄が空であることをDOMで確認。上部ボタンで非表示・再表示し、元の表示状態へ戻した。既存の入力・保存待ちキューには触れていない。
- 共有DBの移行台帳は031まで、`tasks.is_side_task`未作成、tasksのRLS有効、移行によるゲストRPC更新の前提一致を読み取りで確認。移行適用は別途承認待ち。実画面でのIME確定・Enter/Tab/Escape・コピー・階層・Undo/Redoと実保存・再取得、複数アカウント同期は移行後に確認が必要。本番配備はしていない。

### サイドタスクの共有DB適用・実保存（2026-12-11）

- ユーザーの明示承認後、Supabase接続先`clhhzwfofydvkdgvaanw`（gantt-v2 / ACTIVE_HEALTHY）、031までの移行履歴・追加列未作成を再確認し、`side_tasks`を適用。移行台帳は`20261211055508`、ローカルファイル名も台帳と一致させた。`is_side_task`の初期値false・tasksのRLS有効・名前正規化と保存版のトリガーを確認。
- 適用直前・直後・画面検証後にタスク70件／案件3件、追加列を除くタスクJSONのMD5`5d5f9e5f9769b196e2e78ecc707ff740`が一致。移行で既存タスクの名称・日付・階層などを変更していない。
- 実DBで`tests/sideTasks.sql`をBEGIN〜ROLLBACKで実行し、区分保存・階層変更・保存版・通常への復帰・不正入力と権限の許可／拒否を確認。検証用Authユーザーの残存0件。
- localhostのログイン済み実画面で`!!サイドタスク保存確認_20261211`を空白行へ入力してEnter確定。DBに記号なしの名前・`is_side_task=true`・親なし・version 1を確認。再読み込み後も斜体・青灰色`rgb(93,120,141)`・WBS空欄を維持し、ボタンで非表示／再表示できた。
- 独立したタブで`！！サイドタスク再取得確認_20261211`も入力・保存し、さらに新規タブで工程表を開き「サイドタスクを表示」をオンにして同じ区分・文字スタイル・WBS空欄を確認。作成タブのUndoで取り消し、最初の検証行もそのIDと名前を照合して除去。検証行の残存0件と既存データ不変をDBで再確認した。元の画面を一覧から開き直し、検証行と保存エラーがない状態へ戻した。
- 本番アプリコードの配備、複数アカウント同時編集、実IME合成中のEnter／Tab／Escape、実画面での階層変更・コピー・Redoは今回未実施。前節の「移行適用は別途承認待ち」は適用前時点の記録で、この適用記録により解消。

### 非表示サイドタスクを含む行挿入（2026-12-11）

- 行挿入・行の貼付挿入が表示中のタスクだけで並替えIDを作り、非表示タスクが楽観表示から落ちる／保存されたdisplay_orderが重複する経路を修正。`taskInsertionOrder`で同一案件の全ストア行を階層順に並べて挿入位置を計算し、親の下へ兄弟行を挿入するときは子孫の後ろへ置く。
- `node --test tests/taskInsertion.test.ts tests/sideTasks.test.ts tests/taskEditSession.test.ts tests/optimisticTaskPaste.test.ts`：30件成功。通常A・非表示サイド1・非表示サイド2・通常B・通常Cの間への追加で、隠れた行の順序、重複しないdisplay_order、通常のWBS不変、保存処理・再取得・Undo/Redoを検証。保存・再取得は疑似通信の編集セッションテストであり、実DBの操作確認とは区別する。
- `npx tsc --noEmit --incremental false`と新規ファイルLintが成功。左パネルは今回修正前とのルール別比較で追加Lint指摘なし。DB移行・共有DBの更新は不要で実施していない。今回の挿入経路に対する実画面操作は未確認。

### 非表示サイドタスク間への挿入・実画面確認（2026-12-11）

- 共有DBに検証専用案件を作成し、初期順序を`通常A → サイド1 → サイド2 → 通常B → 通常C`として、localhostのログイン済み実画面で確認。元の案件には挿入・並替えを行っていない。
- 「サイドタスクを表示」がオフで、通常A・B・Cだけ表示され、WBSが1・2・3であることを確認。通常Cを右クリックし「行を上に挿入」、入力欄へ`!!挿入サイド`を入力してEnter確定。
- 実保存後のDBは`通常A(0) → サイド1(1) → サイド2(2) → 通常B(3) → 挿入サイド(4) → 通常C(5)`。display_orderに重複がなく、サイド1・2の位置・親なしが維持され、挿入行は`is_side_task=true`を確認。
- 再びサイドタスクを非表示にし、ページのロード完了を待つ再読み込みを実施。通常Cの取得完了後にサイドタスクを表示すると、同じ6行の順序を維持。通常A・B・CのWBSは1・2・3、3件のサイドタスクのWBSは空欄、保存エラーなし。
- 検証タブを閉じ、専用案件と配下の検証タスクを除去。検証前後で既存案件3件・タスク71件、タスク全列JSONのMD5`394be240497d984724da010a455d20b4`が一致。検証案件・配下タスクの残存0件を確認。前節の「実画面操作は未確認」はこの経路について解消した。
