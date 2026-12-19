# Contexture guides

## Set up your application

- **[Install Contexture](get-started/README.md)** — start Docker services, verify the installation and document your first feature.
- [Connect your coding agent via MCP](mcp/README.md) and check that Claude Code, Codex or Gemini CLI can find your rules and test results.
- [Install without npm](manual-install.md) — download a release and configure Compose and agent integrations yourself.
- [Manage Contexture](operations.md) — run another checkout, change versions, migrate a handbook or restore a backup.
- [Lock a rule or decide a change](change-approvals.md) on its business rule page.
- [Audit the product guide](../contexture-developer-guide.md#audit-the-product-guide) and review missing or outdated evidence across products.
- [Check rules before deployment](deployment.md) with a standalone script, GitHub Actions or Azure DevOps.

## Explore the product

- [Run the Fieldwork demo](../examples/monorepo/README.md#run-the-whole-example) with fictional data in a separate checkout.
- [Follow a decision](showcases.md) in [Product explorer](explorer-delivery.md) or [investigate a report](cases-delivery.md).
- [Edit records](studio-delivery.md) or [run an agent task](../contexture-developer-guide.md#run-an-agent-task).

## Reference

Open the interactive guides from disk. [File fingerprints](file-fingerprints.html) shows what happens when an editor restores a timestamp. [Merge review](merge-review.html) lets you compare both branches and the combined refund policy.

[Developer guide](../contexture-developer-guide.md) · [Skills](../contexture-developer-guide.md#plugin-and-skills-index) · [CLI, MCP and HTTP](../contexture-developer-guide.md#cli-mcp-and-http-reference) · [Troubleshooting](../contexture-developer-guide.md#running-troubleshooting-and-recovery) · [Community](community.md)

[Contributing](../CONTRIBUTING.md) · [Release process](releases.md) · [Changelog](../CHANGELOG.md)

## Setup in your language

[English](get-started/README.md) · [Español](get-started/es.md) · [Português (Brasil)](get-started/pt-BR.md) · [Français](get-started/fr.md) · [Deutsch](get-started/de.md) · [日本語](get-started/ja.md) · [简体中文](get-started/zh-CN.md)

## Evidence and examples

Read the [Dispatch and Billing handbooks](../examples/monorepo/contexture/), their [shared policy](../examples/monorepo/packages/notifications/Features/Delivery/policy.mjs) and the [plugin verification](../tests/monorepo.test.mjs). The [14 Fieldwork workflows](fieldwork-workflows.md), [rollback exercise](fieldwork-pilot.md) and [Claude and Codex comparison](fieldwork-models.md) use demonstration data. The [pilot criteria](pilot.md) and [study worksheet](fieldwork-study.md) track what still needs independent review.

## Design and planned work

- [Vision](../vision.md) says what Contexture is for, who it serves and what is settled. [Issues](../issues.md) lists every known gap and to-do.
- [Usage coverage](usage-coverage.md) is how real use of the application finds what the crawler missed.
- [Phases and delivery ledger](../contexture_redesign.md#delivery-ledger) · [Acceptance catalog](acceptance-catalog.md) · [Verification plan](verification-plan.md)
- Replacing the FD workbook: [parity matrix](workbook-parity-matrix.md) and [migration and cutover](workbook-migration-plan.md)

Open the [offline gallery](../design/atlas/snapshot/index.html), [FD Maintain demo](../design/atlas/snapshot/FD-Maintain.html) or [incident tour](../design/atlas/snapshot/FD-Maintain-tour.html) from disk. These fictional designs illustrate proposed workflows. For supported behavior, use the [canonical developer guide](../contexture-developer-guide.md#saved-design-and-phase-handoff).
