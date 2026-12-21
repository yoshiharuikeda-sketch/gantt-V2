# Google Drive 連携の導入と確認

新規参照ファイルの拡張子は `.ppmp` です。従来の `.gantt` も読み込めます。工程表の本体と権限は Supabase に残ります。参照ファイルは UTF-8 JSON で format=gantt、version=1、projectId のみを保存します。コピーも同じ工程表を開きます。ファイルを削除しても工程表は削除されません。Drive で共有しても Gantt V2 の閲覧権限は付与されません。URL、認証情報、タスク、写真は保存しません。環境をまたいで開く場合は、その環境の同一 ID が参照されます。

## Google Cloud の設定

1. 同じ Cloud プロジェクトで Google Drive API と Google Picker API を有効にします。Google Auth Platform で対象ユーザーと同意画面を設定し、テスト公開中はテストユーザーを登録します。利用スコープは `https://www.googleapis.com/auth/drive.file` です。
2. OAuth クライアントをウェブアプリとして作り、承認済み JavaScript 生成元に本番の HTTPS オリジンを登録します。開発用は必要に応じて http://localhost:3000 も登録します。Google Identity Services のポップアップを使用します。
3. Picker 用 API キーを作り、ウェブサイトのリファラーを利用するドメインと `https://docs.google.com/*` に、API を Google Picker API と Google Drive API に制限します。Picker の iframe からのアクセスにも必要です。
4. Drive API の Drive UI Integration でアプリ名とアイコンを設定します。Open URL には利用者がアクセスできる完全修飾ドメイン名（FQDN）が必要で、`localhost` は利用できません。既定の拡張子は ppmp（旧 gantt は読み込み互換用）、MIME は application/vnd.gantt-v2.shortcut+json です。複数選択には対応していません。Drive の「アプリで開く」に表示するには OAuth に `https://www.googleapis.com/auth/drive.install` を追加し、プロジェクト一覧の上部メニューから「Driveの「アプリで開く」に接続」を実行します。外部配布時は Marketplace 公開や OAuth 審査の要否を別途確認します。
5. 次の3項目を .env.local とデプロイ先のビルド環境に設定し、再ビルドします。すべてブラウザに公開されます。クライアントシークレットは設定しません。

```dotenv
NEXT_PUBLIC_GOOGLE_CLIENT_ID=ウェブ用OAuthクライアントID
NEXT_PUBLIC_GOOGLE_PICKER_KEY=制限付きAPIキー
NEXT_PUBLIC_GOOGLE_APP_ID=Cloudプロジェクト番号（数字）
```

## 動作確認

- 未設定時は Drive 保存を非表示にします。一覧のカードとリストの操作メニューでリンクのコピーとファイル保存を確認します。一覧上部でファイルを選択またはドロップし、同じ工程表が開くことを確認します。
- 設定後は「Google Driveに追加」で名前を確認し、Google 認証後に保存先を選択します。マイドライブと書き込み可能な共有ドライブで試します。キャンセル時にファイルが増えないことも確認します。
- Drive の「アプリで開く」から起動し、Google アカウントの確認ボタンを押します。Gantt V2 のログイン前後で同じ工程表に戻ることを確認します。Google のトークンは操作中だけメモリに保持します。
- 別ユーザー、権限のないプロジェクト、削除済みファイル、不正な JSON、ポップアップ拒否も試します。Drive にだけ権限がある人に工程表が表示されないことを確認します。
- Finder と Explorer のファイル関連付けは [Phase 2 の手順](desktop-shortcuts.md) を参照してください。

## 開発環境の確認結果（2026-12-19）

- 開発専用 Cloud プロジェクト `Gantt V2 Drive Dev` で Drive API、Picker API、テスト公開の OAuth とファイル単位の権限を設定。localhost の JavaScript origin と Picker のリファラー/API 制限を設定済みです。
- ローカル一覧からファイル名入力、Google OAuth、Picker のフォルダ選択、Drive API による `.gantt` 保存を確認しました。`Test Gantt` フォルダの `Gantt V2 Drive Dev readback.gantt` が Drive に存在し、実ファイル ID を `/drive/open` へ渡して検証用工程表が表示されることを確認しました。
- Drive UI Integration の `localhost` Open URL は保存に失敗しました。一時 HTTPS トンネルで FQDN を発行したところ、Drive UI Integration の保存に成功しました。OAuth の `drive.install` を設定して Drive に接続後、`Test Gantt` フォルダ内の実ファイルを右クリックし、「Open with」→「Gantt V2 Drive Dev」を選択して、実ファイル ID の `state` を受け取り、Google 認証後に検証対象の工程表を表示しました。テスト中のみ HTTPS 入口から localhost に転送し、既存のローカル認証セッションを利用しました。参考: [Drive UI Integration](https://developers.google.com/workspace/drive/api/guides/enable-sdk)、[Picker の設定](https://developers.google.com/workspace/drive/picker/guides/web-picker-sample)。
- 検証後にトンネルを停止し、一時的な localhost 転送と OAuth の一時 HTTPS origin を削除しました。Drive UI の Open URL は停止済みトンネルの値が残るため、次回は有効な FQDN に更新する必要があります。トンネル URL のログイン画面で復帰先保持も確認しました。実ログイン完了からの復帰、本番反映、共有ドライブ、別アカウントは未確認です。
