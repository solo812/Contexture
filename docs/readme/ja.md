<p align="center">
  <img src="../../plugins/contexture/skills/setup/inspector/contexture-inspect.svg" width="64" height="64" alt="">
</p>
<h1 align="center">Contexture</h1>
<p align="center"><strong>人と AI がコンテキストを共有する、もっと良い方法</strong></p>
<p align="center">
  Git でバージョン管理する、生きた製品ガイドをひとつ。チームはアプリの中で、コーディングエージェントは MCP 経由で読みます。<br>
  業務ルール、機能、画面、コード、テストがつながり、いつでもワンクリックで確認できます。
</p>
<p align="center">
  <a href="#3ステップではじめる"><img alt="Contexture をインストール" src="https://img.shields.io/badge/Contexture%20%E3%82%92%E3%82%A4%E3%83%B3%E3%82%B9%E3%83%88%E3%83%BC%E3%83%AB-285DCD?style=for-the-badge" height="30"></a>
  <a href="https://contexture.tools/ja/get-started/"><img alt="ドキュメント" src="https://img.shields.io/badge/%E3%83%89%E3%82%AD%E3%83%A5%E3%83%A1%E3%83%B3%E3%83%88-285DCD?style=for-the-badge" height="30"></a>
  <a href="https://discord.gg/JH9fq9tNr"><img alt="Discord に参加" src="https://img.shields.io/badge/Discord%20%E3%81%AB%E5%8F%82%E5%8A%A0-5865F2?style=for-the-badge&amp;logo=discord&amp;logoColor=white" height="30"></a>
  <a href="#開発に参加する"><img alt="PR 歓迎" src="https://img.shields.io/badge/PR-%E6%AD%93%E8%BF%8E-122D70?style=for-the-badge" height="30"></a>
</p>

<p align="center">
  <sub><a href="../../README.md">English</a> · <a href="es.md">Español</a> · <a href="pt-BR.md">Português (Brasil)</a> · <a href="fr.md">Français</a> · <a href="de.md">Deutsch</a> · <strong>日本語</strong> · <a href="zh-CN.md">简体中文</a></sub>
</p>

## 課題

AI エージェントに任せる仕事が増えるほど、**出荷される成果物の品質はコンテキストで決まります**。人であれエージェントであれ、ソフトウェアを正しく、漏れなく、動作の裏付けを持って変更するには、業務ルール、機能、UI の流れ、最近の変更を先に理解しておく必要があります。

ところが今、そのコンテキストはたいてい、リポジトリ中に散らばった**何十もの Markdown や HTML ファイル**と、いくつかのスプレッドシート、そして誰かの頭の中にあります。エージェント向けに書かれたはずのファイルなのに、実際には誰も使いこなせていません。

- **人には探しきれない。** 検索し、絞り込み、その記述がまだ正しいか確かめるだけで、変更そのものより時間がかかります。長いファイルは流し読みされ（TL;DR）、例外が見落とされます。
- **エージェントは読み込みすぎるか、足りないか。** ファイルを丸ごと読んで無関係な詳細にトークンを費やし、新しいセッションは、昨日チームメイトが見落としたのと同じ例外をまた見落とします。
- **何もつながっていない。** あるファイルのルールは、それが関わる画面にも、それを実装するコードにも、それを証明するテストにも結びついていません。アプリとドキュメントが食い違っても、誰も気づきません。
- **少しずつずれていく。** 同じルールの写しが別々に変わっていき、書かれていない知識は見えないままです。

## Contexture が提供するもの

Contexture は **Git 上にひとつの共有製品ガイド**を生成し、維持します。中身はばらばらの文章ではなく、構造化され、互いにリンクされたレコードです。プロダクトオーナーは平易な言葉でルールを書き、開発者はそれをコードとテストに結びつけます。AI エージェントは、どのセッションでも、タスクに必要なレコードだけを正確に取り出します。

知識は、人が製品を捉えるときと同じ形で整理されます。**業務フロー → 機能 → 業務ルール**という軸に、画面、操作要素、計算、コードパス、テスト、外部連携、未整備の点、TODO が結びつきます。そして同じレコードを 3 つの場所で提供します。

