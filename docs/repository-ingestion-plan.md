# Repository attach, crawling, imports, and annotations plan

**Current discovery.** [Assess](../plugins/contexture/skills/contexture/references/assessment.md#markup-contract) reads strict JSON in adjacent HTML comments and checks placement attributes. It reports candidates and optionally checks record IDs. The generalized source adapters and typed annotations below are future work. A host may keep its reviewed routes in a sidecar without modifying template comments.

[Build roadmap](../initial-build-md.md) · Phase 1 · [Data stores](data-stores-plan.md)

## Working Git path

Use [onboarding](onboarding.md#attach-a-consuming-app) for the supported `contexture apply` workflow. Choose HEAD, the staged index or an explicit working-tree assessment. The [tracing queue](../contexture-developer-guide.md#start-and-resume-backend-tracing) records reviewed source groups, claims, deadlines and unresolved gaps. The read-only Indexing view summarizes work and external job observations. An inventory entry alone cannot prove execution. The [monorepo test](../tests/monorepo.test.mjs) rehearses first-use generation and refresh on disposable copies of both products.

## Attach and rebuild

The following registration and scanner contract extends the existing CLI. Expiring plan hashes, the proposed configuration file and generalized import activation remain targets.

1. Run `contexture attach --repo <path> --plan` or select an approved worktree in the UI. Detect repo root, portable alias, worktree, HEAD, configured products, existing instructions/hooks, scan roots, ignore rules, and Git object access. Show the proposed target repo diff, effective scope and exclusions. Keep source mounting and host-side edits separated.
2. Apply an expiring plan hash with `--apply` or owner confirmation. Register idempotently, apply only approved managed instructions, and enqueue an initial bounded scan. Verify those side effects on retry and reuse the scan key for the same worktree and inputs. Permit detach/uninstall of owned sections alongside an independent decision on retained local state.
3. Walk approved roots and read eligible Markdown, including tracked docs and allowed dirty drafts. Apply Git ignore and explicit denies even where the file is tracked. Skip Git metadata, dependency, build, cache and generated outputs by default. Canonicalize and revalidate opened paths, reject external symlinks, enforce file count, size, parser resource and time bounds. Report skip classes without contents.
4. Discover front matter, headings, IDs, anchors, metadata comments, Mermaid blocks, relative links and source citations. Verify indexes against a consistent input manifest. Track file, backlinks and symbol dependencies. On a change, reparse the affected set, reconcile source moves/deletions, stale ambiguous matches, and stage a new snapshot. Never write imported data back during a scan.
5. Add a manual rebuild first, then debounced watch and supported hook signals. Coalesce jobs across sessions. Present parses, skips, unresolved links, duplicates, warnings, product counts, failure reason, retry/cancel and last good timestamp. Use the atomic activation contract from the data-store plan.

## Registration contract

Use `contexture/manifest.json` for the repository key, product keys and relative scan roots. Keep planned source ownership, exclusions and placement metadata separate from the manifest schema. Keep host mounts, instance origins, credentials and checkout aliases in the local registry. Put route and placement mappings under the configured mapping root with stable screen/placement keys, optional parent, product, matcher and reviewed source evidence. Validate config schema and forbid repo files from widening an owner-configured mount or allowlist.

## Format adapters and review

| Input | Work and success check |
|---|---|
| Markdown folder and visual HTML | Extract readable text while preserving original source references. Retain valid document anchors and allowlisted relative assets; report external or broken references. Record original canonical HTML when it owns exact rule wording. Sanitize rendered output. |
| CSV and XLSX | Offer worksheet and column mapping, type/ID, owner/product scope, duplicate and linked-file preview. Preserve stable IDs, original row/sheet/anchor and values. Read bounded macro-free data, with no formula execution or external file fetches. |
| FD workbook | Inventory Start, feature index and rule sheets, architecture and agent rules, TODOs, notes, gaps, checklists and job metadata. Use existing readers/validators if they preserve anchors and fidelity. Treat exact repo rule sources as authoritative. Decide local ownership or external links for work items before importing. |
| Source annotations | Read supported comment tokens from Rust, C#, JS/TS, JSX/TSX, Razor, HTML, SQL and configured supported forms. Bind to verified symbols, routes, stable selectors or source locators. Never match sample annotations in ordinary strings. |
| Candidate discovery | Start with deterministic headings, IDs, links and static code anchors. Preserve original provenance, extraction method and confidence context. Show proposed records/links separately. Accept, edit, merge or dismiss with explicit human promotion. Preserve prior decisions by source identity, requiring review for material changes. |

Expose `ctx: implements`, `supports`, `invokes`, `renders`, `placed-on`, `enforces`, `verifies` and `covers` mapped to typed graph relations. Validate targets, qualifiers, scope, duplicates, malformed comments and conflicts. Unmatched targets yield findings. Re-resolve line ranges and verified locators on movement and support reviewed mappings outside source for generated or ambiguous files. Treat fetched text as data. Any later model extraction is explicit per project, limited to approved inputs and declared destinations, with the same review rules.

## Migration datasets

Run the [workbook migration plan](workbook-migration-plan.md) on the actual FD workbook, including records after declared table ranges and missing or incomplete cached formulas. Keep notes and source relationships with row/cell provenance. Workbook input is never executable or automatically promoted. Produce deterministic dry-run statistics, then reconcile mapping and next-step disposition before activating the FD snapshot.

## Work items and checks

1. Deliver plan/apply and two-worktree fixture, then Markdown/HTML and canonical link resolution, then XLSX/CSV and review, then source and test annotations.
2. Run reattach and uninstall with pre-existing managed instructions and hooks. Exercise tracked denies, external symlinks, malformed workbook, archive expansion bounds, missing assets, duplicate IDs, dangling links, move/delete, staging rollback and review persistence.
3. Verify the workbook import on the expected scale with parsed rows, unmatched record/column report, and an owner-reviewed coverage summary. Future spreadsheet publishing requires a separate owned-sheet contract.

[Attach and crawl requirements, CTX-002–013 and 104–107](acceptance-catalog.md)
