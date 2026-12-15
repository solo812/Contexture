# Local application onboarding

The default service reads a single application's `contexture/` directory. Source remains in its own Git tree. The [host adapter](../plugins/contexture/skills/contexture-maintain/scripts/apply.mjs) writes relative paths, SHA-256 digests and a first feature map. Curated explanations can include selected code and test excerpts. Anyone who can read Git can see these files.

## Choose a starting point

Use a committed application checkout for the working service. To try Contexture without attaching an application, run the [Fieldwork example](owner-workflow.md#local-example). Its two products use a shared notification module, the [development inspector](host-embedding-plan.md) and a separate sample service.

## Start Contexture

Use Rust 1.92 or later, Git, Node 22.14 or later and npm. From the Contexture checkout, replace the host and product keys below. Multiple products can share the same repository key. Omit the include flags to use all eligible paths.

```sh
export CONTEXTURE_HOST_ROOT=/path/to/application
cargo build --locked
cargo install --locked --path . --root "$HOME/.config/contexture"
export PATH="$HOME/.config/contexture/bin:$PATH"
(cd web && npm ci && npm run build)
contexture apply --root "$CONTEXTURE_HOST_ROOT" --repo my-suite --product my-product --include src --include tests
node tools/run.mjs
```

The launcher defaults to the parent application when installed under `third-party/contexture/`. Open [Contexture](http://127.0.0.1:4780/) or use [Open Contexture.command](../Open%20Contexture.command) on macOS. Handbook links open directly. Anyone who can reach the service has owner access. Keep it on loopback on a trusted single-user machine.

For a complete installation follow the [developer guide](../contexture-developer-guide.md). Once applied, run `./contexture.rebuild.sh --dry-run` to preview, then `./contexture.rebuild.sh` for Compose or `./contexture.rebuild.sh --native` for a managed local build. Both require the Codex and Claude Code CLIs and install the release CLI, plugin, hooks, skills and host guide. Stop a manually launched process before reusing its port. The image runs the same Rust service with the host handbook and private state mounted separately. Run the Git adapter on the host.

## Attach a consuming app

`contexture apply` creates `contexture/manifest.json` and one product folder. Repeat with another product key and its own roots for a second product. When the manifest lists multiple products, set `CONTEXTURE_PRODUCT` to a registered key before CLI reads, refreshes and hooks. For example, run `export CONTEXTURE_PRODUCT=my-product` in the calling shell. The worktree key is computed locally from the canonical checkout path. Never put machine paths or credentials in the manifest.

- For an opted-in workspace run `contexture apply --root APP --product PRODUCT` to refresh HEAD, or add `--staged` for the Git index. Repeating unchanged input makes no writes. The source map groups files by feature folder or top-level directory. Review affected claims and missing callers manually.
- Check `contexture status --root APP` and `contexture context --root APP --query TERM`. In the portal review evidence, update a description, or submit a business-rule proposal. **Review changes** shows the current text, proposed wording and reason. For the initial imported rule, verify the source and select **Confirm this baseline**. Later proposals require individual confirmation. Owner acceptance is separate from implementation and release.
- Review the host diff and use the [maintenance checks](../plugins/contexture/skills/contexture-maintain/SKILL.md) before committing. No Git hook is installed automatically. The Git adapter also supports an explicit `--working-tree` assessment. Keep uncommitted observations distinct from committed evidence.

## Persist reviewed catalog drafts

The plan returns a scoped inventory ID, candidate source paths and counts for documents, operations, features, business rules, screens, endpoints and tests. A named path indicates where to investigate. Have the agent trace one outcome and inspect its source before writing a [draft JSON file](../plugins/contexture/skills/contexture/references/drafts.md). Use the inventory ID from the plan and the returned proposal ID in the review command.

```sh
contexture refresh
contexture plan
contexture propose --inventory <inventory-id> --file /path/to/draft.json
contexture proposals
contexture review <proposal-id> accept --reason "Verified the source and wording"
contexture records
```

Replace the angle-bracket values before invoking those commands. Use `reject` to decline a draft. The service verifies workspace, inventory and evidence path. The owner verifies meaning, wording and precise source locators. Refresh before reviewing changed source. The service rejects acceptance after a refresh moves the inventory or after a competing draft updates the same record. Previously accepted records remain readable with their reviewed fingerprint and a freshness flag.

## Install the agent plugin and refresh hooks

The rebuild registers a packaged local marketplace and verifies both clients. Use the following manual alternatives only for a direct source installation.

- **Claude Code.** Load this local plugin with `claude --plugin-dir /absolute/path/to/Contexture/plugins/contexture`. Use `/contexture:contexture` to start the skill. [Claude Code plugin reference](https://code.claude.com/docs/en/plugins/manifest-reference)
- **Codex.** Add this checkout as a local plugin marketplace and install **Contexture** from that source in the desktop app. Its catalog lives in `.agents/plugins/marketplace.json`. For CLI marketplace setup run `codex plugin marketplace add /absolute/path/to/Contexture`. In the local Plugins Directory choose the **Contexture** marketplace and install **Contexture** (`contexture@contexture-local`). Start a fresh local Codex chat on the project and ask for the business operations in the selected workspace. Review and trust the hook in the client before enabling it. [OpenAI local plugin and hook guide](https://developers.openai.com/plugins/build/plugins)
- **SessionStart.** For local sessions that inherit your configured PATH, set `CONTEXTURE_SESSION_HOOK=1`. The hook reads readiness for an already attached folder and provides a short pointer. It leaves files, inventory and review state alone.
- **Watch committed changes.** `contexture watch --root APP` periodically refreshes the selected Git product. Use the staged assessment for a commit candidate.
- **Optional Git trigger.** For apps also using Git, call the [post-commit wrapper](../plugins/contexture/hooks/post-commit.sh) from an existing hook in an opted-in checkout. It uses the installed CLI to refresh the selected Git snapshot. The integration does not install or rewrite hooks in a consuming app.

Both packages include the read-only stdio bridge. It exposes `get_handbook_authoring_contract`, `get_product_context`, `list_documentation_workspaces`, `get_documentation_plan`, `list_documented_records`, `search_catalog` and `get_catalog_record` with the same local scopes as the portal and CLI. The installed bridge uses `~/.config/contexture/bin/contexture` or `CONTEXTURE_BIN` and requests the agent role. A shell can also supply an explicit `CONTEXTURE_TOKEN`. The skill can use the CLI if MCP is unavailable. Proposal submission and owner review use the CLI or portal.

## Publish and preview an operation catalog

Run `contexture publish-catalog` as the owner with a reviewed graph file and a reason. Use `contexture catalog` to read the resulting catalog. The [Contoso catalog fixture](contoso-catalog.md) illustrates a typed graph. Use the [monorepo](owner-workflow.md#local-example) for the current authenticated reader. To open the public sample without a token, set `CONTEXTURE_PREVIEW_SCOPE` to the exact sample `repo/worktree/product` printed by `contexture status` and restart Compose. The preview reads pinned published sample records. Use authenticated access for actual customer or engineering workspaces.

## HTTP entry points

Requests use `Authorization: Bearer …`. `GET /api/v1/workspaces` lists the available scopes and returns the caller role. The scope prefix is `/api/v1/workspaces/{repo}/{worktree}/{product}`, using the exact keys returned by discovery. The explorer and tools require the Git-backed service.

| Method | Suffix | Purpose |
|---|---|---|
| GET | (scope prefix) | Active local inventory metadata. |
| POST | (scope prefix) | Owner attachment check for the bound product. Use the host adapter to initialize. |
| POST | `/inventories` | Verify a matching inventory. A different tree requires a host refresh. |
| GET | `/plan` | Documentation prompts, sample paths, tracing summary when available and accepted counts for current inventory. |
| GET | `/telemetry?id=…` | [Optional scoped telemetry](diagnostics-plan.md) for a record. |
| GET, POST | `/proposals` | List by state or submit draft against an inventory. |
| POST | `/proposals/{id}/review` | Owner-only accept or reject, with reason. |
| GET | `/records` | Accepted records, reviewed inventory and current status. |
| GET | `/context`, `/context/search`, `/context/captures/{digest}` | Current handbook, search and a captured baseline. |
| POST | `/context/lookup` | Scoped record, evidence or trigger lookup. |
| POST | `/context/import`, `/context/create`, `/context/edit` | Owner capture import, new record or versioned field edit. |
| GET, POST | `/context/proposals` | List or submit handbook proposals. |
| POST | `/context/decide`, `/context/rule-review` | Owner decision on a pending proposal or mapping. |
| GET, POST | `/context/publication` | Owner inspection or approval of separate customer wording. |
| GET, POST | `/catalog` | Read the scoped graph or publish a reviewed replacement as owner. |
| POST | `/context/explore` | [Scoped directory and current record](explorer-delivery.md#read-contract) with filters and snapshot-bound pages. |
| GET, POST | `/context/studio` | [Typed records and coverage](studio-delivery.md#scoped-api), owner preflight and decision. |
| POST | `/context/studio/runs` | Submit criterion observations with the scoped runner credential. |
| GET, POST | `/context/cases` | [Review inbox](cases-delivery.md#http-contract), reports and authorized transitions. |
| POST | `/context/cases/receipts` | Scoped runner, reviewer and release evidence. |
| GET, POST | `/context/tasks` | [Owner-only private queue](../contexture-developer-guide.md#run-an-agent-task), requests, change subscriptions and cancellation. |
| GET | `/context/indexing` | Read trace status, job definitions and permitted observations. |
| POST | `/context/indexing/observations` | [Scoped runner sync or run receipt](../contexture-developer-guide.md#indexing-and-external-evidence). |

Stop the native process with Ctrl+C. The Compose service can be stopped by its service name. Preserve the tracked handbook and its matching private state.

## Run the smoke checks

After building the binary, run `node --test tests/onboarding.test.mjs tests/json-workspace.test.mjs tests/maintenance.test.mjs`. The fixtures exercise initial registration, product selection, hooks, capture imports, Git snapshots, private decisions and a real server restart. Use the [verification plan](verification-plan.md#redesign-proof) for authoring, coverage, agent tasks, incident review and placement checks.
