# Contexture のはじめ方

Contexture はアプリの Git リポジトリに製品ハンドブックを保存します。ポータルやアプリ、エージェントから、決定事項とコード、テストを比較できます。Fieldwork は架空のデータを使い、メール送信や実際の決済は行いません。

[English](README.md) · [Español](es.md) · [Português (Brasil)](pt-BR.md) · [Français](fr.md) · [Deutsch](de.md) · **日本語** · [简体中文](zh-CN.md)

## 1. 環境を準備する

Git とリポジトリへのアクセス権を用意し、ターミナルを開きます。アプリの起動には BuildKit と Compose v2 が使える Docker が必要です。すでにクローンしている場合は Contexture のルートから始めます。

```sh
git clone https://github.com/solo812/Contexture.git
cd Contexture
```

Docker がなくても Node.js 22.14 以降で両方のハンドブックを確認できます。テストが成功し、両製品の変更件数がゼロなら正常です。この方法ではポータルは起動しません。

```sh
(cd examples/monorepo && node --test apps/*/Features/*/tests/*.test.mjs && node scripts/prepare.mjs)
```

## 2. Fieldwork を起動する

Contexture のルートで Docker Compose v2 を使ってサンプルを起動し、両方の製品を確認します。

```sh
cd examples/monorepo
docker compose up --build --wait
docker compose exec -T contexture node /verify.mjs
```

## 3. 判断の根拠をたどる

1. [Dispatch](http://127.0.0.1:24880/dispatch) — **Save visit** を選択し、ボタンにフォーカスしたまま **Alt + Shift + C** を押します。訪問予定は保存されますが、現地の連絡先がないため確認通知は送られません。
2. [Billing](http://127.0.0.1:24880/billing) — 同じ連絡先の設定で **Record payment** を選択します。請求先の連絡先が確認済みなので、領収書が送信待ちになります。

![判断の根拠をたどる](../../assets/screenshots/fieldwork-dispatch.png)

[Product explorer](http://127.0.0.1:24881/) — Dispatch または Billing を選択します。

同じディレクトリでサンプルを停止します。変更内容はボリュームに残ります。

```sh
docker compose down
cd ../..
```

## 4. コーディングエージェントを選ぶ

サンプルにエージェントは不要です。自分のアプリでは Codex または Claude Code の CLI をインストールしてサインインします。Codex では `$contexture:setup`、Claude Code では `/contexture:contexture` を使います。両方を導入する場合は両 CLI を用意し、`--codex-only` を外します。

## 5. 自分のアプリに接続する

Node.js 22.14 以降、npm、Python 3、Rust 1.92 以降、Cargo、リンカーを用意します。Contexture のルートから、パスをコミットがある別の信頼できる Git リポジトリのルートに置き換えます。

```sh
CTX="$PWD"
APP="/absolute/path/to/your-app"
export CONTEXTURE_HOST_ROOT="$APP"
git -C "$APP" rev-parse --show-toplevel
```

ルートを確認し、キーと `src`、`tests` を実際の構成に合わせます。次のコマンドは `contexture/` に書き込みます。Git に登録した記録はリポジトリを閲覧できる全員が読めます。

```sh
node "$CTX/plugins/contexture/skills/contexture-maintain/scripts/apply.mjs" \
  --root "$APP" --repo my-suite --product bookings --include src --include tests
"$CTX/contexture.rebuild.sh" --dry-run
```

計画を確認し、ネイティブまたは Docker を選びます。非公開の状態データは Git の外に保存します。製品を確認してから、エージェントのチャットに質問を送ります。

```sh
"$CTX/contexture.rebuild.sh" --setup --codex-only
cd "$APP"
export CONTEXTURE_PRODUCT=bookings
"$HOME/.config/contexture/bin/contexture" status --root "$APP"
```

**Codex / Claude Code**

```text
Contexture で予約の保存処理をたどり、ルール、コード、失敗時のテストを示してください。ファイルを変更せず、未確認の点を挙げてください。
```

## 困ったときは

起動に失敗したら `examples/monorepo` で `docker compose ps -a` を実行します。ポートが使用中なら、起動前に `FIELDWORK_APP_PORT` と `FIELDWORK_PORT` を設定します。

質問は Discussions、再現可能な不具合は Issues に投稿してください。[Discord の案内](../community.md#discord)に招待リンクと各チャンネルへのリンクがあります。

[ガイドと関連情報](../README.md) · [Fieldwork](../../examples/monorepo/README.md) · [GitHub Discussions](https://github.com/solo812/Contexture/discussions)
