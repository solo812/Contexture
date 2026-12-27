# Changelog

## 1.9 (unreleased)

- Upgrading Contexture refreshes enabled inspectors across the checkout and rebuilds existing development assets. An edited integration stops the upgrade for review. The inspector keeps each product’s settings and route map.
- New guides use the packaged release derived from the software manifest. The widget label and script URL use that same release with a zero patch. Local Docker builds use the manifest release as their image tag.

## 1.8

- Every agent session starts with the guide records that no longer match the code, until they are dealt with.
- An agent can no longer finish or commit while its own changes leave guide records out of date. It corrects each record or runs `agent.mjs resolve` with a reason that is saved in the record. Older problems and other people's changes are listed without holding it. See [how to settle records](contexture-developer-guide.md#settle-the-records-a-change-leaves-behind).
- Records marked as checked without new wording or a reason are reported, and so are quotes that are no longer in the code. `evidence.mjs --confirm` now needs `--reason`.
- Git worktrees follow the opt-in of their main checkout. Session start says so when the checks are off.
- Drift reports show the reviewed commit, later commits and changed lines for each stale record. Running `drift.mjs` directly now prints the report instead of nothing.
- Save a full handoff in a to-do with several lines, a next action and verification steps.
- Look up a file that Contexture does not index, such as a Makefile, and see the records that name it.
- Recognize NUnit constraints, FluentAssertions, raw strings and expression-bodied C# tests.
- Treat ASP.NET addresses with written-out defaults as the same page. Find pages behind delegated actions and more named controls.
- Keep files, tests and screens with a written feature after its rule page is removed. A refresh no longer creates an empty twin feature.
- Prompts that only steer an agent no longer add unrelated records.

## 1.7

- Check Codex hook trust, registration and workspace access independently during installation and inspection. Recover verified legacy registrations and missing generated references when safe.
- Add optional illustrated HTML details to a feature or business rule from Overview. Paste images directly into the editor.
- Find features and their rules in linked folders. Upgrades queue business names for coded titles while retaining stable IDs.
- Supply relevant features, rules, tests and detail excerpts on matching agent prompts. Refresh code and test references for standalone rules after a source page is removed.

## 1.6

- Write business rules in the product’s own terms. Documentation coverage flags likely implementation details for review. The Oceanside Realty guide now describes what buyers, brokers and partners can expect.
- Upgrading from 1.5 automatically regenerates business rule titles and wording with the local Codex or Claude Code client. Protected rules retain their wording and get drafts for review. [Choose a client or disable model calls](contexture-developer-guide.md#regenerate-selected-guide-fields) before upgrading.
- Use one portal for each product. Product guide and Product explorer are merged into a single sidebar, search box and record page. Records open on Overview, Implementation, Verification, Related, History or AI & source data, and older explorer links open the matching part. Workspace tools sit in the same navigation: Run evidence under Tests, Reported discrepancies and Stakeholder requests under Needs attention, and Record studio, Agent tasks and Indexing under Work and maintenance.
- The portal now follows relationships for the reader. Screens open with the tasks, features and rules that apply there. Rules show where they apply, why and how they are checked. Terms show where they are used and which records still say an avoided word. Coverage adds a filterable findings list. Search filters rules by screen and suggests the preferred term. Back returns to the page you came from, with its filters and scroll position.
- Type the relationships between guide records, such as a rule that governs a feature or a test that verifies a rule. Existing links are read as typed relations where their kinds allow only one. Add team constraints in `contexture/ontology.json`, and define the product's words, aliases, retired words and code names as glossary terms. See [relationships, constraints and the glossary](contexture-developer-guide.md#relationships-constraints-and-the-glossary).
- Open an interactive relationship map, glossary and findings list inside MCP Apps clients such as Claude with the `explore_product_ontology` tool.

## 1.5

- Run GitHub Pages and software publication through one pipeline after shared checks. Documentation-only pushes and manual site rebuilds skip software publication.
- Use the Facet logo and blue theme across the portal, inspector, client icons, guides, screenshots and offline examples.
- Follow a showing from the calendar to the server in the [interactive notice example](docs/showcases.md#a-showing-exactly-24-hours-away).
- Show the inspector version below the hover switch. Drag the icon to either side to dock it as a tab, then pull inward to show the switch again.
- Connect Claude Code, Codex, Gemini CLI and other local clients with the [MCP guide](docs/mcp/README.md). Check the workspace and try a read-only lookup.
- Include the missing `signatures.mjs` helper in the native CLI so workspace setup and refresh can run without a separate plugin installation.
- Rename the real estate demo to [Oceanside Realty](examples/real-estate/README.md). New labs use the `oceanside-realty` repository and `contexture_oceanside_realty` MCP server. [Keep an older lab](examples/real-estate/README.md#resume-or-reset) with its matching release.

## 1.4

- Only locked rules need approval. Save unlocked rules directly. Lock and unlock a written rule without a passcode. Review proposals and history on the rule, and see the pending count under Business rules.
- Add an opt-in [deployment audit](docs/deployment.md) for consuming applications, with a standalone script, GitHub Action and Azure Pipelines template.

- Protect critical rules before mapped edits. Compare revisions in the portal, require a human decision, retain approval history and check staged changes and releases.
- Sign protected file decisions with an approval passcode. The hook, staged check and release audit reject anything unsigned. Approvals from earlier 1.4 previews need a fresh decision.
- Protect every file that implements a rule, in every worktree of a registered repository. Put `!` before a path to leave it open.
- Let agents run tests, builds and Git. Undo an unapproved change to a protected file and keep a copy of the attempt.
- Browse a light product map, inspect linked rules in running apps and discuss requests with priority, replies and owner completion.
- Explain supported test declarations and assertions separately from runner observations.
- Run the real estate demo on Node and Python, with 100 synthetic listings per product, an isolated guide, agent launchers and browser verification.
- Maintain this project through its own headless guide. The model remains backward-compatible at the record level. Use the 1.4 migration and matching clients before relying on protection.

## 1.3

- Publish the CLI and promote its npm tag directly from GitHub Actions with trusted publishing. The data format is unchanged.

## 1.2

- Stage the first npm publication for owner approval. Check the published package integrity before promoting Docker images and the GitHub release.

## 1.1 (images only)

- Use generic owner labels in workbook imports and documentation. Existing named reviewer columns remain protected. The JSON format is unchanged.
- Run automated checks only for pull requests and pushes to `main`.

## 1.0

- Install Atlas and the API through npm or a verified release archive. MCP runs in Docker. Agent hooks no longer check for updates.
- Pin team versions, back up JSON data, migrate forward or backward and queue missing context for reanalysis. Stop earlier services before adopting an existing 0.14 handbook. See the [upgrade instructions](docs/operations.md#upgrade-or-downgrade).
- Search titles with spelling tolerance and aliases. Refresh Atlas as product knowledge changes.
- New releases use the [AGPL-3.0-only](LICENSE). Previously granted MIT rights remain unchanged.

## [Before the first release](docs/releases.md)

The early development builds introduced a Git-backed product handbook, the local portal, a development inspector and integrations with Codex and Claude Code. [Fieldwork](examples/monorepo/README.md) demonstrates how two applications use the same notification policy.
