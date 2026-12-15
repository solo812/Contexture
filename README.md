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

On new or forked threads, the plugin checks [release tags on GitHub](contexture-developer-guide.md#update-the-plugin-from-main) and asks before updating. Set `CONTEXTURE_UPDATE_CHECK=0` in the client environment to skip the network check.

## Community

<a href="https://discord.gg/JH9fq9tNr"><img alt="Join Discord" src="https://img.shields.io/badge/Join%20Discord-5865F2?style=for-the-badge&amp;logo=discord&amp;logoColor=white" height="32"></a>
<a href="https://github.com/solo812/Contexture/discussions"><img alt="GitHub Discussions" src="https://img.shields.io/badge/GitHub%20Discussions-24292F?style=for-the-badge&amp;logo=github&amp;logoColor=white" height="32"></a>

Say hello in [#general](https://discord.com/channels/1581887158548037705/1581887160058122242), bring a setup question to [#help](https://discord.com/channels/1581887158548037705/1581905622528430121), or share a feature you traced in [#showcase](https://discord.com/channels/1581887158548037705/1581905722806116412). [Need a fresh invite?](docs/community.md#discord)

- [Setup guide](docs/get-started/README.md) · [Vision](vision.md) · [Known issues](issues.md) · [All guides](docs/README.md) · [Developer and operator guide](contexture-developer-guide.md) · [CLI and MCP](contexture-developer-guide.md#cli-mcp-and-http-reference)
- [Report a bug or request a feature](https://github.com/solo812/Contexture/issues/new/choose) · [Report a security concern privately](SECURITY.md)
- [Contribute](CONTRIBUTING.md) · [Releases](https://github.com/solo812/Contexture/releases) · [Changelog](CHANGELOG.md) · [Release process](docs/releases.md) · [MIT license](LICENSE)
