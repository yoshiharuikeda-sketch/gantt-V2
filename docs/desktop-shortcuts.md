# Finder・Explorer から工程表を開く（Phase 2）

`.ppmp` は Phase 1 の旧 `.gantt` と同じ UTF-8 JSON の参照ファイルです。ランチャーはファイル内のプロジェクト ID だけを使用し、インストール時に指定した Gantt V2 の URL に標準ブラウザでアクセスします。工程表の保存先・ログイン・閲覧権限は既存の Web アプリと Supabase が管理します。

開発中は `http://localhost:3000` を使用します。正式配布時は独自ドメインの HTTPS origin を指定して作成・インストールしてください。Windows PC の localhost は、その Windows PC 上で動作する開発 Web サーバーを指します。

## macOS

Command Line Tools が必要です。プロジェクトのルートで実行します。

```sh
bash scripts/desktop/macos/build.sh http://localhost:3000 "$HOME/Applications/Gantt V2.app"
```

スクリプトは指定した origin をアプリ内に保存し、署名した `.app` を作成します。出力先は既存のアプリを上書きしません。現在の Mac 用にビルドするため、配布時は対象 OS・CPU 用の署名と公証を別途行います。

1. Finder で `.ppmp` の情報を見る（⌘I）を開きます。
2. 「このアプリケーションで開く」で `Gantt V2.app` を選択し、「すべてを変更」を押します。候補にない場合は「その他」から作成したアプリを指定します。
3. `.ppmp` をダブルクリックすると、標準ブラウザで工程表が開きます。

アンインストールする場合はアプリをゴミ箱に移動し、必要に応じて Finder の関連付けを変更してください。

## Windows 10 / 11

Windows PowerShell 5.1（標準搭載）で、信頼できるローカルのソースから実行します。現在の Windows ユーザーにだけ登録され、管理者権限は不要です。

```powershell
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\scripts\desktop\windows\Install-Gantt.ps1 -Origin http://localhost:3000
```

組織のスクリプト実行ポリシーが設定されている場合は、その制限が適用されます。インストーラーは `%LOCALAPPDATA%\Gantt V2\Shortcut` にランチャーと接続先を書き込み、Explorer に `.ppmp` のファイル形式を登録します。

1. Explorer で `.ppmp` をダブルクリックします。
2. アプリの選択画面が表示された場合は `Gantt V2` または `Gantt V2 Shortcut` を指定し、常に使用する設定を選択します。別の既定アプリが設定済みの場合は Windows の「既定のアプリ」設定で変更します。
3. 標準ブラウザに対応する工程表が表示されます。

接続先を変更する場合は新しい origin でインストーラーを再実行します。アンインストールは次のとおりです。

```powershell
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\scripts\desktop\windows\Uninstall-Gantt.ps1
```

## 確認事項

- プロジェクト一覧のカードまたはリストから `.ppmp` ファイルを保存し、ダブルクリックで同じ工程表が開くこと。
- ファイルのコピー・改名（拡張子は `.ppmp` を維持）でも開けること。
- 無効な JSON、未知のバージョン、UUID 以外の ID、4 KB を超えるデータを拒否すること。
- 工程表の所属や閲覧権限がない場合、Web 側で従来の権限制御が適用されること。
- 未ログインの場合は Web のログイン画面へ遷移し、ログイン後に元の工程表へ戻ること。

ネイティブランチャーのファイル解析は `scripts/desktop/verify.mjs` で確認できます。環境変数 `GANTT_MAC_APP` にビルドしたアプリの絶対パス、`GANTT_PWSH` に PowerShell 実行ファイルの絶対パスを設定し、`node scripts/desktop/verify.mjs` を実行してください。

旧 `.gantt` も読み込み・OS関連付けに対応します。

## 開発環境の確認結果（2026-12-20）

- macOS（Apple Silicon）で署名済みランチャーをビルドし、ローカル Web アプリから保存した `test project.gantt` を Finder でダブルクリックしました。既定ブラウザの Chrome に対応する工程表が表示されました。別のローカルアカウントでアクセスできない工程表は 404 となり、既存のアクセス制御も確認しました。
- macOS と PowerShell で解析・URL 生成テストをそれぞれ22件確認しました。Windows 用 PowerShell 4ファイルの構文検証にも成功しました。PowerShell の検証環境は macOS 上の 7.6.6 です。Windows 実機は利用できないため、Windows PowerShell 5.1、レジストリ登録・解除、Explorer でのダブルクリックは未確認です。
- 正式配布用の署名・公証、別アカウントでのログイン完了後の復帰、本番反映は未実施です。
