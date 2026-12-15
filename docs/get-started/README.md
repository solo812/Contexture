# Set up Contexture

Run two small apps and find out why one sends a receipt while the other skips a confirmation. The example uses fictional data. You can try it without a coding agent or an API key.

**English** · [Español](es.md) · [Português (Brasil)](pt-BR.md) · [Français](fr.md) · [Deutsch](de.md) · [日本語](ja.md) · [简体中文](zh-CN.md)

[Prepare](#1-prepare-your-computer) · [Try the example](#2-run-fieldwork) · [Inspect a button](#3-follow-a-decision) · [Choose an agent](#4-choose-a-coding-agent) · [Connect your app](#5-connect-your-application) · [Get help](#get-help)

## 1. Prepare your computer

Open Terminal on macOS or Linux, or use a POSIX shell in WSL with Docker integration on Windows. Run terminal commands in the same shell throughout. You need Git, access to this repository and, for the full example, a running Docker engine with BuildKit and Compose v2.

```sh
git --version
docker compose version
docker info
```

Clone the software into its own directory. If you already have a clone, open its root and skip this command block.

```sh
git clone https://github.com/solo812/Contexture.git
cd Contexture
```

**No Docker?** With Git and Node.js 22.14 or later you can check both product guides in a temporary copy. This path runs the sample tests without starting the browser apps. Expect passing tests and two products with zero changes and empty review lists.

```sh
node --version
(cd examples/monorepo && node --test apps/*/Features/*/tests/*.test.mjs && node scripts/prepare.mjs)
```

Read the [two callers side by side](../showcases.md#one-policy-two-recipients) or skip to [agent setup](#4-choose-a-coding-agent).

## 2. Run Fieldwork

From the Contexture root, start the two apps and the product guide service. The first build downloads dependencies and images.

```sh
cd examples/monorepo
docker compose up --build --wait
docker compose exec -T contexture node /verify.mjs
```

The verifier checks both products, their recipients and access boundaries. The one-time **prepare** container should exit successfully. The app and Contexture keep running. The sample uses its own volumes and leaves your other repositories alone.

## 3. Follow a decision

1. Open [Dispatch](http://127.0.0.1:24880/dispatch). Keep the default contacts and choose **Save visit**. Look for a warning about a missing site contact.
2. Focus **Save visit** and press **Alt + Shift + C**. Expand **Business rules**. The visit can be saved without sending a confirmation.
3. In [Billing](http://127.0.0.1:24880/billing) choose **Record payment**. The verified billing contact qualifies for a receipt. Inspect this action and compare the two paths. No email or payment leaves the sample.

![The inspector links the Save visit control to its recipient policy in Dispatch.](../../assets/screenshots/fieldwork-dispatch.png)

[Product explorer](http://127.0.0.1:24881/) — Choose Dispatch or Billing.

Stop the example and return to the Contexture root. The volumes retain sample edits. See [Fieldwork](../../examples/monorepo/README.md#data-restart-and-cleanup) for reset instructions.

```sh
docker compose down
cd ../..
```

## 4. Choose a coding agent

You can stop here if you only want to explore the example. To use your own application, install the CLI for your preferred agent with plugin support and sign in. Keep the software clone separate from your application.

- **Codex** runs the setup skill with `$contexture:setup`. Use the Codex-only command below.
- **Claude Code** uses `/contexture:contexture`. For the installer that verifies both clients, install both CLIs and omit `--codex-only` below.
- **CLI or MCP** users can check the [commands, authentication and read tools](../../contexture-developer-guide.md#cli-mcp-and-http-reference).

## 5. Connect your application

Use a trusted Git checkout with a commit, Node.js 22.14+ with npm, Python 3, Rust 1.92+ with Cargo and a linker. Docker is optional for native hosting. From the **Contexture root**, replace the example path, keys and tracked folders with yours.

```sh
CTX="$PWD"
APP="/absolute/path/to/your-app"
export CONTEXTURE_HOST_ROOT="$APP"
git -C "$APP" rev-parse --show-toplevel
```

Confirm the printed Git root matches your application. The next command **writes a product guide** under its `contexture/` directory. Only include source that belongs in this product. Anyone with repository access can read committed records and excerpts.

```sh
node "$CTX/plugins/contexture/skills/contexture-maintain/scripts/apply.mjs" \
  --root "$APP" --repo my-suite --product bookings --include src --include tests
"$CTX/contexture.rebuild.sh" --dry-run
```

Check the plan. When ready to install, choose native or Docker hosting, an available port and a private state directory outside Git. The installer builds the service, installs the client and copies the developer guide. It leaves staging and commits to you.

```sh
"$CTX/contexture.rebuild.sh" --setup --codex-only
cd "$APP"
export CONTEXTURE_PRODUCT=bookings
"$HOME/.config/contexture/bin/contexture" status --root "$APP"
```

Check the product and working copy. In Codex, open your application and use **Set up Contexture** to confirm hosting and the optional development inspector. For a first read, send this to your agent. Replace the action with one from your app.

```text
Use Contexture to trace Save booking. Which rule applies, where is it checked,
and which test covers the failure path? Show what still needs verification.
Read only. Do not edit the product guide or the source.
```

For an intentional product guide refresh, see [Document product](../../contexture-developer-guide.md#start-and-resume-backend-tracing). Review the resulting changes in the application repository.

## Get help

| Symptom | First check |
| --- | --- |
| Clone fails | Confirm you have access to [the repository](https://github.com/solo812/Contexture) and Git is authenticated. |
| A container stops | In `examples/monorepo`, run `docker compose ps -a` and `docker compose logs prepare contexture app`. Check the first failure. |
| A port is busy | Set `FIELDWORK_APP_PORT` and `FIELDWORK_PORT` to free ports before starting, then update the local URLs. |
| The shortcut does nothing | Use the literal `127.0.0.1` address and focus the action. An arbitrary website has no inspector. |
| A product is missing | Check the selected account and product. Reader and reporter accounts only see Dispatch in Fieldwork. |

[All guides](../README.md) · [Troubleshooting](../../contexture-developer-guide.md#running-troubleshooting-and-recovery) · [Ask a question](https://github.com/solo812/Contexture/discussions) · [Discord](../community.md#discord)
