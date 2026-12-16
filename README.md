<p align="center">
  <img src="plugins/contexture/skills/setup/inspector/contexture-inspect.svg" width="64" height="64" alt="">
</p>
<h1 align="center">Contexture</h1>
<p align="center"><strong>Better Context Management for Humans and Agents</strong></p>
<p align="center">
  Is this a bug, or is it supposed to work that way?<br>
  Contexture is a searchable product guide that lives in your Git repository.<br>
  See what your team agreed to, where the code checks it, and what the tests cover.
</p>
<p align="center">
  <a href="docs/get-started/README.md"><img alt="Get started" src="https://img.shields.io/badge/Get%20started-C34116?style=for-the-badge" height="30"></a>
  <a href="https://discord.gg/JH9fq9tNr"><img alt="Join Discord" src="https://img.shields.io/badge/Join%20Discord-5865F2?style=for-the-badge&amp;logo=discord&amp;logoColor=white" height="30"></a>
</p>

<p align="center">
  <sub><strong>English</strong> · <a href="docs/readme/es.md">Español</a> · <a href="docs/readme/pt-BR.md">Português (Brasil)</a> · <a href="docs/readme/fr.md">Français</a> · <a href="docs/readme/de.md">Deutsch</a> · <a href="docs/readme/ja.md">日本語</a> · <a href="docs/readme/zh-CN.md">简体中文</a></sub>
</p>

**“Why did a $500 refund go to a manager?”** One support ticket can send you digging through old specs, searching the code, and asking QA whether anyone tested that exact amount.

Open **Issue a refund** in Contexture and you can see the problem on one screen. The rule requires approval for refunds **over \$500**. The code holds refunds of **\$500 or more**. The tests miss that one amount.

![Product explorer shows the refund rule and the comparison in RefundPolicy.cs above a map from the refund form to the receipt.](assets/screenshots/explorer-desktop.png)

