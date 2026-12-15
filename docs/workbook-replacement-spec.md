# Contexture product replacement specification

**Product scope.** [Contexture's broader vision](product-vision.md) includes products with no existing workbook. The standalone portal and embedded controls share a record identity. The plugin analyzes and changes the actual host under its rules. The following requirements describe the workbook migration case.

[Build roadmap](../initial-build-md.md) · [Workbook parity matrix](workbook-parity-matrix.md) · [Migration and cutover](workbook-migration-plan.md)

The proposed cutover would make Contexture the day-to-day workspace for finding, maintaining and applying product knowledge. Full replacement requires a navigable knowledge graph, operation tracing, host-page inspection, evidence and diagnostics, and scoped access for engineering and customer agents. This specification combines the supplied workbook, the operation-first design conversation and the inspector design. The [parity matrix](workbook-parity-matrix.md) assigns every workbook tab and meaningful field to a product workflow. Historical workbook instructions establish how the previous system worked. Only reviewed Contexture policy and applicable repository instructions govern an agent.

## Redesign acceptance and remaining gates

The [Fieldwork pilot](fieldwork-pilot.md) compares a separately authored Dispatch workbook against the service, exercises [all fourteen journeys](fieldwork-workflows.md) and restores the original reader links. These engineering checks use automated credentials. Obtain independent owner and reader evidence for the actual scope and complete the [participant study](fieldwork-study.md) before adoption.

The Git-backed [explorer](explorer-delivery.md), [Studio](studio-delivery.md), [case journal](cases-delivery.md), [indexing](../contexture-developer-guide.md#indexing-and-external-evidence) and [owner task queue](../contexture-developer-guide.md#run-an-agent-task) support local rehearsals. The [delivery ledger](../contexture_redesign.md#delivery-ledger) records scope and remaining verification by phase. Use the [acceptance catalog](acceptance-catalog.md) for cross-product expectations and the [pilot checker](pilot.md) for the evidence required before a human cutover decision.

The [phase crosswalk](../contexture_redesign.md#workbook-and-skill-continuity) maps all fourteen worksheet responsibilities to the intended journeys. Retain the [field-level parity matrix](workbook-parity-matrix.md). Require a person to find, edit, review, revisit and recover each applicable kind. Verify the same source and freshness through scoped agent lookup. Test inheritance, hidden lookups, work with multiple checkpoints, note overflow, question resolution and idea promotion.

The [scale example](../design/atlas/snapshot/Contexture.html#fd) uses generated content. Its counts cannot satisfy migration or cutover. [P12](../contexture_redesign.md#p12) requires a newly reconciled authorized snapshot, permission checks, rollback and owner acceptance before authority changes.

## Scope and authority

- Contexture runs independently on a developer's machine. The Rust API serves the React portal on loopback. The [workspace store](data-stores-plan.md) uses tracked JSON and separate private state. A host client attaches consenting local folders, reads allowed local files and sends scoped inventory and reviewed metadata. Discovery can run without Git. Versioned workspaces require it. A consuming app keeps working when Contexture is stopped and can use any HTML and backend stack.
- Read the product and repository scope from the attached checkout. The [Fieldwork demonstration](owner-workflow.md#local-example) uses Dispatch and Billing in one monorepo. Shared concepts across products require independent evidence and publication controls.
- Canonical rule text comes from verified repository documents or another explicitly registered source. Preserve workbook summaries and exact links with attribution. Reviewed catalog wording, graph edges, work queues and policy have declared owners. Git owns handbook snapshots. The service protects private state and selects the active index. Data copied from a scheduler or release system carries observed state and provenance. Git remains available for versioned source history when present.
- Store product, authoring/review status, freshness, environment availability, customer eligibility and execution evidence independently. Never infer production status from workbook `Live`, a checkout, a local test or an agent assertion.

## People and end-to-end workflows

| Actor | Workflow and successful outcome |
|---|---|
| Product owner | Browse operations by domain and outcome. Read the staged flow and applicable rules. Edit wording, relationships, product applicability and internal policy through review. Preview customer-visible data, suppress an item or pause a projection. |
| Engineer | Find a title, rule ID, code symbol, endpoint or current screen. Trace the entry path through UI, rules, API and persistence. Jump to source with language-aware context, test coverage and any correlated diagnostics. Open the same scoped record in a full page, VS Code or an agent. |
| Author or coding agent | Register a local project, receive a scoped documentation plan, inspect source, propose human-readable concepts and attach evidence. Reuse stable IDs. Submit a reviewable diff. Query existing relationships before editing. |
| Orchestrator | Triage work, assign and claim work IDs, approve plans, track ordered checkpoints, record verification and publish the next actionable step. Resume from branch, work ID and snapshot after compaction or reinvocation. |
| Job owner | Maintain schedule, definition, provider, model intent and enablement. Preview impact, reconcile the bound schedule and compare desired configuration to observed runs and errors. |
| Customer or customer agent | Retrieve only approved, applicable, customer-readable production behavior and constraints through the existing customer service. Follow customer-safe links. Engineering evidence and cross-product drafts remain outside this service. |

### Operation-first portal

Business Operations is the default browser page. Start Here remains a named entry for setup and agent guidance. Present a domain column, searchable operation results and a side preview with a distinct **Open operation** action. Titles name an outcome a person recognizes, such as **Create a service visit** or **Find a flight**. Operation detail opens with the actor, intent, prerequisites, outcome, supported variants and known gaps. Show linked features, governing business rules, relevant screens and related operations. Provide filters for domain, product, review and availability, and search aliases as well as reviewed titles, summaries and rule text. Query a code symbol or API path to discover the operations that use it. Raw paths are evidence and discovery hints.

Entry paths show alternative starts separately and order the steps from trigger through checks, execution, persistence or handoff. Open a step to read its expected behavior and actual implementation evidence. Distinguish synchronous work, an accepted async handoff, an observed consumer completion and an unresolved write boundary. Provide relevant tests and unmet behavior in the same view. An exact link preserves product, revision, operation, selected path/step and selection state where available. Missing evidence has a visible status.

Use a shared detail model for operations, features, business and architecture rules, screens, component placements, user roles, endpoints and tests. Explorer supports one-hop in/out traversal by typed relation and scope, edge evidence, a graph and an accessible list. Search retains product and authorized revision. References resolve to fingerprinted local snapshots or exact committed history where available. If a requested revision is unavailable, keep that selection and show the error.

### Workbook authoring and operations

All workbook workflows have named portal destinations. Start Here and Agent Rules expose owner-reviewed guidance by trigger. Feature and rule details surface calculated counts and reference links. Work includes questions and answers, to-dos, ideas, known gaps, agent notes and in-flight plans. The ERP/CRM design library is an editable draft planning scope with attributed owner feedback. Schedules show configuration, synchronization, provider binding and observed execution. Controlled lists use typed pickers and keys. Active views hide resolved and superseded content but retain audit and references in history.

Retain the workbook's documented authorship, verified handoff, approved plan checkpoints and protected change rules as reviewable policy. Replace spreadsheet-era connector and navigation mechanics with Contexture equivalents. Reconcile approved policy with repository AGENTS.md and the owner's latest decisions. Use create, edit, retire and review with validation. Show changed wording, linked concepts, provenance and effects before approving. Concurrent updates produce revision conflicts with the saved draft intact. Restrict updates by role and field. Track original author/date distinctly from importer, approver and latest editor. Export engineering and customer-safe projections by explicit scope.

## Information, interfaces and deployment

| Layer | Required contract |
|---|---|
| Acquisition | Local folder inventory, bounded format adapters, snapshot digest, canonical locators, workspace aliases and registered origins. Import XLSX and its fields, rich links, comments and formulas as data. Treat out-of-table rows and deleted or moved source separately. |
| Model | Workspace, product, source owner, snapshot, typed concepts, placements, scoped applicability, ordered entry paths and write sites, indexed evidence and typed relations. Include review/draft, work execution, controlled vocabulary, availability, scheduler and publication records. |
| Storage and audit | Contexture JSON and commit history for durable product records. Source files stay local. Store bounded reproducible import evidence and artifact digests. Stage before activation and reconcile conflicts under a workspace lock. Recovery covers Git, private service events and owner-managed evidence. |
| API | Versioned HTTP read and edit routes, import preview/apply, search and graph traversal, exact revision and source lookup, local diagnostics, tests, work/schedule metadata, publication and export. Keep scope and limits consistent across the portal, CLI and agent tools. |
| Portal and embed | React full portal uses supplied Contexture styling. An optional development-only module/isolated blade or browser extension follows route and selected component, shows nested context and offers a full-page link. The consuming app can adopt it without a React or backend dependency. |
| Engineering MCP | Local, read-only tools for Start Here, agent policy, scoped search, typed record, operation path, graph, source, test, work and availability lookups. Optional hooks provide bounded guidance and preserve host policy. Explicit authoring uses a reviewed write path. |
| Customer delivery | Existing authorized customer MCP gets a separately published and redacted projection. Product scope and entitlement apply before lookup, linking, counts and cache. Owner suppression and global/product pause take precedence and return a receipt. |
| Source and diagnostics | Safe version-specific HTML, Markdown, Mermaid and code viewers. Local VS Code extension opens a verified location or read-only historical excerpt. Current page load, client/API/server timing, error and trace evidence show units, boundaries and correlation confidence. Historical logs require a configured authorized read-only adapter. |

### Required trust and access boundaries

1. Local browser discovery guides an owner into the workspace and explains owner access in the UI. A designated public sample can open directly without a token. Actual FD scopes and writes require authorized access. The filesystem reader honors configuration and exclusions and avoids exposing network credentials, customer records, local absolute paths or raw log content.
2. Product and workspace filters apply at the API and storage boundary. All read/write inputs, pagination and graph traversals are bounded. A Chrome or VS Code extension has narrowly scoped permissions and a known local service binding. Bridge messages use validated origins and versions. Production builds carry no inspector attachment or instrumentation by default.
3. Imported workbook text, rendered docs, source comments, test output and diagnostics never configure hooks or issue agent actions. Active agent policy is explicitly reviewed and versioned. Job instructions are reviewed separately. Importing a row never runs a job or broadens access.
4. Read-only access and approval are distinct roles. Local demo and sample tools can never access private customer projections, and the customer service never queries the engineering store at request time. Changes to customer exposure and scheduler bindings are auditable separate actions.

## Functional completion

- **Workbook parity.** All WB-01 through WB-14 pass on the actual imported FD workbook, including rows outside table boundaries. Every source row, value, relationship and workbook behavior is accounted for as implemented, documented metadata, or an owner-approved disposition. Complete a dry run and reversible cutover with documented ownership and reconciled counts. [Migration plan](workbook-migration-plan.md)
- **New capabilities.** Run CTX-001 through CTX-130 from the [acceptance catalog](acceptance-catalog.md) and link evidence to the implementation. The graph includes human readable operations, real entry paths, source and test links, and two directional traversal. Local page inspection, browser-to-IDE navigation, test and diagnostic evidence, production availability, customer projection and export each have a verified workflow. [Verification plan](verification-plan.md)
- **Live pilots.** The Fieldwork example exercises synthetic product isolation. The [Contoso Air fixture](contoso-catalog.md) illustrates catalog checks. Prove the actual FD Control Center path, exact source/rule links and an authorized customer publication/revocation separately. Label fixture evidence and unavailable real inputs. A sample-only result does not release the FD migration.
- **Cutover.** Complete data and workflow comparison, test restart/restore, confirm job bindings and consumer integration, and get a named owner decision before retiring the workbook. Roll back data or consumers without losing later reviewed activity. [Cutover checklist](workbook-migration-plan.md#reconciliation-and-cutover)

## Implementation links

[Information model](information-model-plan.md) · [Data and recovery](data-stores-plan.md) · [API](api-plan.md) · [Operation-first portal](knowledge-portal-plan.md) · [Authoring and work](catalog-editing-plan.md) · [Source history](source-history-plan.md) · [Embedding](host-embedding-plan.md) · [Agents](agent-integration-plan.md) · [Diagnostics](diagnostics-plan.md) · [Test evidence](test-coverage-plan.md) · [Customer publication](customer-publication-plan.md) · [Exports](exports-plan.md)
