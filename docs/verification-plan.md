# Contexture verification and handoff plan

Include [JSON persistence and recovery](../vision.md#storage) and [owner acceptance checks](../vision.md#use-cases) in the target release gates.

**Current focused checks.** From the Contexture root run `cargo build --locked` followed by `node --test tests/maintenance.test.mjs tests/json-workspace.test.mjs` for the snapshot, rule review, queue and coverage examples. For the inspector run `node --test tests/placement.test.cjs` and `python3 tests/context_site_test.py BladeTest`. In [the inspector example](../contexture-developer-guide.md#optional-host-integration), verify that one control cannot inherit a sibling's rules, an unapproved origin makes no map request, Escape restores focus, and requests carry the selected ID without page data. The matrix below describes release requirements.

[Vision](../vision.md) · [Known issues](../issues.md)

## Redesign proof

The [delivery log](../contexture_redesign.md#handoff-log) records results by ID. Use the [developer guide](../contexture-developer-guide.md#developing-contexture) for local tests and the [pilot checker](pilot.md) for independently collected migration, access and usability evidence.

Use the [delivery ledger](../contexture_redesign.md#delivery-ledger) and [shared exit gates](../contexture_redesign.md#shared-exit-gates) for new work. For each acceptance ID link the real entry point, actor, fixture, result and reproducible check. Exercise a denied action, changed revision and recovery at the boundary where each can fail. Capture the phone and desktop flow independently of the design archive.

After building the Rust service and web portal, set `CONTEXTURE_TEST_BIN` to the matching binary. Set `CONTEXTURE_PLAYWRIGHT_MODULE` to the installed Playwright entry point and use Chrome for browser checks. Some tests skip without these settings. The [visual contract](../contexture_redesign.md#interaction-and-visual-contract) identifies the design references and the separate implementation captures.

```sh
export CONTEXTURE_TEST_BIN="$PWD/target/debug/contexture"
node --test tests/documentation.test.mjs tests/monorepo.test.mjs tests/onboarding.test.mjs
node --test tests/json-workspace.test.mjs tests/explorer.test.mjs tests/studio.test.mjs
node --test tests/cases.test.mjs tests/tasks.test.mjs tests/pilot.test.mjs
node --test tests/inspector.test.mjs tests/rebuild.test.mjs
node --test tests/studio_smoke.mjs tests/cases-smoke.mjs
node --test tests/fieldwork-workflows.mjs tests/fieldwork-models.test.mjs
```

- Run the [live Fieldwork pilot](fieldwork-pilot.md) with `node examples/monorepo/scripts/pilot.mjs`. Check the nine accounts, [14 restored reader journeys](fieldwork-workflows.md), incident receipts and replay matrix. [Local CLI replay](fieldwork-models.md) verifies six saved prompts and scores without invoking either provider. Start a [private worksheet](fieldwork-study.md) for the human sessions. Keep separate evidence for independent participants and external source approval.
- The [Fieldwork example](../examples/monorepo/README.md) checks distinct policies in two scopes. The [explorer suite](explorer-delivery.md#verification) checks a mapped equality comparison, failures beyond the preview, stale source, filter recovery, focus return and access denial.
- [Studio checks](studio-delivery.md#verification-and-open-gates) cover recovered versions, assertion scoping, stale observations and suspended customer editions. [Case checks](cases-delivery.md#recovery-and-evidence) cover recurrence, required regressions, stale handoff and rollback.
- The [task fixtures](../tests/tasks.test.mjs) use controlled local adapters. These checks cannot establish live model quality, external scheduler behavior, CI isolation, a deployed build or a real user's identity.

Run `node --test design/atlas/archive.test.mjs design/atlas/model.test.mjs design/atlas/cycle.test.mjs` for the reference pack. These tests guard the fictional examples. Real release acceptance needs the scoped workspace, independent roles, verified runner and environment receipts described in [P09](../contexture_redesign.md#p09) and [P10](../contexture_redesign.md#p10).

## Test layers and CI

| Test layer | Required coverage |
|---|---|
| Rust unit and fixture tests | Identity normalization, route specificity, edge type and qualifier validation, explicit rule inheritance, scopes, candidate trust, ranking tiers and exact priority, cursor bounds, workbook source ownership, annotation comment grammar, diagnostic scrubbing and export paths. |
| Workspace storage and recovery | Verify backup and restoration of the Git handbook, private journal and immutable captures as a matched set. Test scoped composite keys, fail-then-recover, two worktrees plus historical lookups, cyclic traversal and high fan-out, attach/scan dedupe, staging rollback, concurrent pointer swaps and optimistic save, retention and restore. |
| Contract and authorization | Validate OpenAPI/TypeScript compatibility and equivalent MCP payload scope. Exercise schema validation, request limits, owner/editor/reader, app pairing revocation, origin and CSP isolation, customer credential separation, suppression and cross-product clipping before aggregations. |
| React component and accessibility | Search cancellation and visible focus, page/placement scope selection, typed relationship evidence, graph/list equivalence, keyboard route/pin/picker/teardown, empty and error states, theme and responsive checks. |
| Browser and IDE end to end | Chromium with standalone, plain HTML, SPA and server-rendered fixtures, with a paired embed and independently installed extension. Validate routes, worktree pin, VS Code current/pinned behavior, syntax grammars, SPA navigation, restricted CSP and cookie policy, export offline and visuals. |
| Agent client acceptance | Install and verify both supported clients. Compare HTTP/MCP/UI IDs, scopes and refs. Check no unsolicited preload, session hooks disabled, duplicate instructions, scoped work resumption, and outage handling. |
| Security and privacy regressions | Denied/symlinked source, bounded parsers and scope keys, isolated repo HTML/Mermaid and browser handshake, telemetry redaction, customer payload fields, snippets/counts/caches and delivery artifacts. Use isolated fixtures with sentinel fields and negative assertions. |
| Performance and recovery | Record browser time after debounce separately from the [warm service p95 target](../contexture_redesign.md#usability-and-scale-study). Measure ingest, graph fan-out and resource bounds on the pilot Mac. Run restore, clean repackaging, runtime and consuming-app build comparisons. |
| Customer service integration | Exercise receipts, retries, last-safe version, independent suppression, role/tenant/flags, exceptions and cache invalidation at the existing service or its separate test environment. |

Target CI should run formatting/lints, Rust unit/integration, UI type and component checks, schema parity and repeatable browser fixtures. Package smoke tests cover the locked multi-stage image with the Git-backed store, extension/VSIX/skill distributions, offline exported content and a dependency/secret scan. Live FD discovery, trace validation, desktop launch and customer receipt are recorded separately with environment and revision. Avoid using real customer data in CI.

## Acceptance ownership register

The [source acceptance catalog](acceptance-catalog.md) defines exact expected outcomes and actors. Ranges below are inclusive and each case has one primary plan. Evidence may link multiple fixtures, tests or service receipts.

| Primary plan | Cases |
|---|---|
| [System and hosts](../vision.md#product-and-platform) | CTX-001, CTX-099–100 |
| [Repository ingestion](../contexture-developer-guide.md#how-product-data-changes) | CTX-002–013, CTX-104–107 |
| [Frontend and Explorer](../vision.md#surface-2-the-portal) | CTX-014–036 |
| [References and history](../vision.md#later-and-only-when-the-basics-are-useful) | CTX-037–041, CTX-049–052, CTX-075, CTX-082 |
| [Embeds](../contexture-developer-guide.md#optional-host-integration) | CTX-042–045, CTX-108–110 |
| [Plugin generation](../vision.md) | CTX-046–048 |
| [Diagnostics](../contexture-developer-guide.md#optional-log-preview-and-watch-settings) | CTX-053–058, CTX-081 |
| [Catalog editing](studio-delivery.md) | CTX-059–065, CTX-086–087 |
| [Customer publication](studio-delivery.md#review-audience-specific-guides) | CTX-066–070, CTX-088, CTX-091–098, CTX-130 |
| [Agent integration](../vision.md#surface-3-agents) | CTX-071–074, CTX-076–079, CTX-083–085, CTX-089–090, CTX-101–103 |
| [Product test evidence](studio-delivery.md) | CTX-080, CTX-116–129 |
| [Exports](../vision.md#later-and-only-when-the-basics-are-useful) | CTX-111–114 |
| [API contract](../contexture-developer-guide.md#cli-mcp-and-http-reference) | CTX-115 |

Track each case with ID, actor, scope, source revision/build, verification method, fixture or live data, expected result, observed result, evidence link, status and owner. Use pending, fixture pass, live pass, fail or approved deferral. A fixture pass validates the implemented contract in the fixture environment. Cases requiring real behavior remain pending for live verification or get a scoped approved deferral with evidence needed and owner.

## Workbook replacement gates

Track WB-01 through WB-14 in the [workbook parity matrix](workbook-parity-matrix.md) separately from CTX cases. Capture coverage of all worksheet fields and operational behavior, an independent reconciliation on the actual source, and a named round-trip test for each active kind. Use the [cutover checklist](workbook-migration-plan.md#reconciliation-and-cutover) and maintain a disposition, owner and evidence URL for each unresolved item. Fieldwork, Contoso and generated Atlas fixtures each have a separate verification scope from live FD migration evidence.

## Handoff gates

- Deliver tested setup, startup, verification, rebuild, workbook import, backup/restore, diagnosis and shutdown commands for the standalone stack.
- Record schema/API/MCP/client versions, configured local hosts and worktree aliases, skill and extension setup, and the test/result matrix. Include a plain HTML integration sample, pilot embed instructions and normal product artifact checks.
- Attach a demonstrable pilot entity/edge inventory and source anchors, tested customer projection/revocation receipts where available, and reproducible export samples. Inventory unresolved cross-product mappings and any missing live telemetry, CI runner or deployment evidence.
- Ship the limited initial scope after phase gates, acceptance evidence or approved deferral for all cases, and an owner-reviewed walkthrough. A separate decision governs broader repo and hosted expansion.