*Product explorer with [fictional refund data](docs/showcases.md#the-500-refund). Select **Approval check** to see the rule and the line of code behind it.*

[Try the demo](#try-the-demo) · [See more examples](#see-contexture-in-action) · [Ask a coding agent](#ask-a-coding-agent) · [Connect your app](#use-it-in-your-repository) · [Community](#community)

## License and branding

Copyright © 2026 solo812. The [Contexture Internal Use License](LICENSE) permits internal development and self-hosting, including work on commercial applications. Keep Contexture branding and notices intact. Resale, white-labeling, hosted services for others and products derived from Contexture require prior written permission. Your application and product knowledge remain yours. Earlier MIT grants and third-party licenses remain in effect.

## Install Contexture

Run these commands at your application's Git root on macOS or Linux with Docker Compose v2, Node.js 22.14+, npm, curl and tar. The packages below become available when the first release is published. Use a trusted single-user development machine. Anyone who can reach the local portal has owner access.

### Option A · Install with npm

**Team version, or latest stable on first install**

```bash
npx @solo812/contexture install
```

**Specific release**

Replace `x.x` with a published [major.minor release tag](https://github.com/solo812/Contexture/releases).

```bash
npx @solo812/contexture install x.x
```

Enter your application name or press Return to use the folder name. For example, `helloworld` creates a Docker Compose project called `helloworld-contexture` with **Atlas** and **API**. The installer prints the available loopback URL, typically [localhost:4780](http://127.0.0.1:4780). MCP runs inside the API container. The installer registers the release plugin with detected Codex, Claude Code and Gemini CLI clients. Accept any client trust prompts only for a verified release.

Commit `contexture/config.json` with your handbook. It records the application name and required version. Keep extracted version folders out of Git. The npm installer creates `contexture/.gitignore` when absent. A teammate can run the first command without answering setup questions. An explicit update changes the pin. Review the generated product scope before running documentation.

Deployment files go in `contexture/<version>/`. Products stay in `contexture/products/`. To run a second instance, use another checkout and a distinct application name. For unattended setup, set `CONTEXTURE_NAME`. Override the project with `CONTEXTURE_COMPOSE_PROJECT` and the port with `CONTEXTURE_PORT` on first install.

```bash
npx @solo812/contexture status
npx @solo812/contexture doctor
npx @solo812/contexture stop
npx @solo812/contexture start
```

### Option B · Install manually without npm

**1. Download one release.** Choose one block. For a specific release, replace `x.x` with its [major.minor tag](https://github.com/solo812/Contexture/releases).

**Latest stable release**

```bash
release=https://github.com/solo812/Contexture/releases/latest/download
curl -fsSL "$release/contexture.tar.gz" -o contexture.tar.gz
```

**Specific release**

```bash
release=https://github.com/solo812/Contexture/releases/download/x.x
curl -fsSL "$release/contexture.tar.gz" -o contexture.tar.gz
```

**2. Verify and extract.** Continue in the same shell. Stop if verification fails. Extract only into a new version directory.

```bash
curl -fsSL "$release/checksums.sha256" -o checksums.sha256
grep '  contexture.tar.gz$' checksums.sha256 | shasum -a 256 -c - &&
  tar -xzf contexture.tar.gz
bundle=$(tar -tzf contexture.tar.gz | grep -E '^contexture/[0-9]+\.[0-9]+/manifest.json$' | sed 's|/manifest.json$||')
echo "$bundle"
```

**3. Configure this checkout.** Replace `helloworld` with your lowercase application key. Use another port for a second project. Keep the same state directory and worktree identity across upgrades.

```bash
export CONTEXTURE_NAME=helloworld
export COMPOSE_PROJECT_NAME="$CONTEXTURE_NAME-contexture"
export CONTEXTURE_PORT=4780
export CONTEXTURE_UID="$(id -u)" CONTEXTURE_GID="$(id -g)"
export CONTEXTURE_WORKTREE="local-$(node -p "require('crypto').createHash('sha256').update(process.cwd()).digest('hex').slice(0,24)")"
export CONTEXTURE_STATE_DIR="$HOME/.config/contexture/state"
```

**4. Initialize a new handbook.** For an unversioned handbook follow [first upgrade](#first-upgrade-from-an-unversioned-handbook). For a packaged installation follow [upgrade or downgrade](#upgrade-or-downgrade). This block uses only shell commands and creates empty inventories for one product. It never runs the npm installer.

```bash
(
  set -eu
  test ! -e contexture/manifest.json
  test ! -e contexture/products
  test ! -e contexture/inspector
  product="contexture/products/$CONTEXTURE_NAME"
  test ! -e contexture/config.json
  case "$CONTEXTURE_NAME" in ""|*[!a-z0-9-]*|-*) exit 1 ;; esac
  mkdir -p "$product" "$CONTEXTURE_STATE_DIR"
  printf '{"application":"%s","version":"%s"}\n' "$CONTEXTURE_NAME" "${bundle##*/}" > contexture/config.json
  printf '{"format":"contexture/1","schemaVersion":"%s","repo":"%s","products":["%s"],"roots":{"%s":["."]}}\n' \
    "${bundle##*/}" "$CONTEXTURE_NAME" "$CONTEXTURE_NAME" "$CONTEXTURE_NAME" > contexture/manifest.json
  printf '{"revision":"unindexed","source":"Git"}\n' > "$product/index.json"
  for layer in frontend backend documentation tests; do
    printf '[]\n' > "$product/$layer.json"
  done
  scope=$(printf '%s' "/api/v1/workspaces/$CONTEXTURE_NAME/$CONTEXTURE_WORKTREE/$CONTEXTURE_NAME" | shasum -a 256 | cut -d' ' -f1)
  mkdir -m 700 "$CONTEXTURE_STATE_DIR/$scope"
  printf '{"version":"%s"}\n' "${bundle##*/}" > "$CONTEXTURE_STATE_DIR/$scope/schema.json"
)
```

**5. Start both services and check readiness.** HTTP 204 means the API is ready. Open the portal at the printed address.

```bash
docker compose --env-file /dev/null -f "$bundle/compose.yaml" up -d --wait
curl -fsS -o /dev/null -w '%{http_code}\n' "http://127.0.0.1:$CONTEXTURE_PORT/health/ready"
echo "http://127.0.0.1:$CONTEXTURE_PORT/"
```

**6. Optional agent support.** Run only the blocks for clients you use. The release plugin launches MCP through Docker in the API container for the active Git root. No native host binary is needed. Start Docker and the project's services before connecting.

**Codex**

```bash
codex plugin marketplace add "$PWD/$bundle"
codex plugin add contexture@contexture-local
```

**Claude Code**

```bash
claude plugin marketplace add "$PWD/$bundle"
claude plugin install contexture@contexture-local --scope local
```

**Gemini CLI**

```bash
gemini extensions link "$PWD/$bundle/plugins/contexture"
```

### First upgrade from an unversioned handbook

If `contexture/manifest.json` has `"format": "contexture/1"` and no `schemaVersion`, keep `contexture/products/<product>/` and `contexture/inspector/<product>/` in place. No old release folder or npm registration is required. Skip the empty handbook initialization.

**With npm**, preview the migration from the application Git root.

```bash
npx @solo812/contexture migrate --dry-run x.x
```

Expect `legacy: true`, the registered products and the migration steps from `0.14` through `1.0` to your chosen release. Stop the old service using its original launcher and pause handbook writers. Keep the same checkout and private state location. Then run the upgrade.

```bash
npx @solo812/contexture update x.x
```

**Without npm**, download the new bundle and follow manual steps 1–3 using the original state directory and portal port. Preview from the new bundle.

```bash
node "$bundle/distribution/manage.mjs" plan "${bundle##*/}"
```

Stop the old service and pause writers. After reviewing the plan, run the migration and continue with manual steps 5–6.

```bash
node "$bundle/distribution/manage.mjs" migrate "${bundle##*/}"
```

Restart the host development build to regenerate inspector assets. Check both product links and the inspector before resuming edits. The shared release pin and handbook schema can now be reviewed together in Git.

### Back up and recover

For npm installations, preview a release transition and create a private snapshot before making changes. The backup command prints the snapshot path.

```bash
npx @solo812/contexture migrate --dry-run
npx @solo812/contexture backup
```

To restore, use the numeric folder name from the backup path in place of the example. Restore replaces the current handbook and private state after taking a safety copy. Use the matching installed version.

```bash
npx @solo812/contexture restore 1797383681602
```

### Upgrade or downgrade

Pause handbook writers first. For npm installations, choose **one** command. Replace `x.x` with the published version you want. Downgrades require an explicit target.

```bash
npx @solo812/contexture update
```

```bash
npx @solo812/contexture update x.x
```

```bash
npx @solo812/contexture downgrade x.x
```

For manual installations, save the old bundle path with `old=$bundle`, download and extract the target using steps 1–2, then reuse step 3. Run the migration from the **newer** of the two bundles. Choose `engine=$old` for a downgrade. Review the plan before applying it.

```bash
engine=$bundle
docker compose --env-file /dev/null -f "$old/compose.yaml" stop
node "$engine/distribution/manage.mjs" plan "${bundle##*/}"
```

```bash
node "$engine/distribution/manage.mjs" migrate "${bundle##*/}" &&
  docker compose --env-file /dev/null -f "$bundle/compose.yaml" up -d --wait
```

Repeat the readiness and agent steps for the selected release. The [developer guide](contexture-developer-guide.md#packaged-installations) covers backups, recovery and the reanalysis backlog. Agent hooks never download releases.

### Uninstall

Remove this checkout's Compose deployment and local registration. The command preserves the handbook, private state, backups, downloaded files and shared agent integrations.

```bash
npx @solo812/contexture uninstall
```

For manual deployments, use the existing shell settings and run `docker compose --env-file /dev/null -f "$bundle/compose.yaml" down`.

## How it works

Contexture helps you build a product guide from your existing code, tests, and documentation. Each entry describes something a user can do, like issuing a refund. Your team reviews the rules and links them to the screens, code paths, and tests that explain the outcome.

The next person can search the portal, inspect a button in a development build, or ask Codex or Claude Code. They get the same decision and the evidence behind it, even if they missed the original conversation.

### What would change if we raised the refund limit?

Open **View impact** to compare the rule, the code, and a proposed \$750 limit. At **\$500**, the code already disagrees with the rule. At **\$500.01**, the rule and code agree today, but the proposal would let support issue the refund.

![View impact highlights the mismatch at $500 and the new outcomes under a proposed $750 limit.](assets/screenshots/explorer-impact.png)

[Trying a limit](docs/explorer-delivery.md#interpret-a-path) leaves the policy and code untouched. You can fix the existing bug separately from deciding whether support should issue larger refunds.

## Try the demo

In [Fieldwork](examples/monorepo/README.md), two apps share notification code. Why does one queue a receipt while the other skips a visit confirmation? Try it locally with Git and Docker Compose v2. No coding agent or API key is required.

```sh
git clone https://github.com/solo812/Contexture.git
cd Contexture/examples/monorepo
docker compose up --build --wait
docker compose exec -T contexture node /verify.mjs
```

1. Open [Dispatch](http://127.0.0.1:24880/dispatch). Leave the default contacts in place and choose **Save visit**.
2. With the button focused, press **Alt + Shift + C**. The Contexture inspector opens beside the app. Read **Business rules** to see why the visit was saved without a confirmation.
3. Open [Billing](http://127.0.0.1:24880/billing), choose **Record payment**, and inspect that button. Which contact does it use?

The demo sends no email and processes no payments. [Open the full portal](docs/get-started/README.md#3-follow-a-decision) to explore the product guides. When you’re done, run `docker compose down` in the same directory.

**No Docker?** [Run the sample checks with Node.js](docs/get-started/README.md#1-prepare-your-computer) or [read the product guides on GitHub](examples/monorepo/contexture/products/).

## See Contexture in action

### Why did the confirmation get skipped?

A dispatcher saved the visit successfully. There’s a verified billing contact on the order, but **Dispatch needs a site contact** to send a visit confirmation. The inspector shows that decision right beside **Save visit**.

![Dispatch shows a saved visit and a missing site contact warning. The inspector explains why nothing was queued.](assets/screenshots/fieldwork-dispatch.png)

### Why did the receipt get queued?

**Billing uses the verified billing contact.** Both apps call the [same notification function](examples/monorepo/packages/notifications/Features/Delivery/policy.mjs). Each app chooses who qualifies. [Compare the two calls](docs/showcases.md#one-policy-two-recipients) before changing the shared code.

![Billing shows the same contact settings. The inspector explains why Record payment queues a receipt.](assets/screenshots/fieldwork-billing.png)

### What else could a change break?

Open **Shared code** to compare the rules for each feature that uses a function. In this [larger fictional example](tests/explorer-fixture.mjs), 52 features use one notification policy. Scheduling a visit can send a confirmation. Canceling a visit must stop reminders already in the queue.

![The 52 known uses of NotificationPolicy are grouped by expected behavior, including site contact, billing contact, and suppress delivery.](assets/screenshots/explorer-callers.png)

### Has anyone tested the missing contact?

In Dispatch, open **Schedule a visit → Tests** and select **missing-contact**. The [linked test](examples/monorepo/apps/dispatch/Features/Visits/tests/save.test.mjs) checks that the visit is saved with a warning when only a billing contact is available. **Not run** means Contexture has no recorded result for that check on this revision.

<p align="center">
  <img src="assets/screenshots/fieldwork-test.png" width="640" alt="The test record shows the contact setup, the Save visit action, the exact assertion, and its Not run status.">
</p>

### Who decides whether to change it?

Suppose a dispatcher expected the billing contact to receive a confirmation. They can choose **Report & investigate** in the inspector. The product owner sees the current decision, affected users, related work, and checks that still need verification.

![The review inbox shows a report about Schedule a visit awaiting a decision, with the current recipient rule and seven checks to verify.](assets/screenshots/fieldwork-review.png)

[Follow a sample report](examples/monorepo/README.md#follow-a-report) or see how the team can track a fix through [testing, release, and rollback](docs/fieldwork-pilot.md).

## Ask a coding agent

Codex and Claude Code can use the same product guide as your team. To try a read-only question, open this repository in your agent and paste the prompt below. The sample files are enough.

```text
Read the Dispatch and Billing product guides in examples/monorepo/contexture/products.
Why does a verified billing contact qualify for a receipt but not a visit
confirmation? Cite each rule, the code that chooses the contact, and one
test per app. What would prove delivery? Do not change any files.
```

A good answer points to [saveVisit](examples/monorepo/apps/dispatch/Features/Visits/api/save.mjs) and [sendReceipt](examples/monorepo/apps/billing/Features/Receipts/api/send.mjs). A queued receipt still needs evidence of delivery.

## Use it in your repository

1. [Connect your application](docs/get-started/README.md#5-connect-your-application) and choose which source and test folders to include. Contexture stores the product guide as JSON under `contexture/` in your app’s repository.
2. Run [Document product](contexture-developer-guide.md#start-and-resume-backend-tracing) with your agent. Review the rules, code paths, and tests it links. Flag anything that still needs a product owner’s decision.
3. Open [Product explorer](docs/explorer-delivery.md), enable the optional [development inspector](contexture-developer-guide.md#product-guide-and-inspector), or ask your agent about the feature. Refresh the product guide when the code changes so the next person can pick up where you left off.

The local portal opens with owner access for anyone who can reach it. Keep it on loopback on a trusted single-user machine.

Anyone who can read your repository can read committed excerpts. Keep credentials and private service state outside Git. [Background agent tasks](contexture-developer-guide.md#run-an-agent-task) are off by default. An enabled provider can receive the inputs you select.

## Community

<a href="https://discord.gg/JH9fq9tNr"><img alt="Join Discord" src="https://img.shields.io/badge/Join%20Discord-5865F2?style=for-the-badge&amp;logo=discord&amp;logoColor=white" height="32"></a>
<a href="https://github.com/solo812/Contexture/discussions"><img alt="GitHub Discussions" src="https://img.shields.io/badge/GitHub%20Discussions-24292F?style=for-the-badge&amp;logo=github&amp;logoColor=white" height="32"></a>

Say hello in [#general](https://discord.com/channels/1581887158548037705/1581887160058122242), bring a setup question to [#help](https://discord.com/channels/1581887158548037705/1581905622528430121), or share a feature you traced in [#showcase](https://discord.com/channels/1581887158548037705/1581905722806116412). [Need a fresh invite?](docs/community.md#discord)

- [Setup guide](docs/get-started/README.md) · [Vision](vision.md) · [Known issues](issues.md) · [All guides](docs/README.md) · [Developer and operator guide](contexture-developer-guide.md) · [CLI and MCP](contexture-developer-guide.md#cli-mcp-and-http-reference)
- [Report a bug or request a feature](https://github.com/solo812/Contexture/issues/new/choose) · [Report a security concern privately](SECURITY.md)
- [Contribute](CONTRIBUTING.md) · [Releases](https://github.com/solo812/Contexture/releases) · [Changelog](CHANGELOG.md) · [Release process](docs/releases.md) · [Contexture Internal Use License](LICENSE)
