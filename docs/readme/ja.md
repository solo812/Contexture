<p align="center"><img src="../../plugins/contexture/skills/setup/inspector/contexture-inspect.svg" width="60" height="60" alt=""></p>
<h1 align="center">Contexture</h1>
<p align="center"><strong>これは不具合？ それとも仕様どおり？</strong></p>
<p align="center">
  <a href="https://discord.gg/JH9fq9tNr"><img alt="Discord に参加" src="https://img.shields.io/badge/Discord-5865F2?style=for-the-badge&amp;logo=discord&amp;logoColor=white" height="36"></a>
</p>

<p align="center">
  <sub><a href="../../README.md">English</a> · <a href="es.md">Español</a> · <a href="pt-BR.md">Português (Brasil)</a> · <a href="fr.md">Français</a> · <a href="de.md">Deutsch</a> · <strong>日本語</strong> · <a href="zh-CN.md">简体中文</a></sub>
</p>

問い合わせに一つ答えるだけでも、過去のチケットで決定事項を探し、コードを読み、どこまでテストしたかを担当者に聞くことがあります。Contexture は機能ごとのルールと画面、コード、テストを結びつけ、アプリの Git リポジトリに検索可能な製品ハンドブックとして保存します。

**サポート担当者はちょうど500ドルの返金を処理できるでしょうか。** この架空の例では、承認済みのルールでは可能ですが、コードでは上司の承認が必要です。境界値そのものを確認するテストがありません。

![返金の条件と実装の食い違いを示すエクスプローラー](../../assets/screenshots/explorer-desktop.png)

**上限を750ドルに引き上げたら？** **View impact** では、ちょうど500ドルで発生する現状の不具合と、ルール変更で結果が変わる金額を見比べられます。アプリの動作は変わりません。

![現在のルール、コード、上限変更案による判定の違い。](../../assets/screenshots/explorer-impact.png)

## [Contexture のはじめ方](../get-started/ja.md)

Fieldwork は架空のデータを使います。エージェントや API キーは不要で、メール送信や実際の決済は行いません。

Contexture のルートで Docker Compose v2 を使ってサンプルを起動し、両方の製品を確認します。

```sh
cd examples/monorepo
docker compose up --build --wait
docker compose exec -T contexture node /verify.mjs
```

[Dispatch](http://127.0.0.1:24880/dispatch) · [Billing](http://127.0.0.1:24880/billing)

**Save visit** を選択し、ボタンにフォーカスしたまま **Alt + Shift + C** を押します。訪問予定は保存されますが、現地の連絡先がないため確認通知は送られません。同じ連絡先の設定で **Record payment** を選択します。請求先の連絡先が確認済みなので、領収書が送信待ちになります。

![判断の根拠をたどる](../../assets/screenshots/fieldwork-dispatch.png)

![Billing のインスペクターには、確認済みの請求先に領収書を送る理由が表示されます。](../../assets/screenshots/fieldwork-billing.png)

同じディレクトリでサンプルを停止します。変更内容はボリュームに残ります。 `docker compose down`

## ほかにどの機能が影響を受ける？

こちらは別の架空の例です。52の機能が同じ通知処理を使っています。訪問の予約時には確認通知を送れますが、キャンセル時には送信待ちのリマインダーも止める必要があります。

![通知に関するルール別に並んだ機能一覧。](../../assets/screenshots/explorer-callers.png)

## テストでは何を確認している？

Dispatch のテストでは、警告を出したうえで訪問予定を保存できるかを確認します。**Not run** は、このバージョンの実行結果がまだ記録されていないことを示します。

![連絡先の条件、操作、コード上の検証内容を示すテスト画面。](../../assets/screenshots/fieldwork-test.png)

**Report & investigate** から報告すると、製品の責任者は現在のルールと未確認の項目を見ながら判断できます。

![訪問確認の通知について、判断を待っている報告。](../../assets/screenshots/fieldwork-review.png)

## コーディングエージェントを選ぶ

サンプルにエージェントは不要です。自分のアプリでは Codex または Claude Code の CLI をインストールしてサインインします。Codex では `$contexture:setup`、Claude Code では `/contexture:contexture` を使います。両方を導入する場合は両 CLI を用意し、`--codex-only` を外します。

```text
Contexture で予約の保存処理をたどり、ルール、コード、失敗時のテストを示してください。ファイルを変更せず、未確認の点を挙げてください。
```

自分のアプリに接続するには[セットアップ手順](../get-started/ja.md)を参照してください。Git に保存した記録やコードの抜粋は、リポジトリを閲覧できる全員が読めます。

## ガイドと関連情報

[Contexture のはじめ方](../get-started/ja.md) · [Fieldwork](../../examples/monorepo/README.md) · [CLI / MCP](../../contexture-developer-guide.md#cli-mcp-and-http-reference) · [GitHub Releases](https://github.com/solo812/Contexture/releases) · [Contexture Internal Use License](../../LICENSE)

質問は Discussions、再現可能な不具合は Issues に投稿してください。[Discord の案内](../community.md#discord)に招待リンクと各チャンネルへのリンクがあります。

[GitHub Discussions](https://github.com/solo812/Contexture/discussions) · [Issues](https://github.com/solo812/Contexture/issues/new/choose) · [CONTRIBUTING](../../CONTRIBUTING.md) · [SECURITY](../../SECURITY.md)
