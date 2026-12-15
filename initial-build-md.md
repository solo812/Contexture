# Contexture initial build plan

For the new product experience use the [redesign phases and acceptance criteria](contexture_redesign.md) and [saved screen library](design/atlas/snapshot/index.html). The material below retains its original scope and numbering.

Start with the [product vision](docs/product-vision.md) and [current workflow](plan-2.md). This phase plan records targets and acceptance gates. The local inspector now uses a scoped map and standalone handbook links. Paired frames, IDE extensions and release integration are target designs.

> The current plugin inventories a selected Git checkout. The host owns its handbook and reviewed excerpts. The service keeps private decisions and immutable captures outside Git. See [onboarding](docs/onboarding.md) and the [working monorepo](examples/monorepo/README.md) for installation and verification.

## Completion contract

The [replacement specification](docs/workbook-replacement-spec.md) governs the product. The [workbook parity matrix](docs/workbook-parity-matrix.md) defines all 14 workbook replacements and the additional [CTX acceptance catalog](docs/acceptance-catalog.md) defines new functionality. Each phase marks which evidence it produces. The FD workbook stays in service until [cutover](docs/workbook-migration-plan.md#reconciliation-and-cutover) is signed off. Use the supplied sample application to exercise the plugin and distinguish generated records from catalog fixtures.

## Phase 0 · Information model and data stores

Define identities, relationships, provenance, product applicability, and revision boundaries before building readers or attaching a repository.

| Build item | Deliverable |
|---|---|
| [Workbook scope and baseline](docs/workbook-parity-matrix.md) | Confirm every source worksheet, named fields, out-of-table rows, derived behavior and ownership. |
| [Information model](docs/information-model-plan.md) | Entity and relationship designs, a typed edge vocabulary, product and placement scope, and examples for the first pilot. |
| [Data stores and migrations](docs/data-stores-plan.md) | Versioned JSON records in Git, private service state, migration and recovery. |

**Exit gate.** Verify the handbook from a fresh Git checkout. Load a two-product fixture with same-title concepts, a shared component with product-specific placements, a placement rule, and a committed and dirty revision. Prove cross-snapshot edges cannot be written and reads never mix scopes. Agree which data is authored in Git, protected by the service, or observed externally.

## Phase 1 · Local service, contracts, and ingestion

| Build item | Deliverable |
|---|---|
| [System and hosts](docs/system-design-plan.md) | Rust workspace, local Compose topology, build and runtime container images, mount and editor boundaries, operating controls, and packaging. |
| [HTTP API and shared resolver](docs/api-plan.md) | Versioned routes, schemas, identity, scope, cursors, failure cases, and shared HTTP/MCP behavior. |
| [Workbook migration and reconciliation](docs/workbook-migration-plan.md) | Capture, preview, map, reconcile and safely stage workbook data and workflows. |
| [Repository attach, crawling, imports, and annotations](docs/repository-ingestion-plan.md) | Repeatable onboarding, safe scans, workbook and document support, candidate review, metadata comments, and incremental indexing. |
| [Attached application and product scope](plan-2.md) | Begin discovery while the foundation is built. Capture the target worktree, workbook and canonical rule sources, actual entry paths, and evidence gaps. |

**Exit gate.** Open the local health endpoints on loopback while both products are stopped. Attach a fixture repo twice and register a second worktree. A failed or cancelled import leaves the previous snapshot readable. Resolve a known rule, source locator, and screen against real pilot inputs when available. Log any inputs needed for live verification.

## Phase 2 · Operation-first portal

| Build item | Deliverable |
|---|---|
| [Frontend, search, and graph](docs/knowledge-portal-plan.md) | React shell, operations and rules, Start Here, scoped search, directed Explorer, and path drill-down. |
| [Images, visual assets, and UI states](docs/visual-assets-plan.md) | Approved asset sources, runtime asset list, mockup-to-page map, visual specifications, and screenshot checks. |
| [References, documents, source, and Git history](docs/source-history-plan.md) | Current and pinned links, isolated readers, syntax highlighting, history, and the local VS Code extension. |

**Exit gate.** A new browser opens on Business Operations. The Contoso demo has human-readable outcomes grouped by domain, a side preview, graph/list navigation, and readable linked features, rules and named entry paths. From the FD catalog, search for Create Service Visit, open a path and rule, follow evidence to source, then navigate back from that source. Restore the same scope via a link. Resolve a commit-pinned link after a file move and show an explicit result for an unavailable revision. Verify keyboard navigation and Graph/List parity.

## Phase 3 · Host embeds and engineering agents

| Build item | Deliverable |
|---|---|
| [Stack-neutral page blade and Chromium extension](docs/host-embedding-plan.md) | A versioned HTML module and a packaged browser extension with the same screen lookup, component picking, and full-tab navigation. |
| [Local MCP, Claude Code, and Codex skills](docs/agent-integration-plan.md) | Read-only tools, installable agent skills, progressive context loading, managed instruction blocks, and explicit offline operation. |

**Exit gate.** Demonstrate a plain HTML page and an SPA, plus the supplied sample application when available. Navigate, select a nested component, and open the same view in a full tab. Resolve the same product, stable IDs, and revision through both coding agents. Verify normal consuming-app builds run without Contexture.

## Phase 4 · Owners, diagnostics, and test evidence

| Build item | Deliverable |
|---|---|
| [Recurring agent jobs](docs/agent-scheduling-plan.md) | Migrate definition and observed history, reconcile providers, and make scheduling changes explicit and auditable. |
| [Catalog editing and work records](docs/catalog-editing-plan.md) | Source-aware editors, validated previews, audited saves, custom fields, and restart-safe work state. |
| [Page diagnostics and trace correlation](docs/diagnostics-plan.md) | Page and request timings, user errors, trace evidence, and optional historical reads. |
| [Test inventory, coverage, and gaps](docs/test-coverage-plan.md) | Test imports, scoped obligations, reviewed coverage, run results, instrumented coverage, and linked work. |

**Exit gate.** Preview and save a versioned change, reject a stale concurrent save, and reopen a local checklist after restart. Demonstrate a page visit, request, and correlated error or labeled fixture. Show one covered obligation, one gap, one stale artifact, and an independent instrumented metric or its unavailable state.

## Phase 5 · Customer knowledge and portable exports

| Build item | Deliverable |
|---|---|
| [Availability and customer publication](docs/customer-publication-plan.md) | Product-scoped production evidence, eligibility, safe projections, customer MCP lookup, approval, independent suppression, and receipts. |
| [Admin exports](docs/exports-plan.md) | Snapshot-pinned Markdown, offline HTML, JSON and JSON Lines exports with separate internal and customer-safe contracts. |

**Exit gate.** Show that one verified production record can be published to the existing customer service when authorized and configured. Exercise retries, cross-product isolation and immediate suppression at the service. Extract and verify offline output. Customer-safe files and tool answers omit internal graph data at every entry point.

## Phase 6 · Acceptance and pilot handoff

| Build item | Deliverable |
|---|---|
| [Verification and release gates](docs/verification-plan.md) | Test matrix, coverage of every catalog ID, release criteria, fixture and live evidence rules, and handoff checklist. |
| [Workbook cutover checklist](docs/workbook-migration-plan.md#reconciliation-and-cutover) | Reconcile every workbook workflow, prove live provider bindings and authorize rollback-safe cutover. |
| [Pilot walkthrough and evidence register](plan-2.md) | Reproducible Control Center and Schedule Visits walkthrough for an owner, an engineer, and a coding agent. |

**Exit gate.** Record results for WB-01 through WB-14 and CTX-001 through CTX-130 with evidence or approved dispositions. A blocking parity item keeps the affected workbook workflow active. Verify backup and restore, agent parity, the signed-off pilot scope, and consuming-app artifact independence. Finish with commands, schema and API versions, gaps, and which integrations were exercised live.

## Scope and decisions

- Contexture runs as a standalone local engineering service. The plugin uses the attached application and product identity. Shared core is a source owner and can contribute to both products through evidence-backed applicability.
- The application uses Rust, React/TypeScript and versioned JSON. See the [owner workflow](docs/owner-workflow.md). Adopt the versioned API, reserve an isolated frame for future private in-page actions, generate engineering and customer payloads from distinct read models, and ship the existing brand assets locally. Technology versions, actual target symbols, workbook location, and live adapter capabilities are confirmed during implementation.
- Run the phase gates in order. After the shared model and API contracts stabilize, frontend, ingestion adapters, and agent packages can progress independently against the same fixtures. One local vertical slice through attach, search, browse and source comes before expanding mappings or enabling customer publication.
- Use the [redesign ledger](contexture_redesign.md#delivery-ledger), [storage contract](docs/data-stores-plan.md), [API plan](docs/api-plan.md), [inspector](docs/host-embedding-plan.md), [design references](docs/visual-assets-plan.md) and [verification plan](docs/verification-plan.md) for the current work. The [developer guide](contexture-developer-guide.md) documents installed behavior.
