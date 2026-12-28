# Changelog

## 1.11 (unreleased)

- Codex and Claude Code use the same Contexture plugin build. A plugin refresh replaces a Claude marketplace of the same name from another source, such as the GitHub repository, with the project's local one. Projects whose Claude install goes with the old marketplace are named. If the switch fails, the old marketplace and plugin are put back.
- The development watcher is now `tools/watch-plugins.mjs`. It reloads Codex and Claude together and retries until both have the new build. Starting it stops a watcher left from the old Codex-only `watch-codex.mjs`.
- Session start shows the guide backlog as one line when its numbers change: guide records out of date, source files without a record and upgrade tasks. It says nothing is broken and what to ask to start. Agents mention the backlog once and start on it only when asked.
- A file that another session's command deleted, with `rm`, `git rm` or `git mv`, is no longer reported to your session at the end of a turn.
- An update no longer stops when the previous release's folder is missing. It stops the old service by its project name. If the new release fails after starting, the guide is restored and the service stays stopped, with the command to reinstall the previous release, rather than running the new release on the old guide.

## 1.10

- Get out of any lock from your own terminal with `contexture unlock RULE_OR_FILE`, `contexture unlock --all` or `contexture checks off`. No passcode, service or Docker is needed, and each command says how to undo it. Agents and builds cannot run them. A committed unlock appears in the pull request and passes the release check as the owner’s decision. See `docs/unlocking.md`.
- Approvals are gentler. One lasts until the rule change is committed, and only a change to the rule itself asks again. Linked rules, file contents and scope no longer reopen a review. The confirmation sentence ignores case and spacing.
- The end-of-turn messages in Codex and Claude Code say plainly what happened and whether anything is needed. Matches the agent already checked are not repeated.
- Approval passcodes, signing keys and the list of approvers are gone. To approve a protected change, type the sentence the page shows, such as “rule TOUR-01 protection overwritten”. The decision is recorded under your Git email. An existing `contexture/approvers.json` is ignored, and the upgrade to 1.10 deletes it. Earlier decisions stay in each rule’s history.
- A lock is now the rule's own `Locked` field (`yes` or `no`). Lock and Unlock in Contexture, and `contexture lock` or `unlock`, change that field and add a line to the rule's history, so the pull request shows it. A rule without the field is locked when it lists protected files. The lock entries in `index.json`, their private copy and `business_protections.yaml` are gone, and so are the lock suggestions.
- Upgrading to 1.10 removes every old lock and writes `"Locked": "no"` on rules the old system locked. Lock them again in Contexture if you still want them locked.
- A change to a locked rule or its files still needs an approval in Contexture. The agent hook and the Git commit check stop it and open the review page. The approval records your Git email, when you opened the review and when you approved it (UTC), and your description if you wrote one.
- Approving, locking and unlocking a rule are fast again with the service in Docker on a Mac. They took about 5 seconds, because the service wrote its guide snapshots in thousands of small pieces. The page no longer fails with “read …tour-01.json” when Git's commit check rewrites a rule at the same moment.
- The commit check names each out-of-date record by its kind, Rule ID or key, and title, such as “Business rule TOUR-02 - Too little notice”, and names the changed file once.
- The commit check no longer mixes up two products that use the same rule ID. Before, a review could open, and an approval could be recorded, on the other product's rule.
- The release and deployment audits report each protected change with its recorded decision. A change without one is a warning for the pull request's reviewer and no longer fails the check; `audit.mjs --strict` restores the failure. They report the recorded email and note when it differs from the author of the commit.
- An agent that runs with nobody at the screen can change protected rules that were named when it was started: `agent.mjs run --allow-protected business-rule:KEY --reason "why" -- COMMAND`. For other protected rules it leaves a proposal. See [unattended runs](contexture-developer-guide.md#change-a-protected-rule-with-nobody-at-the-screen).
- Set up any project on any computer with `npx @solo812/contexture up`. It asks nothing, uses the version your team committed and is safe to repeat.
- Coding agents notice at session start when a project’s Contexture is missing, stopped or on another version than the team’s, and ask once before running that command. Declining is remembered on that computer. For a newer release they show what would change and ask before upgrading.
- Each checkout gets its own Docker project and a free port automatically. Ports of stopped projects stay reserved.
- `contexture/config.json` can share a preferred port and an offline choice.
- One plugin serves every project on a computer. An older project no longer replaces it with an older plugin, and a plugin you already have is not installed twice.
- The plugin’s live tools work without a native build when it is added directly from the repository. They say what to run when Contexture is stopped.
- Installing on another computer never regenerates shared guide records.
- An upgrade leaves no files of older versions behind. It removes older release folders and inspector builds, and keeps and names anything Contexture did not make.
- A guide file that cannot be converted no longer stops an upgrade. It stays as it was, and `contexture/<version>/conversion_errors/` says why and what to do. See [conversion errors](contexture-developer-guide.md#work-through-conversion-errors).
- Upgrade tasks can be listed and closed with one command. A person can accept the existing wording of all rules that are not protected. The list keeps who did it and when.
- A deleted upgrade task list comes back at the next upgrade with the unfinished tasks only.
- Upgrading erases old approval passcodes from the project, the computer and its recovery snapshots. Past decisions stay in each rule’s history.
- Release authors can add steps that rewrite guide files. A release without an upgrade step fails its checks.
- Backups share disk space with the originals where the file system allows it.
- When two branches or worktrees change the same feature, the agent reads the merged code and writes the guide record again. This covers merges, rebases, squashes and changes to different files. Conflicts in guide files are cleared for it, and nobody has to compare versions. See [merged guides](contexture-developer-guide.md#reconcile-a-guide-changed-on-both-branches).
- A sensitive change opens a warning in your browser with the rule, the code before and now, and what uses it. It walks you through every affected rule in one sitting. Your answers are saved with your name in the rule’s history. See [sensitive changes](contexture-developer-guide.md#handle-a-sensitive-change).
- Commits you make yourself are checked too. Setup adds a Git check that waits for your approval when a protected rule is broken by hand. It never replaces another hook, and `agent.mjs commits off` removes it.
- Agents ask for decisions inside the session with `agent.mjs ask` and continue when you answer. The commit does not ask again unless something changed.
- A code map follows each change through constants, functions, endpoints and screens, in the front end and the back end, to find every rule and record it affects.
- Agents plan a change against all its rules before the first edit, update its records in one step and have the whole change reviewed once before the commit. A reason copied from another record is refused. See [how to plan and review a change](contexture-developer-guide.md#plan-and-review-a-change-as-a-whole).
- `agent.mjs gaps` lists the source files, and the functions of large files, that no guide record describes. An agent works through them in the background, and either writes a record or sets the file aside with a reason. Its commit waits for changed files that have neither. `gaps --check` does the same for a pull request. See [source that no record describes](contexture-developer-guide.md#find-source-that-no-record-describes).
- `agent.mjs pin` stores a hash for files that a rule only names, so a later edit is noticed. A pin never says that the rule was reviewed.
- Protected rules that were changed outside an agent are reported at the next session with the commit that did it.
- A commit you make yourself says at once which guide records it leaves out of date. It refreshes what needs no judgment and asks whether to update the rest with your coding agent, commit anyway or cancel. See [commits and records](contexture-developer-guide.md#commit-code-that-leaves-records-behind).
- Session start and `doctor` say when the guide, the plugin and the local service are on different versions, with the command to run. Sample labs prepared by an older version stop with the next step instead of failing later.
- Generated guide files are saved in many small files and nothing is saved twice, so branches that change different code rarely conflict in them. When they do, the agent’s merge step writes these files again. The upgrade removes the old large files. See [what is saved](contexture-developer-guide.md#solution-diagrams).
- An agent is reminded once when it stops with unsettled records. The commit is what waits for them.
- A coding agent that cannot be set up no longer undoes a working installation. Missing or stopped Docker gives a plain instruction.

## 1.9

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
