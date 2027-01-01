# Contexture のはじめ方

macOS または Linux でアプリの Git ルートを開きます。Git、Node.js 22.14 以上、npm、curl、tar、Docker と Compose v2+ が必要です。

[English](README.md) · [Español](es.md) · [Português (Brasil)](pt-BR.md) · [Français](fr.md) · [Deutsch](de.md) · **日本語** · [简体中文](zh-CN.md)

## 1. 環境を確認する

```bash
git rev-parse --show-toplevel
node --version
npm --version
docker compose version
docker info --format '{{.ServerVersion}}'
```

## 2. Contexture をインストールする

チーム指定のバージョンを使います。指定がない場合は最新の安定版を使います。

```bash
npx @solo812/contexture up
```

バージョンを指定する場合は、上のコマンドの代わりに `x.x` を公開済みのバージョンに置き換えて実行します。

```bash
npx @solo812/contexture install x.x
```

`install` でアプリ名を聞かれたら `helloworld` またはプロジェクト名を入力します。信頼できる個人専用の端末で、表示されたローカル URL を開きます。

## 3. 動作を確認する

```bash
npx @solo812/contexture status
npx @solo812/contexture doctor
```

`Atlas, API, handbook and private schema checks passed`

## 4. 機能を記録する

プロジェクトで Codex、Claude Code または Gemini CLI を開きます。依頼の前に `contexture/manifest.json` で対象範囲を確認します。

```text
Contexture を使って画面操作からテストまでをたどり、ファイルを書き込む前に変更案を見せてください。
```

[Fieldwork](../../examples/monorepo/README.md) · [Docker Compose (EN)](../manual-install.md) · [CLI (EN)](../operations.md)
