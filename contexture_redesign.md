# Contexture redesign

**Engineering handoff · 13 December 2026 · design baseline 1**

Start at a business question, a control, a job or a failing assertion. Explain the outcome in the reader's language. Show what the owner decided, what this revision actually does and what a test has demonstrated. When they disagree, carry that disagreement through a reviewed change and back to the person who found it.

[Open the offline design library](design/atlas/snapshot/index.html) · [Try the visit](design/atlas/snapshot/FD-Maintain.html) · [Play the case](design/atlas/snapshot/FD-Maintain-tour.html) · [Explore Northstar](design/atlas/snapshot/Contexture.html) · [Read the review](design/atlas/snapshot/Design-review.html)

**Status.** The [authenticated portal](contexture-developer-guide.md#portal-and-embedded-help) opens the product map after product selection. It includes record studio, test and guide editors, the discrepancy inbox, background agent tasks and indexing. The [Fieldwork pilot](docs/fieldwork-pilot.md) verifies the service and app together. The [handoff log](#handoff-log) separates those results from external adoption checks. Handbook provides the snapshot reader. The offline design demos contain no host data or real approval, AI, test runner, deployment or email connection. The customer names, paths, revisions, dates and results in examples are fictional. The label FD Maintain identifies the scale scenario. It makes no assertion about the actual application.

## Start a new thread

Use the **Contexture software checkout** containing this file. A new thread can start with the following request, with or without the installed skill.

> $contexture:deliver-redesign Implement P01 from contexture_redesign.md. Read AGENTS.md and the delivery ledger, inspect the referenced screens and existing implementation, then deliver the complete user journey against a disposable workspace. Prove each acceptance ID, keep earlier journeys working, update the guide and leave a handoff with the remaining risks. Stay in the Contexture software repository.

From this checkout run `node design/atlas/phase.mjs P01` for a concise working brief. Add `--json` for the structured checks, dependency status, latest phase handoff and exact screen paths. The helper reads this document and the inventory without executing the work.

Substitute any ready phase. For a review, say “Review P04 against its acceptance IDs, read only”. For a continuation, say “Resume the first incomplete, unblocked phase and verify the last handoff first”. Keep the scope at one phase unless the user requests more. A phase includes the necessary persistence, permissions, UI, clients and tests. A mock-only task may improve the design library but never advances production status.

1. Read [contributor instructions](AGENTS.md), the [operator guide](contexture-developer-guide.md), the selected phase, and just the linked specifications. Inspect current code and tests before assuming a gap. Respect later explicit decisions. Record the reason for any divergence here.
2. Open the gallery locally, select the phase number and view the original PNG at full size. Open the corresponding HTML to exercise keyboard, failure and recovery. Select a clean browser profile or reset the demonstration. A Git hosting preview may display HTML as text. Open the files from disk.
3. Identify the smallest existing host-shaped fixture that demonstrates the journey. Implement the real feature there. Use the example JSON as expected behavior. Preserve the current registered workspace, edit and release boundaries. Follow the consuming repo's own instructions for any separately authorized host work.
4. Check every acceptance ID and the [shared exit gates](#shared-exit-gates). Update this ledger and the [handoff log](#handoff-log). Link actual tests and evidence. A blocked or partial result remains open. Never make an unrun check look passed.

## Delivery ledger

Dependencies are the minimum verified capabilities. The suggested order is top to bottom. P06 can follow P04 independently of P05. P11 can start as soon as P02–P04 are usable. Keep one vertical result per handoff.

| Phase | Result a person can use | Depends on | Status |
|---|---|---|---|
| [P01](#p01) | Read a real decision and trace both outcomes | Existing Git workspace | Verified in fixtures |
| [P02](#p02) | Find a feature at scale and see who shares its code | P01 | Verified in fixtures |
| [P03](#p03) | Manage decisions, rules, work and notes with history | P01, P02 | Verified in fixtures |
| [P04](#p04) | Establish exactly which criteria have evidence | P01, P03 | Verified in Fieldwork |
| [P05](#p05) | Author, review and read audience-specific documents | P03, P04 | Verified in Fieldwork |
| [P06](#p06) | Inspect a control, API or job without leaving the app | P01, P02, P04 | Verified in Fieldwork |
| [P07](#p07) | File one incident, reconcile intent and make a scoped decision | P03, P04, P06 | Verified in Fieldwork |
| [P08](#p08) | Prepare a bounded agent brief and evaluate a candidate patch | P02, P07 | Verified in Fieldwork |
| [P09](#p09) | Replay the change and review the exact candidate | P04, P08 | Verified in Fieldwork |
| [P10](#p10) | Verify release evidence, update context and return to dispatch | P05, P09 | Verified in Fieldwork |
| [P11](#p11) | Onboard, trace, reconcile providers and resume safely | P02, P03, P04 | Verified in Fieldwork |
| [P12](#p12) | Prove parity, access, recovery and usability before adoption | P01–P11 | Fieldwork engineering checks passed, study and costs deferred |

## What the design replaces

Product knowledge lives as linked, versioned records. A rule has one authoritative identity. A document, blade, search hit and agent answer resolve that same identity at a stated revision. A change to a linked assertion changes the evidence shown wherever that claim is used. People should never have to repair five copies of a fact. Narrative belongs in authored sections and decision reasons. Markdown can be a source or export. The product must work without maintaining a folder of narrative context files.

This document owns the **target experience, sequence and acceptance criteria** for the redesign. The [developer guide](contexture-developer-guide.md) describes installed behavior. [Data ownership](vision.md#storage), [workbook parity](docs/workbook-parity-matrix.md), [owner workflow](vision.md#use-cases), [publication boundaries](docs/studio-delivery.md#review-audience-specific-guides) and host policy remain binding. The [vision](vision.md) and [acceptance catalog](docs/acceptance-catalog.md) supply the product requirements, and [issues](issues.md) records what is missing on real products. Their sequence and mock routes do not determine the new UI. Reconcile conflicts explicitly with the relevant owner.

### Who needs what

| Person | Starts with | First answer | Can go deeper into |
|---|---|---|---|
| Dispatcher | A sent message or a form control | Was the visit saved, who was contacted, what do I do now? | Explain this step, report a mismatch, verify a correction |
| Support | An unexpected customer result | Plain-language facts appropriate to share | Reviewed reply draft and case status, with private details removed |
| Product owner | A small list of conflicts | Which promise is being broken and who is affected? | Exact policy diff, decision reason, exceptions, unknowns and impact |
| Developer | A route, symbol, failing case or change request | Where does the path diverge? | Branch, lines, dependencies, retries and callers that must stay unchanged |
| QA | A criterion or regression | What was asserted, on which input and build? | Missing checks, failed runs, stale evidence, replay and sign-off |
| Stakeholder or writer | A task guide | What can I rely on today? | Approved guidance, visible caveats, affected sections and review history |
| Agent | A work ID and an objective | Minimum authorized facts, revision, exclusions and next check | Linked excerpts, graph neighbors, previous attempts and counterexamples |
| Maintainer | A new checkout or changed provider | Which areas are mapped, disputed, stale or blocked? | Exact provider rows, queue, leases, change history, recovery and publication controls |

### Design decisions from the review

The [original Fable review](design/atlas/snapshot/Design-review.html#verbatim) predates the incident prototype. Its recommendations shaped the following choices. [Research](design/atlas/research.json) groups eighteen links under nine design questions. Use it for rationale, never as behavioral authority.

- Give a contradiction priority over generic progress. The inbox should show a handful of distinct decisions at risk. Group repeated reports, keep a direct link to the proof and let the owner defer with a reason.
- Use three independent accounts of an outcome. An approved rule can have a failed test. A passing test can miss the promised warning. State both facts in text on every affected surface.
- Compare fixes by what they could break elsewhere. A caller with a legitimately different expectation is more useful than a large dependency graph. A dynamic or unmapped caller stays unknown.
- Show a warning at the disputed boundary while the operator can still act. Evaluate eligible comparisons locally. An entered amount or contact never needs to leave the host to light up a marker.
- Give the agent a purpose, evidence, exclusions and expiry. It can propose the smallest change. Human decisions and verified runner results control what progresses. Keep excerpts and a record link behind every answer.
- Avoid confidence scores without proof, an all-product graph as the home page, indiscriminate generated guides and answers that cannot be opened at their source. Prioritize a readable path, a searchable list and a comparison of evidence.

## Design files on disk

All paths below are relative to [design/atlas](design/atlas/). The bundle is offline-capable. The interactive UI stores edits in browser storage when available. Anyone who has the HTML can read its entire fictional payload. Do not load private material. The files are independent of the local preview and of the production portal.

| Asset | Purpose |
|---|---|
| [snapshot/index.html](design/atlas/snapshot/index.html) | Search 77 saved screens by ID, route, group or phase. Open a PNG, then the adjacent live example. Editor cards list the extra clicks. |
| [snapshot/Contexture.html](design/atlas/snapshot/Contexture.html) · [snapshot/FD-Maintain.html](design/atlas/snapshot/FD-Maintain.html) | Same bundled app with different initial pages. Each works alone. Storage can differ by browser and file URL. |
| [snapshot/FD-Maintain-tour.html](design/atlas/snapshot/FD-Maintain-tour.html) · [tour.json](design/atlas/tour.json) | Thirteen narrated screens with zoom and playback. Stateful steps require the walkthrough. A fresh case URL alone cannot recreate an approved case. |
| [screens.json](design/atlas/screens.json) · [snapshot/inventory.json](design/atlas/snapshot/inventory.json) | 64 clean-start captures plus the 13 case images in inventory. Each ID names a file under `snapshot/screens/`. Includes routes, action sequence or caption, primary phase and SHA-256 hashes. |
| [workspace.json](design/atlas/workspace.json) · [scale.json](design/atlas/scale.json) · [library.json](design/atlas/library.json) · [workflow.json](design/atlas/workflow.json) | Northstar, the deterministic scale workload, edited records and the incident including patch excerpts, people, tests and copy. |
| [snapshot/records.json](design/atlas/snapshot/records.json) · [snapshot/FD-218.json](design/atlas/snapshot/FD-218.json) | Expanded baseline of 3,968 records across both examples and the full case delta. The latter has a synthetic clock, action sequence, candidate runs, ten changed records and four unchanged witnesses. Treat these as test oracles, never as imports. |
| [main.jsx](design/atlas/main.jsx) · [studio.jsx](design/atlas/studio.jsx) · [workflow.jsx](design/atlas/workflow.jsx) · [diagrams.jsx](design/atlas/diagrams.jsx) | Shell, operations and blade, feature explorer and editors, case, and Mermaid reader. Layouts are in `atlas.css`, `studio.css` and `workflow.css`. `art.jsx` supplies the illustrations. |
| [model.mjs](design/atlas/model.mjs) · [cycle.mjs](design/atlas/cycle.mjs) | Executable examples of inheritance, projections, evidence warnings, state transitions and release changes. Neither file enforces real permissions. |

### Screen map

The strings are **prototype hashes** after `Contexture.html`. Preserve scoped production links such as `#handbook?repo=…&worktree=…&product=…&section=operations`. Extend [routes.ts](web/src/routes.ts) and resolve links on the server. Never substitute default demo IDs for a missing scope.

| Entry | Screen behavior and drill-down |
|---|---|
| [Operation](design/atlas/snapshot/Contexture.html#overview?op=refund) | `#overview` with `op=refund`. Start with outcome, discrepancy, branch selector and Map/List. Select a node to open its role, evidence, linked rule and where used. View impact compares current and proposed boundaries. |
| Operation tabs | `#rules`, `#code`, `#tests`, `#notes`, `#docs`, `#history` retain operation. Lead with applicable decisions. Show implementation paths, scenarios, scoped records, live guides and revisions. |
| [Product search](design/atlas/snapshot/Contexture.html#search?q=refnud) | `#catalog`, `#search`, `#decisions`, `#sources`, `#coverage`, `#issues`. Switch between business outcomes, constraints, code, tests and gaps with a reason for each match. |
| Product management | `#work`, `#documents`, `#journal`, `#review`, `#memory`, `#index`, `#settings`, `#research`. Edit and restore, compare a proposal, inspect agent input, see queue health and setup. Research belongs to the example. |
| [Embedded commerce](design/atlas/snapshot/Contexture.html#app?op=refund&place=amount) | `#app?op=refund&place=submit` or `#app?op=refund&side=backend&place=endpoint`. Switch actor, vary the amount, follow approval or settlement, inspect the queue and return to the selected control. |
| [FD Maintain](design/atlas/snapshot/Contexture.html#fd) | `#fd`, `#fdsearch?q=SV-011`, `#shared?part=part0`, `#fdinbox`, `#fdindex`. Filter by area, actor, risk and shared code. Pin, save and restore a view. Open a caller or the discrepancy. |
| FD Maintain collections | `#fdrules`, `#fdwork`, `#fdtests`, `#fddocs`, `#fdhistory`. Preserve the difference between local and inherited records. A user can start with work or a failing test and navigate back to a feature. |
| [Schedule a service visit](design/atlas/snapshot/Contexture.html#feature?fid=F001) | `#feature?fid=F001` with `view` set to `summary`, `trace`, `rules`, `implementation`, `tests`, `work`, `docs` or `history`. `persona` set to `Product+owner`, `Developer`, `QA+lead`, `Stakeholder` or `AI+agent` changes emphasis. `view=trace&option=2` exposes the shared-policy alternative. |
| [Incident](design/atlas/snapshot/Contexture.html#visit) | `#visit`, `#visit?try=yes` and `#case`. Report, establish intent, propose, test, approve, release, update, return. Restart the walkthrough for another path. Reset demo changes separately for manual edits. |

### Interaction and visual contract

Use the [overview](design/atlas/snapshot/screens/overview.png), [inbox](design/atlas/snapshot/screens/fdinbox.png), [editor](design/atlas/snapshot/screens/edit-doc.png) and [phone blade](design/atlas/snapshot/screens/mobile-blade.png) as visual references. Carry the visual hierarchy into existing production components. Keep the FD host's own typography, controls and theme intact.

- Desktop reference is 1440 × 960 with a 232 px navigation rail, product switcher, breadcrumbs, global search and a single obvious next action. Use the [blue Facet C with its cyan fold](plugins/contexture/skills/setup/inspector/contexture-inspect.svg) and the [shared Contexture theme](web/src/theme.css). Show uncertainty with words and icons as well as color.
- Default to an outcome and its strongest exception. Reveal code, Mermaid source, metadata and raw agent JSON on demand. Lists show meaningful differences, owning scope and quick return. A detail pane keeps the underlying result and scroll position. Editors show readable labels, field errors, impact and a persistent action area without covering content.
- Phone reference is 390 × 844. Collapse navigation, stack comparisons in reading order and use one focused blade at a time. Keep the selected step, actions and close control within reach. Support keyboard open, sequential navigation, Escape, focus return, reduced motion and 200% zoom. A diagram may pan within its viewport. Always provide a text alternative.
- For every read surface distinguish loading, no applicable records, incomplete analysis, denied access, stale data, offline and retry. For writes preserve unsaved changes on error and show a three-way comparison on conflict. Never silently fall through to a different product or record.

## Contracts shared by the phases

### Existing system and target extensions

The application has a Rust service, CLI and MCP, a React/TypeScript portal and a versioned development inspector. The durable workspace is Git-backed JSON in the **consuming checkout**. [Store](src/json/store.rs), [library](src/json/library.rs) and [publication](src/json/publication.rs) are the starting points. Keep software and host histories separate. Avoid creating another database of editable facts.

| Boundary | Existing starting point | Target obligation |
|---|---|---|
| Workspace | `contexture/manifest.json` plus product indexes and records under `contexture/products/<product>/` | Resolve the authorized repo, worktree, product and snapshot first. Preserve stable IDs across moves. Keep shared implementation identity separate from each placement, path and product rule. |
| Editing | [API](src/api.rs), [JSON library](src/json/library.rs), [forms](web/src/forms.tsx) | Validate the current schema before every write. For a mutation bind actor, authority, expected record version, source base, request identity and reason. Return a conflict with allowed fields if the base changed. Serialize competing writes. |
| Retrieval | [Workspace client](src/client.rs), [MCP](src/mcp.rs), [portal API](web/src/api.ts) | Resolve one revision and access policy across portal, blade, CLI and agent reads. Include freshness, omitted information and stable drill-down references. Do not return hidden IDs, counts, excerpts or existence through errors. |
| Search and history | [Portal search](web/src/handbook-search.ts), [source history](vision.md#later-and-only-when-the-basics-are-useful) | Treat indexes, graph views, roll-ups and briefs as rebuildable. Bind caches to access, scope and snapshot. Separate author edits, observed code, candidate runs, merged builds, deployments and owner receipts. |
| Runtime state | [Storage decision](vision.md#storage) | Keep local credentials, private reviewer state, temporary assignments and restricted evidence out of Git and public exports. Persist reviewed facts and durable references in the appropriate product. Enforce retention and recovery for any new private state. |

Today `GET /api/v1/workspaces` discovers authorized scope. Relative to `/api/v1/workspaces/{repo}/{worktree}/{product}`, start with `GET /context`, `GET /context/search`, `POST /context/lookup`, `GET /context/captures/{digest}` and the existing proposal, decision and owner routes in [the guide](contexture-developer-guide.md#cli-mcp-and-http-reference). Use `list_documentation_workspaces` and `get_product_context` for read-only agent retrieval. Keep versioned CLI proposals separate from owner decisions. A proposed new operation below is a design requirement, never an instruction to call an unimplemented endpoint.

### Identity, evidence and mutation contract

The following logical fields are proposed. Adapt to existing Rust types and record layouts. The current import reader rejects unknown fields. Reject unsupported formats. Keep stable native identifiers such as `kind:key`. Sample IDs below are display references.

| Entity | Required identity and content | Invariant |
|---|---|---|
| Record | Scope, stable ID, kind, version, title, owner, audience, state, body, source, provenance, effective dates | Keep captured wording and authored interpretation distinct. Show who can change each. |
| Applicability | From, relation, to, purpose, actor, placement, branch, condition, source span, revision, analysis status | A shared library link alone never applies every rule to every caller. Link explicit exceptions and unresolved candidates. |
| Decision | Rule, prior version, approved intent, rationale, authority, receipt, effective revision | An approved change creates a successor. Preserve the previous decision, including retirement or rejected alternatives. |
| Path | Ordered nodes, edge conditions and sync/async boundary, handler, read/write, event, worker, retry and final visible result | A reconstructed static path is labelled as such. A runtime claim requires independent observed evidence. |
| Criterion | Given, When, one observable Then, rule version, actor, relevant path, negative case | Separate saving a visit, queueing no email and displaying a warning. One scenario may own several criteria. |
| Assertion and run | Test identity and level, criterion mapping, actual assertion and source span, revision, data set, runner identity, result, time and evidence reference | An assertion proves only its own claim. A run is immutable and scoped to its build. An edited expectation makes its applicability stale. |
| Case and candidate | Incident, reports, work reference, base, target, excluded callers, patch digest, context digest, required suite digest, reviews and subsequent release evidence | All approvals refer to one candidate and scope. Separate authenticated people and runner identities. Never trust a browser's actor or status field. |
| Document | Audience, owner, revision, review state, ordered typed blocks, links and publication snapshot | Resolve links with reader permissions. Store authored text once. Published external content is explicitly reviewed and separately projected. |
| Agent brief | Objective, scope and revision, direct rules and decisions, source locators, relevant tests, conflicts, constraints, omissions, limits, expiry | Fetch the minimum first. Keep advisory memory separate from authority. Refresh when the base or any relied-on fact changes. |
| Change event | Target, before/after version references, actor, actual timestamp, reason, correlation and evidence references | Restore creates a new version. Never overwrite a newer author edit. Store UTC and display localized dates with time zone. |

**Evidence calculation.** For a selected scope and revision, display decision state separately from execution evidence. Highlight contradictions, current failures and uncovered effects even if some checks pass. Distinguish no assertion, written but never run, stale, skipped, inconclusive, failed and passed. Keep the last known failure accessible when stale. “All required checks passed” requires current proof for every required criterion with no unresolved contradictory observations. A conflict does not change the policy automatically.

**Coverage calculation.** Count distinct applicable rules with at least one linked assertion over distinct applicable rules. Also show proven criteria over required criteria and a breakdown of failed, missing and stale checks. A rule with one weak assertion can contribute to the first numerator only. Show the denominator and link to the exact filtered set. Report unknown scope and zero denominators separately. Do not collapse different products or duplicate a shared rule across roll-ups within one scope.

**Change handling.** Read and validate scope before any lookup or write. Compare base, expected versions and a stable idempotency key. Validate links and authority. Produce an impact preview. Apply accepted changes atomically or through a recoverable journal with a visible pending state. Invalidate affected projections and confirm re-read. Retry of the same request returns its prior result. Reuse of a key with a different request fails. A concurrent edit requires an explicit rebase and renewed review of affected decisions.

### Two reference journeys

**Northstar boundary.** Follow `refund` and `return` to the same `R-42` policy. Compare four outcomes. Keep the current threshold, a proposal and an observed execution visually distinct.

| Actor and amount | Approved rule | Current example behavior | Proof to require |
|---|---|---|---|
| Support, $499.99 | Settle | Settles | One settlement, receipt after persistence, no approval task |
| Support, $500.00 | Settle | Held because `cents >= 50000` | Reproduce a failure at equality and test both entry points |
| Support, $500.01 | Require manager | Held | One approval task and no settlement receipt |
| Manager, $500.00 | May settle | Settles | Role bypass stays scoped and authorized |

Changing a comparison to implement current intent and changing the threshold to $750 are different requests. Approval of one can never implement the other. Also check cancellation, shipping, invoicing and invitation outcomes for accidental hard-coding.

**FD-218.** Dispatcher Maya Chen opens fictional visit `SV-10482` under `F001`. Site contact is missing and confirmation was requested. The appointment saved. A message was sent to billing. `SV-011` and `DEC-002` require saving, a follow-up flag and no substitution of a billing contact. `CASE-003` on `fa316de` in run `#8241` proves save, fails queue-empty and does not check a visible warning.

```mermaid
sequenceDiagram
  actor D as Dispatcher
  participant UI as Visit editor
  participant API as Scheduling API
  participant O as Visit store and outbox
  participant W as Confirmation worker
  participant P as NotificationPolicy
  D->>UI: Save with confirmation enabled
  UI->>API: Request a visit
  API->>O: Commit visit and VisitScheduled
  API-->>UI: Visit saved
  O-->>W: Handle confirmation event
  alt Primary contact exists
    W->>P: Notify site contact
  else Missing contact on original build
    W->>P: Substitute billing contact at line 54
    Note over W,P: CASE-003 fails, warning unchecked
  else Missing contact with proposed worker guard
    W->>O: Record one follow-up, enqueue no email
    O-->>UI: Show dispatcher warning
  end
```

Distinguish a queued **visit event** from an outgoing **email**. A saved visit may have an event even when the email queue must be empty. Billing feature `F144` legitimately sends receipts to billing under `F144-007`. The shared policy has 52 sample callers. A global recipient ban is unsafe for this example.

| Saved state | What must be visible and possible |
|---|---|
| [01 Visit](design/atlas/snapshot/screens/01-visit.png) · [02 Trace](design/atlas/snapshot/screens/02-trace.png) | The activity marker explains what happened. Show the allowed path from save to `Jobs/VisitConfirmation.cs:54`. Reopen by keyboard. Reporting links to `TODO-003`. |
| [03 Intent](design/atlas/snapshot/screens/03-owner.png) | Ava Morgan can hold or confirm existing intent. If intent itself changes, create a separate versioned rule request. No code or release authorization follows from a policy edit. |
| [04 Brief](design/atlas/snapshot/screens/04-brief.png) · [05 Patch](design/atlas/snapshot/screens/05-patch.png) | Bind a synthetic reproduction, applicable rule, failure, caller exception and limits to the base. Show the worker guard and browser assertion as a candidate diff. |
| [06 Blocked](design/atlas/snapshot/screens/06-blocked.png) | Switching to the shared policy can fix the queue assertion yet fail `CASE-005` and `CASE-F144`. No approval progression. Preserve the failed attempt. |
| [07 Replay](design/atlas/snapshot/screens/07-replay.png) · [08 Expired](design/atlas/snapshot/screens/08-expired.png) | The worker alternative passes five checks. Engineering requests duplicate-event coverage. Advancing to `b3e79ad` expires the brief. Refresh, regenerate, rerun six checks and collect fresh approvals. |
| [09 Approvals](design/atlas/snapshot/screens/09-approvals.png) · [10 Release](design/atlas/snapshot/screens/10-release.png) | Lena Ortiz approves the exact code. Noah Patel accepts evidence. The simulation combines merge and release. Real integration must prove them separately and check the merged build. |
| [11 Context](design/atlas/snapshot/screens/11-context.png) | At `c729af4`, `#8250` supplies fresh evidence. Update `CASE-001/002/003/005/006`, `CASE-F144`, `TODO-003`, `NOTE-002`, `DOC-004` and `DOC-006`. Retain `SV-011`, `DEC-002`, stale `NOTE-003`, open `CASE-004` and the original failure. |
| [12 Verify](design/atlas/snapshot/screens/12-verified.png) · [13 Support](design/atlas/snapshot/screens/13-support.png) | Save another visit at the original placement. One flag, saved visit, zero emails. Produce a customer-safe draft for human review. No automatic send. |

The example uses local role switches, deterministic replays, a single-cycle state machine, permissive manual edits and a reset. Production needs authenticated decisions, actual source and runner evidence, durable history, concurrent cases, failure recovery and the host's permission for every external action. A restart is a demo affordance only.

## Production phases

Each phase has a stable ID. Use the same ID in tests and handoffs. Each acceptance check describes an observable result. Files listed are starting points, not a requirement to modify every file. The exit path explains how to stop exposing the new behavior without losing data.

### P01

**Read one real operation from decision to job.** Open the [overview](design/atlas/snapshot/screens/overview.png), [developer view](design/atlas/snapshot/screens/developer.png) and [sequence](design/atlas/snapshot/screens/mermaid.png). Bring that reading experience into the authenticated portal for one real-format fixture. Use the scoped Handbook route for immutable capture links.

Start in [information model](vision.md#identity-model), `src/json/library.rs`, `src/api.rs`, `web/src/{routes.ts,handbook.tsx,handbook-paths.tsx,reader-evidence.tsx,diagram-reader.tsx,source-reader.tsx}`. Use [the existing fixture](examples/monorepo/contexture/) as a format reference. Adapt the refund boundary into a disposable native workspace including a second product with colliding keys. Build a typed, read-only projection for this path. Defer mass indexing and edits.

- **P01.1** Given matching keys in two products, opening the scoped link after refresh returns only the selected product, operation, active snapshot and reader permissions. Bad scope or a forbidden source reveals no adjacent data.
- **P01.2** For $500, show the approved decision, exact conflicting comparison, source revision and affected test or gap together. Choosing either branch updates the map, text list, executed steps and result. An unknown job remains visibly untraced.
- **P01.3** Selecting a step opens its evidence, where used and return link. Changing a source digest invalidates the affected observation. No route invents a passing result or a production execution from static analysis.
- **P01.4** Mermaid, a text path and authorized source download describe the same branches. Rendering failure retains the readable steps. Zoom, keyboard, phone layout and Back preserve selection. Untrusted labels cannot execute markup.

**Prove and recover.** Add scoped resolver and route tests plus a desktop and phone reader check for both paths and a missing span. Compare the prior handbook deep link. Disable the new reader to recover without migrating any record.

### P02

**Navigate a large workspace by outcome or caller.** Use [feature explorer](design/atlas/snapshot/screens/fd.png), [shared code](design/atlas/snapshot/screens/shared.png) and [search](design/atlas/snapshot/screens/fdsearch.png). A first-time reader should be able to find the billing counterexample without knowing the code layout.

Start in [portal behavior](vision.md#surface-2-the-portal), `web/src/{search-controls.tsx,search-fields.ts,handbook-search.ts,context-neighborhood.tsx}` and the Rust search resolver. Build bounded result pages, facets and reverse indexes over authorized records. Keep personal pins and saved filters separate from product knowledge.

- **P02.1** Load a converted fixture with 15 areas, 300 features, 3,300 rules, seven shared components and variable rule counts. Expand one area, filter by actor, shared component and risk, pin a feature and save a view. Refresh, switch products and return. Restore filters and scroll without leaking personal preferences.
- **P02.2** Search `SV-011`, an ordinary phrase, a filename, a route and `refnud`. Exact IDs win over fuzzy matches. Show why each matched, retain filters on Back and recover from no results by clearing a facet. Pagination must not duplicate or drop items at a fixed snapshot.
- **P02.3** From `F001` open NotificationPolicy, group all 52 sample callers by their actual expected result, restrict to risk, open `F144` and return. Preserve different policies for shared code. A missing dynamic use displays incomplete analysis and an investigation link.
- **P02.4** Switch among owner, developer, QA, stakeholder and agent presentations for the same ID and revision. Permission checks run before projection. Forging a role in a URL cannot reveal private fields. List responses stay bounded without shipping all source or the full graph.

**Prove and recover.** Assert result set equality, cursor invalidation, typo behavior and cross-product isolation. Record cold and warm timings, payload size and machine details for the fixture. Rebuild an index from the same snapshot and compare IDs.

### P03

**Edit governed knowledge and recover mistakes.** Use [rule](design/atlas/snapshot/screens/edit-rule.png), [decision](design/atlas/snapshot/screens/edit-decision.png), [immediate work](design/atlas/snapshot/screens/edit-todo.png), [enhancement](design/atlas/snapshot/screens/edit-enhancement.png), [note](design/atlas/snapshot/screens/edit-note.png) and [history](design/atlas/snapshot/screens/fdhistory.png). Deliver a shared editor shell and the first five typed forms. Test and document forms follow in P04 and P05.

Start in [owner workflow](vision.md#use-cases), [catalog editing](docs/studio-delivery.md), `src/json/{store,library}.rs`, `web/src/{forms.tsx,record-fields.ts,context-actions.tsx}` and `plugins/contexture/skills/contexture-maintain/`. Validate the schema and show a preflight diff before changing stored data.

| Record | Required editor details |
|---|---|
| Rule | Plain-English condition and outcome, why, authority, exceptions, affected paths, implementation and test links. Distinguish architecture constraints. |
| Decision | Question, alternatives, choice, owner, rationale, date, relevant rule version and successor. |
| Immediate to-do, bug or question | Impact, priority, owner, answer, status, related IDs, branch, verification and completion reason. |
| Enhancement | Problem, audience, category, effort, priority, parked reason and resulting work ID. |
| Agent note | Type, scope, concise finding, source path or provider, revision, date, freshness and review action. |

- **P03.1** Create, read, edit, cancel, retire and restore eligible records. Product and area records surface once in each applicable feature, with their original owner and scope. Feature-only records remain local. An inherited edit previews every affected child and never silently forks the record.
- **P03.2** An owner sees exact before/after, affected usages and reason for a rule, scope or decision change. A reviewer can reject or defer. Agent and unauthorized writes cannot self-approve. Approved decisions are superseded or retired with an audit trail. Delete on an editable draft preserves a tombstone and backlinks.
- **P03.3** Promote an enhancement once to a linked to-do, answer a question and close it. Retain history, original source and in-flight checkpoints. Enforce the configured seven active notes per scope for the sample. Flag overflow without dropping notes. A stale note cannot silently enter current guidance.
- **P03.4** Two editors start from one version. The second sees a field-level conflict and retains unsaved text. A repeated successful request creates no duplicate. Restore adds a new revision with actor and reason. A dependent test or document displays stale references immediately.

**Prove and recover.** Test read and write round trips, cancellation, unauthorized mutation, conflicting writers and interrupted saves in a temporary checkout. Reject invalid writes and preserve the last valid snapshot and pending proposals.

### P04

**Manage test cases at assertion level.** Use [case reader](design/atlas/snapshot/screens/criteria.png), [test editor](design/atlas/snapshot/screens/edit-test.png), [QA overview](design/atlas/snapshot/screens/qa.png) and [coverage](design/atlas/snapshot/screens/coverage.png). Start with [coverage requirements](docs/studio-delivery.md), `web/src/{capture-coverage.tsx,reader-evidence.tsx,operation-rules.tsx}`, `src/json/library.rs` and the authoring scripts under `plugins/contexture/skills/contexture/scripts/`.

- **P04.1** Write a Given/When/Then case for missing contact. Define three observable outcomes, attach two relevant source assertions and inspect the actual setup and lines. A path, annotation or reported count alone leaves the relevant criterion unverified.
- **P04.2** Load the historical run. Show saved = passed, queue empty = failed and visible warning = unchecked. Exactly these three results appear in the feature, linked rule, case and brief. Editing Then or changing the source preserves the old run and marks its applicability stale.
- **P04.3** Separate unit, integration and browser evidence. An authenticated ingestion adapter can record a run with revision, suite, input reference and runner identity. Duplicate reports are idempotent. Invalid scope or incompatible revisions cannot overwrite current results. Editing a case cannot manufacture a pass.
- **P04.4** Filter failed, stale, not run and missing checks. Counts reconcile to opened records. Removing a test with history requires reason and impact preview. Restoring it never revives obsolete proof. Flag `CASE-004` independently of the contact failure.

**Prove and recover.** Use one partial assertion, skipped run, conflicting observation, wrong-revision run and duplicate report. Assert denominators and drill-down equivalence. Disable the ingestion adapter without deleting evidence or blocking manual case authoring.

### P05

**Publish an accurate guide for each audience.** Compare [document list](design/atlas/snapshot/screens/fddocs.png), [writer](design/atlas/snapshot/screens/edit-doc.png), [preview](design/atlas/snapshot/screens/preview-doc.png) and [reader](design/atlas/snapshot/screens/guide.png). Start in [publication policy](docs/studio-delivery.md#review-audience-specific-guides), [exports](vision.md#later-and-only-when-the-basics-are-useful), `web/src/{document-reader.tsx,diagram-reader.tsx,handbook-export.tsx,publication.tsx}` and `src/json/publication.rs`.

- **P05.1** Create stakeholder, developer and QA guides for one feature. Add, edit, reorder and remove headings, text, checklist, live rule, test, permitted code and Mermaid blocks. Preview reproduces reader order. Cancel without saving, reopen a draft and recover from an invalid diagram.
- **P05.2** Link `SV-011` and `CASE-003` to the stakeholder guide. The internal reader shows a prominent discrepancy before the affected claim. A deleted, stale or inaccessible reference never quietly becomes current text. List affected documents before removal.
- **P05.3** Editing a published guide creates a review revision. Require authorized publication, exact scope and reason. The previous published revision remains available until replaced or withdrawn. Restore generates a new revision with the prior author and edit history intact.
- **P05.4** Compare internal, stakeholder and external views, search, exports, diagrams and direct URLs. Public output comes from a separate approved projection. Withhold or flag withdrawn claims under policy without leaking issue IDs, private code, source paths, notes, diagnostics or internal links. Test hostile HTML and diagram input.

**Prove and recover.** Round-trip all block types, link failures, concurrent edits, deletion and restore. Check a public export byte-for-byte for forbidden fixture strings. Return to the last valid approved publication or withdraw it when it is unsafe.

### P06

**Explain one exact placement in the host.** Use the [amount blade](design/atlas/snapshot/screens/blade.png), [backend](design/atlas/snapshot/screens/backend.png), [call path](design/atlas/snapshot/screens/call-path.png) and [visit](design/atlas/snapshot/screens/01-visit.png). Extend [host embedding](contexture-developer-guide.md#optional-host-integration), `plugins/contexture/skills/setup/{inspection.md,inspector/,scripts/inspector.mjs}` and `web/src/behavior-inspector.tsx`. Use a local host fixture with two uses of the same control and a delayed render.

- **P06.1** With inspection enabled, hover, touch or focus reveals a marker on the smallest mapped target, including compact and late-rendered controls. Alt+Shift+C opens the focused placement. Escape restores focus. One selection has one highlight. Ordinary actions and host styles remain usable. No context for a sibling or unmapped control.
- **P06.2** At the refund boundary show the approved result and actual comparison before submit. Check the four reference inputs, change role and switch between UI, API and job. Call path, usage, tests and source open the same applicable branch. Never block or change the host transaction.
- **P06.3** Open the sent-confirmation marker and follow the event to the worker. Where runtime linkage is unavailable, label the reconstructed path and request evidence. Show support-safe text only to the appropriate audience. Carry a vetted placement reference back to the portal.
- **P06.4** Disabled, skipped, unsupported origin, stale map, denied access and offline service all leave the host operational. Disabled builds load no inspector resources. Exercise network inspection with sentinel field values. No form data, cookies, raw customer payloads or arbitrary paths enter a context request or copied link.

**Prove and recover.** Test the installed version pin, nested control, delayed redraw, keyboard, phone, route switch, teardown and authenticated re-entry. Reuse the host's enable switch and last compatible asset set. A host build change requires that host's authorization.

### P07

**Report a discrepancy and establish intent.** Begin with [the owner inbox](design/atlas/snapshot/screens/fdinbox.png), [investigation](design/atlas/snapshot/screens/investigation.png) and [decision](design/atlas/snapshot/screens/03-owner.png). Extend [owner workflow](vision.md#use-cases), [diagnostics](contexture-developer-guide.md#optional-log-preview-and-watch-settings), `web/src/{context-actions.tsx,mapping-review.tsx}` and the scoped proposal store. Build a persistent case with a return placement, discussion, owner, reason and activity. Keep an incident separate from the work item it may share.

- **P07.1** From a selected blade, show exactly what will be attached. Submit an authorized sanitized report and retry it. Link the matching bug `TODO-003` once. Show possible duplicates for human selection when ambiguous. Two different reports may supply different observations to the same case.
- **P07.2** Group inbox entries by affected decision and scope. Show consequence, affected actors, unknowns, current owner, policy, conflicting code and outcome-level evidence together. Open each source and return. Repeated delivery never floods the inbox. A deferred item remains discoverable with its reason.
- **P07.3** Holding the case prevents generation. Keeping the rule records intent and the permitted investigation scope. Changing wording creates a distinct, versioned owner proposal. A stale or unauthorized confirmation fails without changing the case. Demonstrate rejection, clarification, reopen and tenant isolation.
- **P07.4** The same case is reachable from the feature, bug, failing criterion and original placement. Resuming after a restart preserves history and access controls. A reply draft includes safe facts and the next action only. Reporting sends no reply and grants no code, test or deployment privilege.

**Prove and recover.** Race two submissions and two owner decisions. Verify a bare ID cannot select another workspace. On service failure retain only the permitted draft and allow retry. Disable reporting independently of read-only help.

### P08

**Give an agent enough context to propose a bounded change.** See [agent view](design/atlas/snapshot/screens/agent.png), [brief](design/atlas/snapshot/screens/04-brief.png), [patch](design/atlas/snapshot/screens/05-patch.png), [alternative](design/atlas/snapshot/screens/counterexample.png) and [expired brief](design/atlas/snapshot/screens/08-expired.png). Extend [agent integration](vision.md#surface-3-agents), `src/{mcp,client,api}.rs`, `web/src/context-model.ts` and the shared plugin references. A deterministic proposal adapter can exercise the integration in a fixture. Label its results. Actual provider use needs a permitted configuration and scope.

- **P08.1** For “Understand behavior”, “Investigate a failure” and “Plan a change”, provide a readable brief, exact references and expandable JSON, with size and omitted records. Compare CLI, agent and portal for the same authorized objective. Distinguish an estimate from measured tokens. Withhold expired notes and list what needs rechecking.
- **P08.2** The incident brief contains `SV-011`, `DEC-002`, `CASE-003`, the error location, synthetic setup and `F144-007`. Exclude the actual visit ID, names, contact details, site address, credentials and unrelated records. Treat imported text as evidence. A malicious note cannot change instructions, scope or approval.
- **P08.3** Generate a candidate diff limited to the worker guard and test changes. Compare it with the shared alternative by affected caller, intended result, uncertainty and required regressions. A patch outside the permitted paths or a provider refusal remains unexecuted. A person can revise the request or continue manually.
- **P08.4** Change the base, policy version, relevant evidence or access. The old brief becomes unusable. Show the changed inputs, retain prior attempts and require regeneration or explicit revalidation. Invalidate affected runs and technical approvals. Never inherit an owner decision for changed intent.

**Prove and recover.** Snapshot the redacted packet, objective differences and exclusions. Confirm no provider traffic in offline mode. Exercise stale base between generation and save, unavailable provider and oversized context. Revoking the provider leaves the case, human review and source links usable.

### P09

**Replay the exact candidate and collect independent reviews.** Compare [blocked experiment](design/atlas/snapshot/screens/06-blocked.png), [successful replay](design/atlas/snapshot/screens/07-replay.png) and [approvals](design/atlas/snapshot/screens/09-approvals.png). Extend the [API plan](contexture-developer-guide.md#cli-mcp-and-http-reference), [test contract](docs/studio-delivery.md) and [owner process](vision.md#use-cases). Design a server-validated state machine with an isolated, authorized runner. Do not execute arbitrary commands from records.

| Required replay | Acceptance |
|---|---|
| `CASE-001` | Valid site contact receives the intended confirmation. |
| `CASE-002` | Opt-out leaves the email queue empty. |
| `CASE-003` | Missing site contact preserves the visit and queues no email. |
| `CASE-005` | A browser assertion sees the follow-up warning. |
| `CASE-F144` | A legitimate billing receipt still reaches the verified billing contact. |
| `CASE-006` | After a request for changes, duplicate delivery of the visit event records one flag and no email. |

- **P09.1** Bind the candidate to scope, base, exact diff digest, brief digest, suite definition and runner result. Use synthetic seeded input and isolated effects. Show expected, assertion, actual, environment and duration per check. A timeout, skipped mandatory check, missing runner or untrusted run blocks progression.
- **P09.2** The shared alternative fails the browser warning and billing receipt checks. Server-side review and release attempts fail even if the UI is bypassed. Switching back requires a new replay. Previous failed attempts remain readable. Current release evidence stays unchanged.
- **P09.3** After five narrow checks pass, request `CASE-006`. Reset technical approvals, include the additional check and require six current passes. A later base change repeats invalidation. Permit engineering and QA review in either order, each by an authorized reviewer independent of the proposing agent.
- **P09.4** With one approval, review release stays blocked. With two valid receipts and current policy, show exactly what can proceed. Simulate revoked authority, changed patch, duplicate approval, branch race, cancellation and reordered runner events. No stale candidate can advance.

**Prove and recover.** Convert the transitions and illegal actions in [cycle tests](design/atlas/cycle.test.mjs) into service tests with authenticated roles and persistent state. Kill the runner mid-check and reconnect. Preserve partial logs with safe redaction. Cancel outstanding work before switching the runner off.

### P10

**Reconcile the release and return to the original workflow.** Refer to [release](design/atlas/snapshot/screens/10-release.png), [updated context](design/atlas/snapshot/screens/11-context.png), [dispatch verification](design/atlas/snapshot/screens/12-verified.png), [reply](design/atlas/snapshot/screens/13-support.png) and [expected change set](design/atlas/snapshot/FD-218.json). Extend [history](vision.md#later-and-only-when-the-basics-are-useful), [owner delivery](vision.md#use-cases), `src/json/{store,library,publication}.rs` and maintenance guidance.

- **P10.1** Revalidate approvals at the attempted handoff. Record candidate, merge, post-merge run, deployment environment and verification as different events with independent evidence. Consume trusted receipts under host policy. The first version can observe externally performed actions. Never infer deployment from merge, or execute one because the demo has a button.
- **P10.2** A verified release updates only affected records. Close work only after the board’s required owner acceptance. Compare all ten changed IDs and four unchanged records from the full walkthrough. Project current results onto rules, usage, search, inbox, linked guides, test plans, diagrams and agent guidance. Preserve authored text and reviewed wording. Keep prior failure `#8241`, timeout gap and stale clock note discoverable. Where required, submit a reviewable guide change instead of republishing it.
- **P10.3** Repeated receipts have one effect. If an author edited `DOC-004` after the brief, preserve their work and flag the exact conflict. A partial update cannot show the case as fully reconciled. Retry after resolving conflicts. No path can silently skip an affected record.
- **P10.4** Verify the deployed revision from the starting placement with missing and valid contacts, disabled notifications and duplicate delivery. The original reporter can confirm or reopen. Show a safe support draft only. On rollback or a failing post-merge check restore the warning, invalidate dependent guidance, reopen work and keep both release histories.

**Prove and recover.** Replay success, rollback, late receipts, interrupted projection and failed verification against a controlled fixture. Compare inbox, portal, blade and agent retrieval at each state. Recovery is an auditable correction and re-index. It never resets history or deploys a different build automatically.

### P11

**Bring in a real-shaped workspace without losing its sources.** Use [settings](design/atlas/snapshot/screens/settings.png), [indexing](design/atlas/snapshot/screens/index.png) and [area progress](design/atlas/snapshot/screens/fdindex.png). Start in [onboarding](contexture-developer-guide.md#install-in-a-new-host), [ingestion](contexture-developer-guide.md#how-product-data-changes), [scheduling](contexture-developer-guide.md#indexing-and-external-evidence), `tools/rebuild.mjs`, `plugins/contexture/skills/` and the existing trace queue. Preserve the default action on both clients.

- **P11.1** From an unconfigured fixture, show detected workspace and the independent hosting and inspection choices. Exercise cancel, offline, reuse, native and Docker planning. Resume only missing choices. No scan writes, host edits or service starts from `--inspect`. Enable, skip and disable have separate effects. A service problem preserves the handbook.
- **P11.2** Trace unfinished backend work first, then UI, tests, docs and providers. Compare canonical sources including spreadsheet content beyond table ranges. Show pending, claimed, reviewed, stale, conflicting and unmapped counts with a denominator. A candidate path or scanned file never counts as verified behavior.
- **P11.3** Simulate disjoint authorized workers, an expired claim, a resumed run and source changes during submission. The coordinator rechecks evidence and merges only valid findings. Sequential mode reaches the same result. A shared implementation gets a separate applicability review per product.
- **P11.4** Preserve startup instructions, scoped operating rules, work checkpoints, schedules and tags. A recurring job has separate desired configuration, provider sync state and observed run history. Import, restore, indexing and plugin installation start no recurring job, Git hook or autonomous agent.
- **P11.5** Package and inspect both client manifests and every shipped skill. A missing skill, description, reference or incomplete setup package must fail validation. Exercise the installed read path against an authorized checkout and the write path in a fixture only.

**Prove and recover.** Start with `tests/rebuild.test.mjs`, `tests/trace.test.mjs`, `tests/maintenance.test.mjs` and `tests/inspector.test.mjs`. Show restart, no-op refresh, provider drift and a second product. Keep the last verified package and workspace available. Roll back a host pin independently of software upgrades.

### P12

**Prove replacement and adoption.** Review [research](design/atlas/snapshot/screens/research.png), [workbook replacement](vision.md#replacing-the-workbook), [migration](docs/workbook-migration-plan.md), [parity matrix](docs/workbook-parity-matrix.md) and [verification](docs/verification-plan.md). This phase requires evidence beyond the mock. Plan the pilot with the authorized product owner before any cutover.

- **P12.1** Recount a newly authorized source snapshot. Reconcile every source item, including hidden lookups, repeated work IDs and out-of-table data. Account for conflicts, owner exceptions, unsupported content, derived values, access and provenance. Matching totals alone are insufficient.
- **P12.2** Prove the workbook workflows below with an identified owner and an independent reader. Verify a product without a workbook too. The source remains authoritative until an explicit, scoped cutover. Avoid concurrent editable copies. Confirm export, backup, clean restore, saved scoped links and a reader session against the restored snapshot.
- **P12.3** Run the complete incident in a controlled pilot with independent accounts. Capture evidence for every denied action, stale approval, release failure and rollback. Check direct links, browser storage, cached search, logs, exports and public projections for protected content. No unresolved critical disclosure or authority bypass.
- **P12.4** Run the [usability study](#usability-and-scale-study). Compare measured results with agreed pilot targets. Record friction and dangerous misunderstandings, fix and repeat high-risk tasks. A synthetic dataset or an agent walkthrough cannot stand in for human observations.

**Prove and recover.** Provide a signed-off reconciliation report, measured usability results, access matrix, retained exceptions, rollback rehearsal and named owner for each remaining issue. If a gate fails, keep the former source authoritative and limit the new UI to the verified pilot scope.

## Workbook and skill continuity

Keep [WB-01 through WB-14](docs/workbook-parity-matrix.md) as the field-level contract. The historical sample has 2,317 identity-bearing rows, including 84 outside declared ranges. These numbers describe the supplied historical baseline only. The synthetic 300-feature example is a navigation workload. Never reconcile one to the other.

| Workbook responsibilities | Production destination and acceptance | Phases |
|---|---|---|
| WB-01 `00_START`, WB-12 `99_AGENT_RULES` | Workspace guidance, precedence, original rule numbers and scoped triggers. Demonstrate identical startup and task lookup in both clients. | P08, P11 |
| WB-02 `01_INDEX`, WB-13 `98_LISTS` | Features, areas, live typed pickers and derived counts. A new ID appears immediately. Recover all source exceptions. | P02, P03 |
| WB-03 `02_FEATURE_RULES`, WB-04 `03_ARCHITECTURE_DESIGN_RULES` | Preserve exact wording, owner, scope, status and independent evidence. Browse a UI placement and reverse the journey from a shared symbol. | P01–P04, P06 |
| WB-05 `05_TODO`, WB-10 `12_IN_FLIGHT` | Typed bug, question and task queues with answers, branch, work ID and many ordered checkpoints. Resume the original plan after interruption. | P03, P07–P10 |
| WB-06 `06_FUTURE_IDEAS`, WB-11 `55_ERP+CRM_WIP` | Promote one idea without losing history. Keep internal design alternatives, owner feedback and draft documents out of customer publication. | P03, P05 |
| WB-07 `09_KNOWN_GAPS`, WB-08 `10_TAGS` | Maintain auditable vocabulary and gap ownership. A closed task alone cannot resolve missing evidence. Preserve assignments across rename and restore. | P02–P04, P10 |
| WB-09 `11_AGENT_NOTES` | Scope, source, revision, timestamp, limit and freshness. Direct and inherited notes are distinguishable in the editor and agent projection. | P03, P08 |
| WB-14 `99_AGENT_RECURRING_JOBS` | Preserve schedule, owner, time zone, enabled intent, external identity and run state. A dry migration never schedules an occurrence. | P11, P12 |

[Setup](plugins/contexture/skills/setup/SKILL.md) owns independent installation choices. [Document product](plugins/contexture/skills/document-product/SKILL.md) remains the default backend-first resume workflow. [Audit product](plugins/contexture/skills/audit-product/SKILL.md) checks every registered guide and reports unresolved evidence and owner overrides. [Contexture](plugins/contexture/skills/contexture/SKILL.md) handles discovery, scoped lookup and proposals. [Maintenance](plugins/contexture/skills/contexture-maintain/SKILL.md) follows affected paths and preserves decisions and evidence. [Deliver redesign](plugins/contexture/skills/deliver-redesign/SKILL.md) is for implementing this roadmap in the software checkout. None authorizes itself to change a host.

## Usability and scale study

These are proposed pilot targets and experiments. Agree on the thresholds with the pilot owner before measurement. No human study or production benchmark is claimed.

1. Give five unfamiliar participants per human persona realistic starting points. Ask them to explain $500, find the worker line, identify the conflicting receipt caller, locate the unchecked warning, write a guide or verify a fix according to role. Record completion without coaching, time, wrong turns, recovery and correctness. Target at least four of five on each core task and zero mistaken claims that approval means shipped.
2. Seed three wrong facts across intent, observed path and run evidence. Measure who detects each, where they look and whether they can recover. Treat disclosure of restricted content or an unauthorized action as a release blocker.
3. Use twenty misspellings, synonyms and source terms alongside exact IDs. Target the intended item in the first five results on at least eighteen, with all exact authorized IDs first. Repeat across scopes, phone, keyboard and screen-reader workflows.
4. Run the same synthetic repair task with a bounded brief, the permitted full record and no retrieval. Compare correct fixes, broken callers, unsupported claims, stale inputs, tokens, time and cost. Record the model and configuration. Use identical permissions and stop at a candidate.
5. Benchmark a cold import, incremental edit, warm search, caller lookup, document open and case replay on the saved scale workload. Add an uneven fixture with a high-fan-out component, duplicate titles, long labels, missing permissions and stale links. Report p50/p95 and bytes over repeated trials with hardware and revision. Initial local targets are warm search under 300 ms p95 and useful detail under one second p95. Investigate regressions before raising budgets.

## Shared exit gates

- **Behavior.** Demonstrate the user outcome from entry to return on a disposable native-format workspace. Include at least one failure and recovery, one stale or denied case and a regression check for the preceding journey. Use exact acceptance IDs in the evidence report. If an adapter is a fake, name the remaining proof.
- **Access.** Enforce policy at the server and projection boundaries. Test allowed and denied access in two scopes, including direct lookup, links, copy, export and cached reads. No privileged actions based on client-supplied roles. Use synthetic sentinels for privacy checks.
- **Data.** Demonstrate upgrades from existing records, re-read, replay safety and rollback. Preserve authored data, pending decisions and immutable evidence. Document new schema versions, private state ownership, backup and recovery. Verify the supported Git format on a clean restore.
- **UX.** Compare the relevant saved screens to the implemented flow on desktop and phone. Verify keyboard, focus return, narrow layout, loading, failure and recovery. Check console and unexpected network activity. Capture new evidence under a phase-specific path, leaving the original design archive intact unless intentionally revising the design.
- **Integration.** Update the canonical guide, applicable specs, client examples and tests in the same change. Follow `AGENTS.md` for local plugin reload, installed read-only inspection and generated guide synchronization. Avoid live writes in verification. No automatic commits, publication, deployment, hook installation, rule approval or messages.

### Verification commands

Run from the software root. The design archive checks require Node. Rebuilding the demo uses Node 22.14+ and the locked web dependencies. The isolated browser scripts need the Playwright module and a browser as described in the [guide](contexture-developer-guide.md#saved-design-and-phase-handoff). Open the saved files directly if no server is running.

```sh
node --test tests/rebuild.test.mjs
node --test design/atlas/model.test.mjs design/atlas/cycle.test.mjs design/atlas/archive.test.mjs
node design/atlas/smoke.mjs design/atlas/snapshot/Contexture.html
node design/atlas/workflow-smoke.mjs design/atlas/snapshot/FD-Maintain.html
```

Choose additional checks by the changed surface. Always add a focused regression for actual production work. The following commands do not imply that a redesign phase is implemented.

| Change | Verification starting point |
|---|---|
| Rust workspace, reader or API | `cargo build --locked` then `node --test tests/json-workspace.test.mjs tests/maintenance.test.mjs` and targeted Rust tests |
| Portal or reader | `npm run typecheck --prefix web` and `npm run build --prefix web` plus browser checks for the implemented route with a disposable server |
| Inspector | `node --test tests/inspector.test.mjs tests/placement.test.cjs` plus enabled, skipped and disabled fixture builds |
| Discovery and plugins | `node --test tests/trace.test.mjs tests/rebuild.test.mjs` plus inspection from the registered host and writes in a fixture |
| Capture and migration | Review `tests/operation_capture_test.py`, `tests/workbook_release_test.py` and the parity matrix. Use a sanitized copy approved for the test. |
| Design refresh | Use the guide's capture sequence. Review image changes and filtered gallery links before replacing the inventory. |

## Handoff log

**Original baseline · design only.** The source, two standalone examples, guided tour, review, generated records and 77 captures are available in this checkout. The five skill definitions and two client manifests include the contributor workflow. At this baseline no production phase had been accepted. The first target was **P01.1** and an isolated two-product reader fixture. A useful first comparison is [the refund decision](design/atlas/snapshot/screens/overview.png) against [the current portal](web/src/handbook.tsx).

For each later thread, update the ledger and append one short entry here under a heading like `### P01 · YYYY-MM-DD · In progress`. The phase helper picks up the last matching heading. Keep implementation evidence in tests, fixtures or appropriately protected artifacts. Use this structure so another thread can resume without its predecessor's transcript.

| Field | Record at handoff |
|---|---|
| Phase, status, date and revision | Ready, in progress, blocked or verified. Include the working tree state if uncommitted. |
| Delivered journey | Start link, inputs, actor, visible result and exact return path. State what remains simulated. |
| Acceptance evidence | One row per ID with pass, fail or unrun, command, result and evidence path. Include rollback and cross-scope results. |
| Contract and migration changes | IDs, affected clients, data ownership, decisions, feature switches, owner questions and recovery steps. |
| Next thread | First unproved ID, smallest reproducer, existing test to extend, dependent work now unblocked and any authorization needed. |


#### Local verification for the following handoffs

These entries share the uncommitted working tree on `feature/design` at base `10f6613`. Run the [focused commands](contexture-developer-guide.md#developing-contexture) with `CONTEXTURE_TEST_BIN` set to the release binary. Each row below refers to its phase's named test files. **Pass** covers the stated fixture behavior. **Partial** identifies a successful local check with further proof needed. **Unrun** applies to the live gate even where the checker itself has tests. The [guide](contexture-developer-guide.md#portal-and-embedded-help) covers data ownership, configuration, credentials and recovery. Run `node examples/monorepo/scripts/pilot.mjs` for the [Fieldwork pilot](docs/fieldwork-pilot.md). Its [report](docs/fieldwork-pilot.json) covers the live local app, service, plugin and browser. Actors and events are synthetic. Each pass below applies only to its recorded scope. The original host and its service were untouched by the pilot. Both design walkthroughs remain separate demonstrations.

### P01 · 2026-12-13 · Verified in fixtures

[Open a refund operation](docs/explorer-delivery.md) from Product explorer. Follow the selected step, return with Escape and use Handbook for saved captures. Run [explorer tests](tests/explorer.test.mjs) against the [two-product workspace](tests/explorer-fixture.mjs). Extend the assistive technology study in P12.

| ID | Result | Evidence |
|---|---|---|
| P01.1 | Pass | Product selection, desktop ticket cleanup, colliding IDs, forbidden source, bad credentials and direct links checked. |
| P01.2 | Pass | Settlement, approval, missing span and missing check shown independently. Actor-specific impact uses reviewed rule versions and source digests. Ambiguous and stale boundaries are withheld. |
| P01.3 | Pass | Overlapping uses, step inspection, keyboard return, late failed checks beyond the first page and changed source digests. |
| P01.4 | Pass | Desktop and phone, Mermaid sequence and flow, forced failure, readable text, download, Back and hostile labels. |

### P02 · 2026-12-13 · Verified in fixtures

Use [Features and Shared code](docs/explorer-delivery.md) in the scale product. Follow a caller, return with Back or clear the saved view. Run [explorer tests](tests/explorer.test.mjs). Repeat with independent participants under P12.

| ID | Result | Evidence |
|---|---|---|
| P02.1 | Pass | 300 features, 3,300 rules, 15 areas, seven components, filters, pins and scope switching. |
| P02.2 | Pass | Twenty of twenty top-five matches, exact IDs first, linked-rule discovery and outdated page refusal. |
| P02.3 | Pass | Compared 52 caller IDs, grouped expectations, recovered the F144 billing exception and restored position on return. |
| P02.4 | Pass | Perspective switching retains record identity. Twelve-result pages omit source bodies. Restricted IDs stay hidden. |

### P03 · 2026-12-13 · Verified in fixtures

Use [Record studio](docs/studio-delivery.md) as owner. Confirm a reviewed change, then restore it through Archived and history. Run [service tests](tests/studio.test.mjs) and [browser tests](tests/studio_smoke.mjs). Next verify the retention and deferred-review workflow with an operator.

| ID | Result | Evidence |
|---|---|---|
| P03.1 | Pass | Scoped native records, typed forms, archived skill and restoration tested. |
| P03.2 | Pass | Owner preflight, exact confirmation, reason, denied writes and preserved history. |
| P03.3 | Pass | Promotion, duplicate guard, question closure and scope limit. All eight inherited notes remain readable with an overflow warning. |
| P03.4 | Pass | Concurrent saves expose a recoverable field conflict. Replayed a split journal once and preserved a conflicting third-party edit. |

### P04 · 2026-12-13 · Verified in Fieldwork

Open [Test cases](docs/studio-delivery.md#record-assertion-evidence) and select a linked criterion. Return to the feature from the record. Run [Studio tests](tests/studio.test.mjs) and [editor checks](tests/studio_smoke.mjs). Removing the scoped runner credential stops new reports. Fieldwork submitted observations from a separate runner and Chrome.

| ID | Result | Evidence |
|---|---|---|
| P04.1 | Pass | Saved separate effects with rule-specific mappings. Current lookup exposes Studio criteria and mapped evidence separately from authored scenarios. |
| P04.2 | Pass | Passed, failed and unmapped effects remain separate after a partial report. |
| P04.3 | Pass | The isolated runner and Chrome submitted seven separate unit, integration and browser results per build. Identical retries succeeded. Wrong scope, version and conflicting evidence were rejected. |
| P04.4 | Pass | Filtered failures, stale observations, restored definitions and retained evidence checked. |

### P05 · 2026-12-13 · Verified in Fieldwork

Use [Documents](docs/studio-delivery.md#review-audience-specific-guides). Preview as the intended reader, return to editing or withdraw an edition. Run [Studio tests](tests/studio.test.mjs) and [editor checks](tests/studio_smoke.mjs). Fieldwork compared the three internal audiences and a separate customer projection.

| ID | Result | Evidence |
|---|---|---|
| P05.1 | Pass | Created stakeholder, developer and QA guides. Reopened drafts, compared reader order, cancelled edits and repaired a rejected diagram. The [guide pilot](examples/monorepo/scripts/pilot-guides.mjs) compared all three downloads. |
| P05.2 | Pass | Links retain applicable evidence and show a discrepancy when the referenced outcome disagrees. |
| P05.3 | Pass | Approved editions pin reviewed summaries, outcomes and digests. Missing evidence, changed references and withdrawals block unsafe republication. |
| P05.4 | Pass | Customer search, direct links and downloads exposed the approved projection only. Withdrawal blocked all three. Hostile input, browser storage and ten hidden searches were checked. |

### P06 · 2026-12-13 · Verified in Fieldwork

Enable the [development adapter](plugins/contexture/skills/setup/inspection.md) in a disposable app. Use a mapped input and return with Escape. Run [inspector](tests/inspector.test.mjs) and [placement](tests/placement.test.cjs) checks. Disable the adapter or return to an earlier host pin. Fieldwork used both action and result placements.

| ID | Result | Evidence |
|---|---|---|
| P06.1 | Pass | Nested and late controls, focus, pointer, compact placement, route changes and teardown checked. |
| P06.2 | Pass | Whole-cent boundary, role mismatch, warning, scoped path link, branch-specific assertions and UI, API and job steps tested locally. |
| P06.3 | Pass | The sent-confirmation marker shows the event and job, labels static analysis, requests runtime evidence and returns a scoped link. The sample worker independently shows its actual decision. |
| P06.4 | Pass | Checked disabled, unsupported, stale, denied and offline paths. In Chrome the map omitted cookies and field sentinels. Local inspection sent zero portal requests. |

### P07 · 2026-12-13 · Verified in Fieldwork

Follow [Report & investigate](docs/cases-delivery.md) to Review inbox. Resume from the product link or hold the case. Run [case tests](tests/cases.test.mjs) and [browser checks](tests/cases-smoke.mjs). Stop new reports with `CONTEXTURE_CASE_REPORTING=off`. Fieldwork used distinct credentials. Personal identity review remains part of adoption.

| ID | Result | Evidence |
|---|---|---|
| P07.1 | Pass | Fixed observations, scoped duplicate selection, recurrence after closure, concurrent reports and restrictions tested. |
| P07.2 | Pass | Owner inbox grouped the decision, showed affected actors, evidence, failure and unknowns. Linked records returned to the same case. Duplicate, hold and reopening tests passed. |
| P07.3 | Pass | Hold blocks generation. Scope confirmation, versioned Studio wording review and return to the selected case, reopening and rejection tested. |
| P07.4 | Pass | After an empty-volume restore, the reporter reopened the original report from Dispatch and followed six return links including the bug and failing criterion. Read-only traversal preserved history. |

### P08 · 2026-12-13 · Verified in Fieldwork

Open [Agent tasks](contexture-developer-guide.md#run-an-agent-task) from a record or confirmed case. Review a draft, return to the case and load it into the candidate editor. Run [tasks](tests/tasks.test.mjs), [CLI and MCP parity](tests/json-workspace.test.mjs) and [cases](tests/cases.test.mjs). Disable the automation and cancel active tasks before removing provider settings. The [Fieldwork CLI comparison](docs/fieldwork-models.md) used both signed-in providers on synthetic data. Repeat with the saved prompts through `--verify` without spending account quota.

| ID | Result | Evidence |
|---|---|---|
| P08.1 | Pass | Three objectives, JSON, estimates, exclusions and identical current HTTP, CLI and MCP plan. |
| P08.2 | Pass | [Incident privacy tests](tests/cases.test.mjs) verified SV-011, DEC-002, CASE-003, the worker line, synthetic setup and F144-007. Imported free text and malicious notes stay out of the case packet. |
| P08.3 | Pass | Fieldwork generated and applied a local guard and test diff and rejected a shared-path change. Browser tests compared scoped proposals and callers. Controlled tests exercised provider refusal and draft handling. Both real CLIs independently proposed the correct guard with retrieval. Their text was never executed. |
| P08.4 | Pass | Base, permissions, case intent and evidence drift block reuse. Stale completion is withheld. |

Additional coverage exercises provider selection, duplicate commands, cancellation, replacing automations, adding, editing and deleting a skill, restore suppression and separate consent for automatic full briefs.

### P09 · 2026-12-13 · Verified in Fieldwork

Use [candidate review](docs/cases-delivery.md#http-contract) to inspect a replay or return to the candidate. Run [controlled receipt tests](tests/cases.test.mjs). Revoke observer credentials to stop new authority. The Fieldwork producer replays a fixed suite inside a disposable container.

| ID | Result | Evidence |
|---|---|---|
| P09.1 | Pass | Bound the candidate to reviewed files, base, brief and required suite. A read-only, non-root, network-isolated [runner](examples/monorepo/scripts/pilot-replay.mjs) returned measured checks. Missing, untrusted, skipped and timed-out results blocked progression. |
| P09.2 | Pass | Failed alternative, partial replay and blocked review enforced at the service. |
| P09.3 | Pass | New regressions accumulate across revisions and require a fresh candidate, replay and reviews. |
| P09.4 | Pass | Distinct technical approvals, revocation, current authority and duplicate handling exercised with controlled accounts. |

### P10 · 2026-12-13 · Verified in Fieldwork

Use the [release journal](docs/cases-delivery.md#recovery-and-evidence) and return to the original reporter. Run [case tests](tests/cases.test.mjs). Record rollback as a successor event. Fieldwork verified both the corrected build and rollback at the original placement.

| ID | Result | Evidence |
|---|---|---|
| P10.1 | Pass | Handoff, merge, merged run, deployment, reporter verification and owner acceptance recorded as distinct controlled events. |
| P10.2 | Pass | [Release checks](examples/monorepo/scripts/pilot-release.mjs) verified ten effects, four unaffected records, work closure, guide review, stale note, timeout gap and prior failure 8241 across the portal. Authored claims and Studio evidence remain independent. |
| P10.3 | Pass | Retried receipts preserve the newer DOC-004 edit and require explicit conflict handling. Post-acceptance edits trigger review. |
| P10.4 | Pass | An incorrect merge failed verification. The corrected release passed missing, valid, disabled and duplicate cases in Chrome. Rollback reopened work, changed guidance, retained both histories and restored the warning. |

### P11 · 2026-12-13 · Verified in Fieldwork

Open [Indexing](contexture-developer-guide.md#indexing-and-external-evidence) after setup. Use the trace coordinator to renew or reclaim work. Run [rebuild](tests/rebuild.test.mjs), [maintenance](tests/maintenance.test.mjs), [trace](tests/trace.test.mjs), [inspector](tests/inspector.test.mjs), [Studio](tests/studio.test.mjs) and [task](tests/tasks.test.mjs) checks. Revert the plugin pin independently of stored data. Dispatch and Billing share a policy with different caller requirements.

| ID | Result | Evidence |
|---|---|---|
| P11.1 | Pass | Hosting plans, offline and reuse paths, opt-in inspection and read-only startup exercised in fixtures. Ran [Fieldwork](examples/monorepo/README.md) in an isolated Compose stack with two products. |
| P11.2 | Pass | Both products were compared with fresh sources. Two rows outside tables and a hidden ID substitution were detected. Tracing preserved denominators through incomplete, stale and conflicting states. |
| P11.3 | Pass | Separate Dispatch and Billing reviews yielded six current tasks each. Sequential and overlapping runs matched after lease, drift, expiry, resume and late submission checks. |
| P11.4 | Pass | Typed desired schedules, separate provider observations, duplicate and stale receipts, no scheduling or import-triggered dispatch. |
| P11.5 | Pass | Five skills, both client manifests, both marketplaces, hook and MCP checks and negative packaging tests. [Package checks](tests/rebuild.test.mjs) passed. Both enabled local clients matched `0.14.1-local.4038168c95d907a0` and the installed read-only inspection returned two products. Product writes tested in fixtures only. |

### P12 · 2026-12-13 · Fieldwork engineering checks passed, study and costs deferred

Run the [Fieldwork pilot](docs/fieldwork-pilot.md) on the [monorepo](examples/monorepo/README.md). Recheck the [evidence](docs/fieldwork-pilot.json) with `node --test tests/documentation.test.mjs tests/pilot.test.mjs`. Run the [workflow checks](docs/fieldwork-workflows.md) and [CLI replay](docs/fieldwork-models.md) against the release service. All nine credentials are distinct. One automated driver exercised them. The following passes apply to Fieldwork engineering behavior only. There is no human signoff, change in source authority or approval to adopt another product.

| ID | Result | Evidence |
|---|---|---|
| P12.1 | Pass | Two readers reconciled the independent [Dispatch source](docs/pilot.md#p121) across 14 sheets, 16 rows and 103 populated cells. They checked hidden identities, both steps of one work ID, 12 cells outside tables, formula cache and the annotation discrepancy. Eight altered inputs were rejected. Four drafts remain pending. |
| P12.2 | Pass | [All 14 workflows](docs/fieldwork-workflows.md) matched between the Fieldwork owner and a separate scoped reader. Exports, backup, restore to empty volumes, versions and all 14 reader links passed. Billing remained unchanged without a workbook. These are automated account checks. |
| P12.3 | Pass | [Separate credentials](docs/cases-delivery.md#access-and-setup) for the reporter, reader, proposer, owner, runner, QA, engineering, release and customer exercised the incident. The driver captured 72 rejected requests, cold re-entry, stale approval, failed merge, reporter verification, rollback and checks of storage, links, search, logs and downloads. |
| P12.4 | Partial | All 20 scoped searches ranked in the first five, with exact IDs first. Both [scale workloads](docs/pilot.md) met the proposed search and detail thresholds. [Six CLI tasks](docs/fieldwork-models.md) yielded four correct guards and two deferrals. The [human study and cost accounting](issues.md#to-dos-carried-over) are deferred. The two deferrals left no candidate to regression-test. |

The [follow-up list](issues.md#to-dos-carried-over) explains when to resume P12.4. No participant recruitment or further provider runs are needed now. For any external adoption, obtain the authorized snapshot, named owner and independent reader, then gather the [private evidence](docs/pilot.md) for that scope. Keep the source authoritative until explicit signoff.
