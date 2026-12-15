# Frontend, search, and concept explorer plan

The [owner journey](owner-workflow.md) adds request tracking, discussion, access management, evidence downloads and [feature history](data-stores-plan.md#a-commit-is-a-snapshot).

**Current navigation.** Private links use [the handbook hash route](../web/src/routes.ts). Lead with the outcome, then the operation → feature → rule path, decisions, exceptions and coverage gaps. Give source excerpts and zoomable diagrams their own reading space. The [local inspector](host-embedding-plan.md) opens the same record by ID. The path-style routes below are planned.

[Build roadmap](../initial-build-md.md) · Phase 2 · [Visual assets](visual-assets-plan.md)

## Redesign navigation

The authenticated portal provides [Product explorer](explorer-delivery.md) for active records and **Handbook** for detailed reading, capture links and export. Its [Studio](studio-delivery.md) and [case reader](cases-delivery.md) use the same scoped identity. The rest of this roadmap describes the broader portal target.

[P01](../contexture_redesign.md#p01) resolves the selected static branch for Map, List and Mermaid. Source status comes from the indexed digest. **View impact** requires an explicit rule version and an unambiguous comparison on the mapped line. It models a threshold change without recording a test or approval. [P02](../contexture_redesign.md#p02) uses credential-scoped pins, one saved view and cursor-bound pages. From a list, open a result then use Back to return to the filter, row and scroll position. Clear a single facet after an empty result. A reading perspective changes presentation only. Open historical captures in **Handbook**.

The [scale test](../tests/explorer.test.mjs) converts the [FD Maintain design](../design/atlas/snapshot/Contexture.html#fd) into a disposable native workspace. It enumerates 52 known callers and compares the billing exception with the scheduling rule using authored expectation mappings. Dynamic callers remain uncertain. Complete badge drill-down and consequence-based inbox ranking are additional goals.

## Page map and build order

Implement the standalone portal with React/TypeScript and shared token packages. Default to Operations, with Start Here as a prominent guided entry. Use the prototype for interaction review and the typed API as the runtime source. Put global search, product selector, worktree/revision freshness and theme in the shell. Use URL state for shareable scope, tab, search filters, selected path and step. Keep personal UI preferences locally with an explicit reset. The UI never widens product scope on retry or no results.

| Route or surface | Required behavior |
|---|---|
| `/operations`, Start Here | Domain list, preview row, distinct Open action, search, repo setup/active work links and source precedence. Show stale/unconfigured/indexing status and explicit product coverage. |
| `/r/:repo/:kind/:key` | Shared title, kind, ID and Connections panel. Operation outcome, scoped rules, entry points, tests and evidence. Feature/screen/rule detail, exact rule content, applicability and backlinks. Other kinds get accessible typed semantic content. |
| Path and flow views | Path list, ordered steps, evidence and optionally scoped rules/code/tests. Show validation, intermediate forms, inline/deferred boundaries, and unresolved write sites. Flow steps render condition, outcome, alternate branches and terminal status. |
| Search | Keyboard global input accessible with slash or command shortcut, up to five suggestions, Enter for full results, Escape and explicit clear. Debounce and abort superseded work. Keep the route, query and scope when opening and returning. |
| Concept Explorer | Incoming, focus, and outgoing columns with readable direction and labels. A node pivots, an edge opens provenance. Graph/List share filters, focus and deep links. Start at one hop, show truncation and expand through bounded pagination. Add path-between, graph fit, zoom reset and history. |
| Verify and maintain | Page inspector, tests, diagnostics, Sources, Agent Rules, Catalog editor, Customer publication, Exports and History. Provide standard loading/empty/error/conflict states plus source-specific distinctions. Add each surface in its feature phase. |

## Product navigation and workbook replacements

Route a fresh public demo directly to Business Operations. Offer owner sign-in without making a credential the welcome experience. The left rail groups Operations, Features, Rules, Explorer and supporting tools. Browse by human outcome and domain, preview the selection beside results, and open the complete operation view. Linked evidence is readable under each appropriate step and graph relationship. Use Start Here, Work, Gaps, Agent Notes, Agent Rules, Schedules and ERP/CRM Drafts as distinct navigable destinations behind the authorized engineering scope. [Workbook parity](workbook-parity-matrix.md)

## Operation rule review

Keep the operation overview usable as the working rule index. Open the first feature with documented rules by default. Show feature-level rules in their own accordions and rules linked only to the operation in an operation-level group. Use stable IDs and display the first 150 characters with a keyboard-accessible full description preview. Each row shows created and updated provenance and opens a detail dialog with complete wording, evidence and linked records. Keep the full entry-path tool available below the feature rule table and via its direct link.

History uses the first and selected accepted revisions. Review dates use US Central time. An attached Git attribution supplies a commit date, author and HTTPS link to that exact hash. Source evidence at a Git revision does not establish that a rule change was committed there. Unattributed reviewed revisions display “Not committed” and their recorded local reviewer. Sample preview omits internal review notes.

## Search and accessibility

Implement ranking tiers for exact canonical key and exact symbol/title, reviewed aliases, prefix/token and weighted full-text search, then bounded trigram matches. Within a tier use fixed rank and keyed tie-breakers. Match normalized punctuation, case and whitespace without changing canonical identifiers. Filter product, kind, module, operation, availability, audience, user type, flow and source before snippets/counts. Explain exact, alias, symbol and typo matches. Label candidate results and allow filtering them. Validate `create visit`, `creat vist`, `SM-VISIT-WARNINGS` and a qualified symbol. The original interaction target was 250 ms after debounce. For the redesign, report warm service p95 against the [300 ms search target](../contexture_redesign.md#usability-and-scale-study) separately from browser time, with the corpus and environment.

Use semantic lists and properly labeled controls. Test focus restoration, Escape, browser history, keyboard filter/selection, results announcements, zoom and a nonvisual graph list. Meet the design guide's WCAG 2.2 AA goal. Provide reduced motion plus legible contrast and controls in light and dark mode. Preserve scope and readable content at narrow widths. Render directions and review states with words and shapes as well as color.

## Exit checks

For the FD pilot, a reader should open Create Service Visit via Operations and search, select the Control Center path, inspect a rule and tests, navigate to source and pivot back. Verify Graph/List parity, product-restricted placements, stale status, link restoration, ordered branches, and bounded requests on a large cyclic fixture. [Interaction and layout guide](../contexture_redesign.md#interaction-and-visual-contract)