| 場所 | 対象 | できること |
|---|---|---|
| 🔍 **実行中のアプリ内** | すべての人 | コンテキストヒントをオンにして、ページ、タブ、カード、ボタンにカーソルを合わせると、その背後にあるルール、機能、テストを読めます。ファイルを掘り返す必要はありません。 |
| 🗂️ **ポータル** | プロダクトオーナー、サポート、QA、関係者 | 製品ガイド全体をドキュメントのように閲覧、検索、編集し、業務フローからルール、共有コード、テストへとリンクをたどれます。 |
| 🤖 **コーディングエージェント** | Codex、Claude Code、Gemini CLI | 組み込みの読み取り専用 MCP サーバーが、関連するルール、例外、未整備の点、コードパス、次に実行すべきテストを短くまとめて返します。 |

**ひとつのレコード、ひとつの ID、3 種類の読み手。** プロダクトオーナー、開発者、エージェントが同じ画面から出発すれば、同じルールと同じ既知の課題にたどり着きます。全員が同じ操作を指さし、同じ言葉で話し合えます。

### コンテキストファイルのフォルダより優れている理由

| | 散在する Markdown と HTML | Contexture |
|---|---|---|
| **構造** | 自由形式の文章。書き手ごとに書き方が違う | 型付きで相互にリンクされた、安定した ID を持つレコード |
| **答えの見つけ方** | grep して、流し読みして、あとは運次第 | 普通の質問、ルール ID、ページのアドレス、ファイルパスで検索 |
| **人にとっての読みやすさ** | どこを見ればいいか知っている人だけ | ポータルに加え、見慣れた画面の上に直接ヒントを表示 |
| **エージェントのコンテキスト** | ファイル丸ごと。トークンを浪費 | 範囲を絞った要約。必要なら根拠もすべて提示 |
| **決定・実装・テスト済みの区別** | ひとつの段落に混在 | 3 つの独立した事実として管理。承認済みのルールでも失敗中のテストを表示できる |
| **欠けている知識** | 見えない | 「まだ記載がありません」とはっきり表示し、推測で埋めることはしない |
| **最新状態の維持** | 気づかないうちにずれる | コミットごとの更新（任意）。食い違いはレビュー受信箱へ |

### プロダクトオーナー、関係者、非エンジニアのチームのために

いずれも製品の中で直接作成、管理できます。コードは不要です。

| | 機能 | 得られること |
|:---:|---|---|
| ✅ | **機能領域と機能** | 関連する機能をまとめ、それがどこで使われているかを把握できます。 |
| ✅ | **業務フロー** | 各ワークフローについて、誰が行い、どう始まり、どう終わり、どう失敗するかを記述できます。 |
| ✅ | **業務ルール** | ルールを安定した ID で一度だけ書き、関わるすべての機能にリンクできます。 |
| ✅ | **外部サービス連携** | サービスがどのデータを受け取り、障害時に何が起きるかを説明できます。 |
| ✅ | **画面と計算** | 各ページやタブの目的と、そこに表示される数値の算出方法がわかります。 |
| ✅ | **アプリ内のコンテキストヒント** | ヒントを切り替えて、画面、セクション、ボタンの背後にあるルールを確認できます。 |
| ✅ | **レビュー受信箱** | 報告された挙動と合意済みのルールを比べ、変更の文言をそのまま承認できます。 |
| ✅ | **未整備の点、TODO、アイデア** | 未解決の疑問を、誰も見ない別のトラッカーではなく、該当する機能の下に置いておけます。 |

### 開発者とコーディングエージェントのために

