# Information model plan

**One identity, many uses.** Start with [the operation and its applicable paths](product-vision.md). A placement binds a route, component occurrence and state to selected record IDs within one workspace. A shared layout may appear across routes without transferring every rule. Keep the user's desired outcome, current source evidence and observed execution separately attributable.

[Build roadmap](../initial-build-md.md) · Phase 0 · [Data stores](data-stores-plan.md)

## Current representation

The Git service resolves `repo/worktree/product` and a native `kind:key` within that scope. The same key can occur in two products. Compare the [Dispatch rule](../examples/monorepo/contexture/products/dispatch/business-rules/contact.json) and [Billing rule](../examples/monorepo/contexture/products/billing/business-rules/contact.json). The [explorer](explorer-delivery.md) projects direct links, reverse links and applicable product or area scope. Caller-specific expectations require explicit mappings. Missing links remain unknown.

[Studio](studio-delivery.md) keeps typed fields and revisions in product JSON. Per-criterion runner observations, reviewed editions and [case attempts](cases-delivery.md) have separate private histories. Portal selection and an agent's reading perspective confer no role. The tables below describe the target identity and relationship model, including capabilities beyond the current service.

## Separate claims from observations

Follow the [redesign identity contract](../contexture_redesign.md#identity-evidence-and-mutation-contract). Resolve a decision, applicable path and criterion set independently for the selected actor, placement and revision. Use typed, versioned links for shared usage, exceptions, assertions, derived guide blocks and supersession. Unknown edges require review. Preserve one identity when an area record appears in multiple child features.

A report may join an existing work item. A case may have several immutable attempts. Each attempt binds the reviewed source, diff, brief, required tests and receipts. The release observer appends a new fact about an environment. Rebuilding projections must preserve previous failed runs, open gaps and newer author edits.

## Identity and ownership

| Concept | Identity and scope |
|---|---|
| Workspace / repository | The local instance holds a registry. A configured portable repo key such as `helloworld` identifies a repository without disclosing mount paths or credentials. A repository can have many worktrees. |
| Worktree / runtime instance | Each worktree has a portable alias within its repo. A local app instance binds a registered product, origin, environment, worktree, and optional verified running revision. Multiple instances can use the same worktree. |
| Snapshot | A committed view is keyed by repository, full commit SHA, and index schema plus deterministic input fingerprint. A working view includes the worktree, HEAD, accepted-input fingerprint, and dirty state. Every read pins one resolved snapshot. |
| Product / source owner | `fd-maintain` and `fd-command` are distinct products. A separate owner namespace represents shared core. Product applicability is many-to-many with optional scenario, review state, and evidence. Scope may narrow further by edge, placement, entry path, or condition. |
| Concept | Public engineering identity is `{repo, kind, key}`. Snapshot tables repeat that identity per revision. Keys are stable through title and file moves. Use a product namespace only to disambiguate separate identities. Keep historical aliases and explicit retirement or supersession. |
| Source / evidence | A source reference owns repo-relative path, optional anchor, qualified symbol and signature, resolved line range, ref, and resolution state. Evidence points to a source, verification action, release evidence, or a typed observation with capture time and reviewer where applicable. |
| Customer identity | Use immutable service-owned customer keys and approved safe fields. Keep the internal-to-customer identity map service-side. |

```mermaid
erDiagram
    REPOSITORY ||--o{ WORKTREE : registers
    REPOSITORY ||--o{ SNAPSHOT : indexes
    WORKTREE o|--o{ SNAPSHOT : originates
    WORKTREE ||--o{ APP_INSTANCE : runs
    PRODUCT ||--o{ APP_INSTANCE : identifies
    SNAPSHOT ||--o{ CONCEPT : versions
    SNAPSHOT ||--o{ SOURCE_REF : resolves
    CONCEPT ||--o{ APPLICABILITY : has
    PRODUCT ||--o{ APPLICABILITY : qualifies
    CONCEPT ||--o{ RELATIONSHIP : starts
    CONCEPT ||--o{ RELATIONSHIP : ends
    RELATIONSHIP ||--o{ EVIDENCE : cites
    SOURCE_REF o|--o{ EVIDENCE : anchors
```

## Entity catalog

Every concept carries kind, stable key, title, summary, owner, lifecycle, provenance, and snapshot. Exact rule wording lives at its canonical source. Shape kind-specific fields before creating fixtures.

| Kind or family | Required fields and common relationships |
|---|---|
| Module, feature | Domain or capability, display surface, owner. Module contains features. Features appear on screens, serve audiences, and participate in multiple operations. |
| Business operation, variant | Intent, outcome, prerequisites, success boundary, failure outcomes, completion model, coverage state. An operation has features, governing rules, known variants, initiation paths, implementation and verified persistence. Variants narrow applicability. |
| Business rule, feature rule, UI rule, engineering constraint | Exact source, expected outcome, scope, rationale, exceptions, and verification. UI rules may reflect business rules. A performance constraint on warning lookup has its own scope. |
| Function, screen | Stable user-facing function or action key, screen surface and route template, product or runtime discriminator. Functions can expose an operation. Screens have component placements. |
| Component definition, placement, UI state | One reusable definition per concept, with separate placements per screen and stable selector or instrumentation key. Placement forms a tree within its screen. UI states such as loading, empty, error and ready can carry separate rule and test evidence. |
| Action, entry path, path step | Stable trigger, detail of initiator and target, operation, product and authorization evidence, execution mode and review state. Steps identify UI action, API, check, handler, queue publication, consumer, or exact write site when verified. |
| HTTP endpoint, worker, import entry, scheduled job | Method and route template or stable non-HTTP trigger, qualified implementation, and explicit authorization/check references as available. Scheduler configuration and observed runs have separate provenance. |
| Application flow, flow step | Purpose, supported entries, terminal outcomes, ordered step membership, conditional transitions and alternate outcomes. May invoke a business operation via a step. |
| Audience, user type, permission | Intended group, operational persona, or documented access constraint. Personae can belong to audiences. Permissions require independent evidence. |
| Code symbol, write site, document, diagram | Qualified symbol/signature or source/anchor, language, revision, resolution state. Write sites carry the verified state change. Source diagrams and their rendered assets cite their doc and revision. |
| Test case, obligation, UI-state link | Stable logical case ID and variant; obligation expected outcome, level and applicability. Join reviewed mappings, runner results, and instrumented source separately. |
| Start Here, agent rule, work item | Versioned start guidance, trigger and precedence for agent rules; owner, state, stable checklist items, approved step, branch/PR and history for work. Local or external ownership is explicit. |
| Availability, observation, publication | Availability claims are product/environment/evidence-specific. Visit/request/span/error records are time-scoped observations. Publication version, eligible safe records, suppressions and receipts live in a separate read model. |

## Relationship contract

Store one directed edge with source kind/key, relation type, target kind/key, and a deterministic qualifier key. Register allowed endpoint pairs, inverse labels, qualifier schema, and required evidence. Show the same evidence in both directions. Use validated relational membership for ordered paths/flows and project it into the graph. Transitions use source and target steps from the same parent with condition, outcome and display order. Model path completion independently of initiation.

| Relation | Allowed examples and rules |
|---|---|
| `contains`, `uses_definition`, `appears_on` | Module → feature; screen → placement; placement → nested placement; placement → definition; feature → screen. A placement has one screen and definition and at most one parent. Reject parent cycles and cross-screen parents. |
| `has_feature`, `governs`, `reflects` | Operation ↔ feature is a many-to-many association stored operation → feature. Rule → operation, variant, path, endpoint, screen, UI state, placement or action as allowed by rule kind. UI rule → business rule. Explicit opt-in inheritance names the parent chain and eligible context. |
| `serves`, `belongs_to`, `requires_permission` | Feature/operation → audience; user type → audience; path/action/endpoint → permission. |
| `initiates`, `invokes`, `has_entry_path` | Trigger → path, path/flow step → operation or operation → child operation, operation → path. Candidate mappings may keep an unresolved source locator until reviewed. |
| `implements`, `calls`, `publishes`, `handles`, `persists_through` | Symbol → concept; verified step/symbol → callable; step → message; worker → message; path/operation → verified write site. Message keys and scopes are typed. Declared, reviewed, and observed provenance stay distinguishable. |
| `verifies`, `covers`, `describes`, `supersedes`, `depends_on` | Test → rule/obligation/operation/path, test → UI state, document → concept, successor → retired concept, dependency edges where explicitly mapped. Cycles in dependency and flow graphs are valid. |

## Scope and examples

- Filter endpoint applicability and the relationship qualifier before expansion, traversal, alias resolution, aggregations or inherited rule lookup. A shared definition counts as shared only when reviewed evidence supports both contexts. A same-title FD Command feature can have its own canonical identity.
- Keep lifecycle (draft/active/retired), review (candidate/verified/stale/unresolved/rejected), production availability, execution observation, and customer visibility independent. Retired records can resolve with an explicit replacement. Preserve conflicting evidence and candidate alternatives.
- Fixture graph uses Create Service Visit → Schedule Visits → Control Center → calendar placement → shared definition. Add a second product placement of the definition with a different rule. Add both an inline path ending at a verified fixture write site and a queued path with stages for publish, consume and persist. Add an unresolved writer path for tests.
- Treat `service-model-schedule-visits`, `SM-VISIT-WARNINGS` and `ServiceVisitWarnings.ForVisitsAsync` as discovery leads until checked. Map the warning constraint to its confirmed lookup scope. Map Create Service Visit from a confirmed success boundary and independently verified entry paths.

## Workbook-backed model extensions

Add dedicated typed identities for work plans and their ordered steps, to-dos and answered questions, ideas, known gaps, agent notes, vocabulary, agent rules and ERP/CRM design proposals. Separate job definitions, provider bindings, observed runs and reconciliation receipts. Retain the source row key and workbook locator on immutable import evidence. Keep authored lifecycle, approval, stale evidence, release availability and customer exposure independent. Map exact worksheet-level ownership and fields in the [workbook parity matrix](workbook-parity-matrix.md).

## Completion checks

Validate every registered kind and edge pair. Demonstrate exact and alias resolution, backwards impact from a symbol to screens, direct and explicitly inherited applicability, two same-title concepts, retired IDs, product clipping, cycle-safe navigation, and historical stability across a rename. Use one typed fixture through the [JSON adapter](data-stores-plan.md), HTTP and the UI. [Workbook field contract](workbook-parity-matrix.md#field-level-contract)
