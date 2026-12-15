# FD Maintain workbook parity matrix

**Interpretation.** These are acceptance requirements for one migration. The [current workflow](../plan-2.md) can be used without a workbook. A mapped field alone cannot prove that an owner can change, review and recover it.

[Replacement specification](workbook-replacement-spec.md) · [Migration and cutover](workbook-migration-plan.md) · [Build roadmap](../initial-build-md.md)

This baseline comes from the supplied **FD Maintain - Product Specs.xlsx**. It covers 14 worksheets, 12 Excel tables, the actual data after those tables, and the workbook's navigation, editing, and operational workflows. Worksheet titles and header labels below identify the source contract. Counts describe this copy of the workbook and must be recalculated for a later cutover input.

Use the [redesign crosswalk](../contexture_redesign.md#workbook-and-skill-continuity) to locate a corresponding workflow, the [delivery ledger](../contexture_redesign.md#delivery-ledger) to check implementation evidence and the [pilot checker](pilot.md) to validate a newly collected evidence bundle. Local authoring, job definitions and incoming runner receipts provide only part of this verification. Keep every WB gate open until its actual rows, workflow, rollback and owner disposition are reconciled.

## Worksheet and acceptance register

| Check | Source worksheet and baseline | Contexture replacement and acceptance |
|---|---|---|
| WB-01 | `00_START` · 36 populated rows | Start Here shows workspace and product scope, source precedence, read-when links, active work, controlled terminology, Central Time, and lookup and editing routes for people and agents. Verify all actual guidance sections and navigation destinations with the owner. |
| WB-02 | `01_INDEX` · 86 records | Feature and core-area catalogs with IDs, filters and editable authored values. Computed roll-ups link to exact records and preserve evidence status. Reconcile all 86 and verify roll-ups after related edits. |
| WB-03 | `02_FEATURE_RULES` · 712 records | Feature rules searchable by stable ID, plain-English wording and scope, linked to canonical HTML, owners, source, tests and operations. Reconcile all 712 and test the author's change and review cycle. |
| WB-04 | `03_ARCHITECTURE_DESIGN_RULES` · 78 records | Architecture rules and engineering constraints catalog, grouped by core area, with exact references, tests and applicability. Reconcile all 78 separately from business logic. |
| WB-05 | `05_TODO` · 293 records, including 41 outside the Excel table | Work queue handles open work, bugs, questions, typed priorities, answers, assignees, branches and rule links. Completed or retired items leave the active view and retain history. Reconcile all 293 and test question → answer → resolution. |
| WB-06 | `06_FUTURE_IDEAS` · 11 records, including one outside the table | Ideas and planned work with effort estimates, priorities and parking. Promote an idea to work while preserving both provenance and the relationship. Reconcile all 11. |
| WB-07 | `09_KNOWN_GAPS` · 55 records, including five outside the table | Gaps catalog captures affected behavior, impact, evidence, applicability and resolution. Verify all 55 with stale or unavailable evidence identified. |
| WB-08 | `10_TAGS` · 29 records | Named tag vocabulary with namespace, meaning, source and audited maintenance. All 29 tags resolve through an approved vocabulary, including their assignments. |
| WB-09 | `11_AGENT_NOTES` · 10 records, including two outside the table | Internal notes attached to affected scope with type, source SHA/paths, timestamps and freshness. Verify all 10, including the workbook's scoped note limit and review of exceptions present in the source. |
| WB-10 | `12_IN_FLIGHT` · 43 rows for 41 work IDs, including 32 rows outside the table | Active work plans, owned checkpoints, checklists, verification and branch handoff. Preserve step rows and their parent IDs. Reconcile 43 rows and 41 work IDs, including multiple rows under the same plan. |
| WB-11 | `55_ERP+CRM_WIP` · 963 records, including three outside the table | Internal design and product planning library for areas, capabilities, questions and notes. Preserve owner feedback and draft/approved lifecycle. Verify all 963 and that draft status cannot enter the released or customer catalog. |
| WB-12 | `99_AGENT_RULES` · 34 records | Searchable author-owned operating guidance by trigger and scope with stable original rule numbers and audit history. Verify all 34 and task-specific retrieval in both agent clients. |
| WB-13 | `98_LISTS` · hidden lookup sheet with three formula-backed ID columns | Live, scoped pickers and typed references for rules, to-dos and work IDs. Verify set equality against reconciled primary tables and new records appearing without editing a list range. |
| WB-14 | `99_AGENT_RECURRING_JOBS` · 3 records | Recurring job registry with configuration and separately owned sync/run evidence. Verify all three migrate without scheduling a new task, then prove the opt-in provider round trip in a controlled environment. |

The 12 structured worksheets contain **2,317 source rows** with identity, including **84 rows outside their declared Excel table ranges**. The 2,317 include 43 in-flight source rows, which represent 41 work IDs. This total omits Start Here guidance, derived lookup cells and formatting-only rows.

## Field-level contract

`Source` means the imported value or link is preserved with provenance. `Derived` means Contexture recalculates the behavior from scoped relationships and keeps the workbook value as migration evidence. `Observed` means a runner or provider supplies the effective value.

### Start Here and feature index

| Source | Destination and behavior |
|---|---|
| Start title, what this is, product scope, exclusions, exact rule text, client access guidance and time convention | Editable Start Here sections scoped by repository and product. Keep exclusion and write controls enforceable in the app. Treat spreadsheet connector instructions as migration evidence and replace the navigation routes with Contexture equivalents. |
| Read-when matrix, tab catalog and writers | Guided next steps for each trigger, direct destinations and source-specific ownership. Include current plan/wave, architecture, delivery and hosting, editing and finishing a feature. |
| ID, key, link, status and checklist guidance | Show stable-link conventions and allowable authoring choices alongside the relevant controls. Present active views with archived record history separately available. |
| Feature ID, Friendly name, Module, Type, One-line summary | Stable feature key, human title, typed module relationship, feature/infrastructure classification, short summary. Preserve area identities. |
| Audience, Tags | Source values and assertions plus effective derived audiences and namespaced tags. The catalog can explain which rules contributed each effective value. |
| Feature rules (02), Architecture rules (03) | Derived linked collections and counts for the exact Feature ID. Include noncontiguous rows, multiple linked rules and separate types. |
| Unit tests, Integration tests, Playwright tests | Keep workbook count fields and their provenance. Calculate workbook-compatible totals and separate verified unique tests, tests run, gaps, and instrumented coverage where present. |
| Known gaps, Agent notes, Open to-dos for this feature | Derived exact scoped links and counts. The first open item is reachable alongside the full actionable list. |
| Code folder, Detail HTML, Status, Last Updated (Central) | Source locator, canonical detail document and anchor, authored lifecycle and historical timestamp. The effective release and publication state are separate. |

### Feature and architecture rules

| Source fields on both rule sheets | Destination and behavior |
|---|---|
| Rule ID, Feature ID, Friendly name, Plain-English rule | Retain exact IDs, title, readable wording and typed feature or core-area reference. Preserve which sheet and rule type supplied the record. |
| Audience, Tags, Reason (Matt), Status | Scoped audience assertions, vocabulary links, attributed rationale and authored review state. Retain proposed and needs-review statuses. |
| Unit tests, Integration tests, Playwright tests, Code refs | Preserve historical counts and distinguish zero from unavailable. Obtain path and line references independently from explicit annotations in the checkout. Link written tests and observed runs separately. |
| Detail link, Text hash | Preserve original locator and historical hash, plus resolved locator and indexed exact-text fingerprint. Verify text against the canonical document at the appropriate revision. |
| Last Updated (Central), Updated by | Historical timestamp in Central Time plus actor/source attribution. Record Contexture's own import and later edits separately. |

### Work, gaps and planning

| Source and fields | Destination and behavior |
|---|---|
| To-do ID, Title, Detail, Answer, Feature ID, Audience, Tags, Type, Priority, Status, Branch, Owner, Rule IDs, Created, Last Updated, Updated by | Work item with editable title/details and typed ownership, status, area, priority and links. Keep **Answer** as an explicit, attributable field. Add permanent history and a resolution view. Preserve unknown status as a review finding. |
| Future ID, Title, Kind, Detail, Feature ID, Audience, Tags, Size, Priority, Status, Created, Last Updated, Updated by | Idea with Future/Idea distinction, scoped references, S/M/L/XL estimate, priority and parking state. Promotion links to a new or associated work item. |
| Gap ID, Product, Feature ID, Audience, Gap, Impact, Tags, Status, Rule IDs, Verified at commit, Verified paths, Created, Last Updated, Updated by | Gap with scoped affected product/owner, impact, documentation/test and source relationships, verified revision and paths, status and history. |
| Tag, Namespace, Meaning, Source, Last Updated, Updated by | Controlled vocabulary with exact source label, normalized searchable name, namespace, definition, origin and audit. Preserve differences between surface and system tags. |
| Note ID, Feature ID, Rule ID, Note, Kind, Verified at commit, Verified paths, Created, Last Updated, Updated by | Retrieved engineering note with scope, classification, evidence and freshness. Display relevant notes on the feature/rule and cap new active notes per feature at the reviewed workbook limit of seven unless the owner changes the policy. |
| Work ID, Row type, Step no., Title, Detail, Status, Completed, Feature ID, Owner, Approved by, Approved, Branch, Rule IDs, Todo IDs, Notes, Last Updated, Updated by | Work plan and checklist steps retain source grain, numbering, checkpoint status, links, owner claims, approval, branch and recorded completion. Keep free-form source checklists readable and make parsed steps reviewable. |
| Item ID, Title, ERP area, Kind, Detail, Audience, Tags, Status, Matt's notes, Created, Last Updated, Updated by | Separate draft design catalog with typed Module/Feature/Capability/Note/Question, owner-only feedback attribution, area and audience links, ordered lifecycle and change history. Promotion requires review. |
| Extra generic columns in Todo and InFlight | Retain and map filled values if a later import supplies them. The audited copy's generic placeholder columns are unpopulated. Preserve unknown headers and values in staging so they can be assigned or explicitly excluded. |

### Agent policy and operations

| Source and fields | Destination and behavior |
|---|---|
| No., Rule, Why, Applies to, Last Updated, Updated by, Applies when | Stable authored agent guidance with original ordinal, scope, precedence and read-when trigger. Distinguish active approved policy from workbook text, spreadsheet-specific navigation, source notes and extracted content. |
| Rule IDs (02 + 03), Todo IDs (05), Work IDs (12) and defined names `RuleIds`, `TodoIds`, `WorkIds` | Derived scoped queries and indexed foreign keys. Combine both rule kinds with their retained IDs and deduplicate work IDs across plans and steps. Reject unresolved writes while keeping imported rows with actionable issues. |
| Job ID, Enabled, Provider, Title, Objective, Description, Instructions, Interval, Model, Reasoning level | Audited job definition with editable desired state, scheduling rule and IANA time zone, approved instruction version, and provider identity. Parse each workbook interval without executing it. Preserve unsupported model or schedule values for owner review. |
| Sync status, Scheduled task ID, Last synced, Last run, Duration, Result, Result summary, Run session, Last Updated, Updated by | Provider-owned binding, observed state and execution history. Keep desired and effective status distinct. Link existing schedules only after exact reconciliation. Preserve field-level edit roles and show the latest run and diagnostics. |

## Workbook behaviors that need explicit replacement

- **Computation.** The feature index mixes formulas and hyperlinks. Some exported expressions use Google Sheets compatibility wrappers, caches are incomplete, and some list validations contain broken references. Rule/gap/note/to-do formula ranges can stop before real data ends. Recompute complete, record-keyed joins. Explain deliberate differences between cached workbook numbers and reconciled results.
- **Source counts.** Count an explicit zero as zero. Keep all-blank sources unknown. Workbook-compatible sums may count a test more than once when evidence is shared. Verify distinct test identities and levels separately from the [per-rule assertion measure](test-coverage-plan.md#prove-each-effect-separately). Compare full-scope rows independently of cached formulas.
- **Links and notes.** Preserve typed cells and original display text, meaningful comments/column notes, native hyperlinks, formula-backed links and path-like text without executing formulas or following links during import. Surface invalid anchors, broken paths and missing canonicals.
- **Controls.** Replace freeze panes, table filters, dropdowns, status highlighting, sorting and cross-sheet jumps with sticky headings, scoped search, typed pickers, readable statuses and deep links. Workbook colors and empty formatted regions are presentation metadata. Archive the original file for reference.
- **Work history.** Archived and completed records remain auditable while active views preserve the workbook's practical queue. Preserve distinctions among configured, active, completed, verified, merged, blocked, parked and dropped.
- **Authority.** Authored status, evidence freshness, environment availability, customer eligibility and scheduler state are independent fields. A workbook `Live` value is an authored historical statement and does not prove present production availability.

[Migration reconciliation tests](workbook-migration-plan.md#reconciliation-and-cutover)