| | 機能 | 得られること |
|:---:|---|---|
| ✅ | **より決定論的な結果** | エージェントはコードから推測するのではなく、承認済みのルールと既知の例外から作業を始めます。 |
| ✅ | **組み込みの MCP サーバー** | エージェントは質問、ルール ID、ページのアドレス、ファイルパスで現在のワークスペースを検索できます。 |
| ✅ | **エージェント間で共有されるコンテキスト** | Codex、Claude Code、Gemini CLI が同じ決定事項、ソース参照、テストを受け取ります。 |
| ✅ | **開発用インスペクター** | アプリを操作しながら、ページ、ビュー、コンポーネント、領域からルール、呼び出し経路、テストをたどれます。 |
| ✅ | **ドキュメントの自動更新** | 任意の [post-commit フック](../../contexture-developer-guide.md#plugin-and-skills-index)を有効にすると、コミットのたびに[リファレンスドキュメントを更新](../../contexture-developer-guide.md#what-every-refresh-generates)します。 |
| ✅ | **アーキテクチャ図とシーケンス図** | システム構造を探索し、記述済みの手順や追跡した呼び出しから図を生成できます。 |
| ✅ | **変更の影響範囲** | 共有関数を編集する前に、それを呼び出しているすべての機能を確認できます。 |
| ✅ | **テストカバレッジ** | どのルールにテストがあり、どこでリグレッションが見逃されうるかがわかります。 |
| ✅ | **エージェントのタスク** | プロバイダーを設定すれば、必要なときやレコードが変わったときに分析を依頼できます。 |

## しくみ

1. **インストール。** アプリのリポジトリでコマンドを 1 つ実行するだけです。Contexture はポータルと API を Docker でローカルに起動し、プラグインをコーディングエージェントに登録します。
2. **ドキュメント化。** 操作、画面、あるいは領域全体のドキュメント化をエージェントに頼みます。エージェントは UI からバックエンドまでをたどり、テストを見つけてレコードを提案します。書き込まれる前に、あなたが内容を確認します。
3. **コミット。** レコードはリポジトリ内の `contexture/` 以下に JSON として保存されるので、知識は説明対象のコードと一緒にレビューされ、バージョン管理され、ブランチを切れます。シークレットや顧客データは含まれません。
4. **どこでも活用。** 開発ビルドでヒントをオンにし、ポータルを閲覧し、エージェントの各セッションが MCP 経由で範囲を絞った要約を取得します。
5. **生きたまま保つ。** 製品が変わると、エージェントは差分が触れたレコードだけを更新します。アプリとガイドの食い違いはレビューに回され、判断するのは人です。**エージェントが業務ルールを承認することはありません。**

Contexture は**ローカルファースト**で、**どんな技術スタックでも**動作します。インスペクターは HTML 上で動くプレーンな JavaScript で、開発ビルドでのみ読み込まれ、本番環境には含まれません。Contexture を停止しても、アプリはまったく同じように動きます。

## Oceanside Realty の保護されたルール

保護されたファイルの編集前にエージェントが停止します。変更前後のルールと影響を確認してから、変更を承認または却下してください。 [Oceanside Realty · Docker Compose](../../examples/real-estate/README.md)

<a href="../../assets/screenshots/oceanside-realty-map.png"><img alt="製品マップ" src="../../assets/screenshots/oceanside-realty-map.png" width="350"></a>
<a href="../../assets/screenshots/oceanside-realty-rule.png"><img alt="ロックされたビジネスルール" src="../../assets/screenshots/oceanside-realty-rule.png" width="350"></a>
<a href="../../assets/screenshots/oceanside-realty-review.png"><img alt="ルールの確認" src="../../assets/screenshots/oceanside-realty-review.png" width="350"></a>

<a href="../../assets/screenshots/oceanside-realty-blade.png"><img alt="インスペクター" src="../../assets/screenshots/oceanside-realty-blade.png" width="350"></a>
<a href="../../assets/screenshots/oceanside-realty-generated.png"><img alt="テスト" src="../../assets/screenshots/oceanside-realty-generated.png" width="350"></a>

## Contexture を使ったサンプル: Oceanside Real Estate

この架空の例では、購入希望者が明日の午前 10 時に物件を内覧したいと考えています。今は今日の午前 10 時です。**なぜエージェントはその時間を予約できないのでしょうか？**

トグルで**コンテキストヒントのオン・オフ**を切り替えます。物件一覧にカーソルを合わせるとグループ全体のルールが、個々のカードで **Schedule a showing** を調べるとその操作のルールが表示されます。

<p align="center">
  <a href="../../assets/screenshots/oceanside-real-estate-inspector.png"><img src="../../assets/screenshots/oceanside-real-estate-inspector.png" width="720" alt="ナビゲーション、検索、物件一覧グループ、3 件の物件それぞれに表示される Contexture のマーカー。インスペクターが 24 時間前までの予約ルールを説明している説明図。"></a>
</p>

<p align="center"><sub>この説明図では、すべての調査ポイントをまとめて表示しています。実際のアプリでは、カーソルを合わせると各アイコンが表示されます。画像を選択すると拡大できます。</sub></p>

### サーバーは何を確認するのか

カレンダーが予約可能な時間を隠すと、リクエストはサーバーに届きません。**Minimum notice** ルールから、該当する予約処理のコードとテストをたどれます。

<p align="center">
  <a href="https://contexture.tools/showcases/#a-showing-exactly-24-hours-away"><img src="../../assets/screenshots/oceanside-real-estate-backend.png" width="720" alt="予約 API は 23 時間前の申請を HTTP 422 で拒否し、ちょうど 24 時間前の申請を HTTP 200 で受け付けます。"></a>
</p>

予約 API は 23 時間前の申請を HTTP 422 で拒否し、ちょうど 24 時間前の申請を HTTP 200 で受け付けます。

[3 つの時間を試す](https://contexture.tools/showcases/#a-showing-exactly-24-hours-away) · コードを見る [Node](../../examples/real-estate/apps/node/api/tours.mjs) / [Python](../../examples/real-estate/apps/python/tours.py) · [境界値テスト](../../tests/consumer-journey.test.mjs)

## Contexture ポータルの中身

インスペクターはアプリを使いながら疑問に答えます。ポータルでは、ルールを書き、それがどこに適用されるかを確認し、提案された変更をレビューします。スクリーンショットを選択すると拡大できます。

### ワークフローの背後にあるルールを見つける

**Business Operations** で機能領域、ロール、画面で絞り込み、**Book a visit** を見つけます。**Business rules** で **Minimum notice** を開くと、承認済みの文言と、そのルールが関わるすべての業務フローを確認できます。

<p align="center">
  <a href="../../assets/screenshots/oceanside-real-estate-operations.png"><img src="../../assets/screenshots/oceanside-real-estate-operations.png" width="350" alt="Oceanside Real Estate · 業務フロー"></a>
  <a href="../../assets/screenshots/oceanside-real-estate-business-rules.png"><img src="../../assets/screenshots/oceanside-real-estate-business-rules.png" width="350" alt="Oceanside Real Estate · 業務ルール"></a><br>
  <sub>業務フロー &nbsp; · &nbsp; 業務ルール</sub>
</p>

### 変更がほかに何へ影響するかを確かめる

**Screens and placements** は **My listings** と予約ワークフローを結びつけます。**Feature explorer** を見ると、予約と予約変更が同じ 2 つのルールを共有していることがわかります。予約の締め切り時間を変えるなら、両方のテストが必要です。

<p align="center">
  <a href="../../assets/screenshots/oceanside-real-estate-screens.png"><img src="../../assets/screenshots/oceanside-real-estate-screens.png" width="350" alt="Oceanside Real Estate · 画面とコンポーネント"></a>
  <a href="../../assets/screenshots/oceanside-real-estate-features.png"><img src="../../assets/screenshots/oceanside-real-estate-features.png" width="350" alt="Oceanside Real Estate · 機能一覧"></a><br>
  <sub>画面とコンポーネント &nbsp; · &nbsp; 機能一覧</sub>
</p>

### 変更のレビューをエージェントに頼む

**Agent tasks** で、締め切り時間の短縮についての質問を下書きし、**Minimum notice** のレコードを添付して根拠を含めます。プロバイダーを設定していれば、タスクを一度だけ、またはレコードが変わるたびに実行し、結果をレビューできます。

<p align="center">
  <a href="../../assets/screenshots/oceanside-real-estate-tasks.png"><img src="../../assets/screenshots/oceanside-real-estate-tasks.png" width="460" alt="Oceanside Real Estate · エージェントのタスク"></a><br>
  <sub>エージェントのタスク</sub>
</p>

### 最初から状況を把握しているエージェント

プラグインはローカルで読み取り専用の [Model Context Protocol (MCP) サーバー](../../contexture-developer-guide.md#cli-mcp-and-http-reference)を起動します。コーディングエージェントにこう聞いてみてください。

> *最短予約期間のルールを使っている機能はどれで、それをカバーしているテストは何ですか？*

エージェントは関連するレコード、ソースの抜粋、テストの根拠を自分で見つけます。あなたがファイルを探し回ったり、プロンプトに貼り付けたりする必要はありません。レコードの管理と変更のレビューは、人がポータルで行います。

## 自ら進化するドキュメント

チームが最短予約期間を 24 時間から 12 時間に変えるとしましょう。プロダクトオーナーは **Minimum notice** を一度更新するだけです。**Schedule a showing** や **Reschedule a showing** を開いた人は誰でも、リンクをたどって同じ決定にたどり着きます。開発者は両方のカレンダーを確認し、コーディングエージェントはそのルールを使って新しい締め切りのテストを提案します。

自動更新を有効にすると、コミットのたびにルール、コード、テストのつながりが更新されます。アプリとガイドが食い違えば、その機能を調べた誰もが差分をレビューに回せます。挙動を変えるか、ルールを変えるかはチームが決めます。

### 個人開発者から大規模組織まで

| 利用者 | 共有コンテキストがどう役立つか |
|---|---|
| **個人開発者** | まっさらな AI セッションでも、前回の続きから始められます。決定事項とテストはコードと一緒に残ります。 |
| **小規模チーム** | プロダクト、エンジニアリング、サポートが、期待される挙動を確認し、食い違う報告を解決するための場所をひとつにできます。 |
| **大規模組織** | 製品ごとのルールを分けて管理し、機能をまたぐ共有コードをたどり、Git でバージョン管理されたガイドで新しいチームを迎え入れられます。 |

## 3ステップではじめる

Contexture は**あなたのアプリの Git リポジトリ**にインストールします。このリポジトリをクローンする必要はありません。

**必要なもの:** Node.js 22.14 以上、Docker (Compose v2)、Git。エージェント機能を使う場合は、サインイン済みの Codex、Claude Code、または Gemini CLI（任意）。

**1. インストール。** Docker を起動した状態で、アプリのルートから実行します。

```bash
npx @solo812/contexture install
```

Return キーを押すと、フォルダー名がそのままアプリ名になります。**ready at http://127.0.0.1:4780** と表示されたら、そのアドレスを開きます。

**2. 動作確認。**

```bash
npx @solo812/contexture doctor
```

**3. 最初の機能をドキュメント化。** アプリのリポジトリでコーディングエージェントを開き直し、こう頼みます。

```text
Contexture を使って「Save booking」操作をドキュメント化してください。ボタンから
バックエンドまでをたどり、それをカバーしているテストを見つけてください。
何かを書き込む前に、提案する変更を見せてください。
```

レコードを確認して `contexture/` をコミットすれば、チームメイトも同じコマンドで同じガイドを使えます。

[セットアップガイド（完全版）](../get-started/ja.md) · [npm を使わずにインストール](../manual-install.md) · [起動、停止、アップグレード](../operations.md) · [Fieldwork デモを試す](../../examples/monorepo/README.md#run-the-whole-example) · [開発者ガイド](../../contexture-developer-guide.md)

## 開発に参加する

**PR 歓迎！** 古くなったコンテキストファイルのせいで午後を丸ごと失った経験があるなら、もっと良いものを一緒に作りませんか。

- 🐛 バグを見つけたら、架空のデータを使った小さな再現手順を添えて [Issue を作成](https://github.com/solo812/Contexture/issues/new/choose)してください。
- 💡 アイデアがあれば、[Discussions](https://github.com/solo812/Contexture/discussions) でスレッドを立てるか、[Discord](https://discord.gg/JH9fq9tNr) で気軽に声をかけてください。
- 🔧 コードを書く準備ができたら、[CONTRIBUTING.md](../../CONTRIBUTING.md) を読み、Issue を選んで `main` に対してプルリクエストを送ってください。ドキュメント、翻訳、サンプル、新しい技術スタックへの対応は、どれも最初の貢献にぴったりです。

[質問する](https://github.com/solo812/Contexture/discussions) · [セキュリティ上の懸念を報告](../../SECURITY.md) · [リリース](https://github.com/solo812/Contexture/releases)

---

<p align="center"><sub>© 2026 solo812 · <a href="../../LICENSE">AGPL-3.0-only</a></sub></p>
<p align="center"><sub>商用ライセンス、パートナーシップ、その他のビジネスに関するお問い合わせは <a href="mailto:contexture812@gmail.com">contexture812@gmail.com</a> までメールでご連絡ください。</sub></p>
