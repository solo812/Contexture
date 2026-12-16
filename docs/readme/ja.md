<p align="center"><img src="../../plugins/contexture/skills/setup/inspector/contexture-inspect.svg" width="60" height="60" alt=""></p>
<h1 align="center">Contexture</h1>
<p align="center"><strong>人と AI エージェントで共有する製品の背景情報</strong></p>
<p align="center">
  <a href="https://discord.gg/JH9fq9tNr"><img alt="Discord に参加" src="https://img.shields.io/badge/Discord-5865F2?style=for-the-badge&amp;logo=discord&amp;logoColor=white" height="36"></a>
</p>

<p align="center">
  <sub><a href="../../README.md">English</a> · <a href="es.md">Español</a> · <a href="pt-BR.md">Português (Brasil)</a> · <a href="fr.md">Français</a> · <a href="de.md">Deutsch</a> · <strong>日本語</strong> · <a href="zh-CN.md">简体中文</a></sub>
</p>

問い合わせに一つ答えるだけでも、過去のチケットで決定事項を探し、コードを読み、どこまでテストしたかを担当者に聞くことがあります。Contexture は機能ごとのルールと画面、コード、テストを結びつけ、アプリの Git リポジトリに検索可能な製品ハンドブックとして保存します。

## Contoso Real Estate での Contexture の使用例

架空の不動産アプリで「Schedule a showing」を選ぶと、内覧予約のルールを確認できます。

<p align="center">
  <a href="../../assets/screenshots/contoso-inspector.png"><img src="../../assets/screenshots/contoso-inspector.png" width="720" alt="ナビゲーション、検索、物件一覧、各物件に表示される Contexture のアイコンと、24時間前までの予約ルールを示す説明図。"></a>
</p>

ルールではちょうど24時間後の予約も可能ですが、カレンダーにはその時間枠が表示されません。

### Contexture · Contoso Real Estate

<p align="center">
  <a href="../../assets/screenshots/contoso-operations.png"><img src="../../assets/screenshots/contoso-operations.png" width="350" alt="Contoso Real Estate · 業務フロー"></a>
  <a href="../../assets/screenshots/contoso-business-rules.png"><img src="../../assets/screenshots/contoso-business-rules.png" width="350" alt="Contoso Real Estate · 業務ルール"></a><br>
  <sub>業務フロー &nbsp; · &nbsp; 業務ルール</sub>
</p>

<p align="center">
  <a href="../../assets/screenshots/contoso-screens.png"><img src="../../assets/screenshots/contoso-screens.png" width="350" alt="Contoso Real Estate · 画面とコンポーネント"></a>
  <a href="../../assets/screenshots/contoso-features.png"><img src="../../assets/screenshots/contoso-features.png" width="350" alt="Contoso Real Estate · 機能一覧"></a><br>
  <sub>画面とコンポーネント &nbsp; · &nbsp; 機能一覧</sub>
</p>

<p align="center">
  <a href="../../assets/screenshots/contoso-tasks.png"><img src="../../assets/screenshots/contoso-tasks.png" width="460" alt="Contoso Real Estate · エージェントのタスク"></a><br>
  <sub>エージェントのタスク</sub>
</p>

## [Contexture のはじめ方](../get-started/ja.md)

Fieldwork は架空のデータを使います。エージェントや API キーは不要で、メール送信や実際の決済は行いません。

[Fieldwork](../../examples/monorepo/README.md#run-the-whole-example)

## コーディングエージェントを選ぶ

サンプルにエージェントは不要です。自分のアプリでは Codex または Claude Code の CLI をインストールしてサインインします。Codex では `$contexture:setup`、Claude Code では `/contexture:contexture` を使います。両方を導入する場合は両 CLI を用意し、`--codex-only` を外します。

```text
Contexture で予約の保存処理をたどり、ルール、コード、失敗時のテストを示してください。ファイルを変更せず、未確認の点を挙げてください。
```

自分のアプリに接続するには[セットアップ手順](../get-started/ja.md)を参照してください。Git に保存した記録やコードの抜粋は、リポジトリを閲覧できる全員が読めます。

## ガイドと関連情報

[Contexture のはじめ方](../get-started/ja.md) · [Fieldwork](../../examples/monorepo/README.md) · [CLI / MCP](../../contexture-developer-guide.md#cli-mcp-and-http-reference) · [GitHub Releases](https://github.com/solo812/Contexture/releases) · [AGPL-3.0-only](../../LICENSE)

質問は Discussions、再現可能な不具合は Issues に投稿してください。[Discord の案内](../community.md#discord)に招待リンクと各チャンネルへのリンクがあります。

[GitHub Discussions](https://github.com/solo812/Contexture/discussions) · [Issues](https://github.com/solo812/Contexture/issues/new/choose) · [CONTRIBUTING](../../CONTRIBUTING.md) · [SECURITY](../../SECURITY.md)
