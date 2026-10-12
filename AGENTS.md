<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# 開発ルール

- 開始時に `git status --short` と対象の差分を確認する。既存の未コミット変更・未追跡ファイルを破棄／上書きせず、競合する編集は止めて報告する。
- 依頼範囲だけ変更する。`as any` 禁止。コメントは自明でない理由を説明するときだけ追加する。
- 探索は `rg --files` → `rg -n` → 必要範囲の読み取り。巨大UIや開発履歴を最初から全文読まない。
- 下表から必要な文書だけ読む。Next.jsの既存指示は維持し、同梱ガイドも対象API・機能に絞る。
- 変更に対応する検証を行い、実行結果と未確認事項を報告する。DB移行ファイルの存在を適用済みの証拠にしない。
- 作業終了時は、変更ファイル・実施した検証・未解決事項を簡潔に報告する。
- `current-state.md` は長期的に重要な設計変更があった場合のみ更新し、通常の小さな修正では更新しない。更新時は確認日・根拠・未完了事項を残し、履歴の全文転記や未確認の使用量推定をしない。

| 必要な情報 | 参照先 |
|---|---|
| 構成・データ経路・権限 | [architecture](docs/agent/architecture.md) |
| ガント左パネル・表の関数索引 | [code-map](docs/agent/code-map.md) |
| 変更別の検証・実行コマンド | [verification](docs/agent/verification.md) |
| 技術構成・確認結果・残件 | [current-state](docs/agent/current-state.md) |
