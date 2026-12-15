# FD Maintain workbook migration and cutover plan

**Scope.** This applies to a host that elects to migrate the FD Maintain workbook. Other applications can start directly with [source assessment](../plugins/contexture/skills/contexture/references/assessment.md). Preserve existing owners, evidence and stable references until the migration has been reconciled.

[Replacing the workbook](../vision.md#replacing-the-workbook) · [Workbook parity matrix](workbook-parity-matrix.md) · [Verification](verification-plan.md)

## What can be verified locally

The [whole-workbook comparison](../contexture-developer-guide.md#compare-all-workbook-tabs-and-write-english-specifications) reads a normalized snapshot. The [pilot checker](pilot.md) inventories that snapshot and verifies local evidence references. Neither tool directly reads a live workbook, authorizes migration or changes a source of truth. Use a newly reconciled private input for a real pilot. The [two-product example](../examples/monorepo/README.md) and the [Atlas scale model](../design/atlas/model.mjs) are synthetic and cannot satisfy workbook gates.

[Studio](studio-delivery.md) supplies reviewed editing, assertion mappings and guide editions. [Cases](cases-delivery.md) track authorized scope, external receipts and acceptance. The [job registry](../contexture-developer-guide.md#indexing-and-external-evidence) separates desired definitions from observed runs. The XLSX adapter, registration wizard, full mapping review, source reconciliation and controlled cutover described below are migration requirements.

## 1. Inventory and dry run

1. Register the workbook as a private, read-only import source under the intended repository and product. Keep an owner-controlled immutable copy, digest and import timestamp outside version control and the public sample. Record source revision and permissions separately. Archive the workbook for historical lookup.
2. Read XLSX with formula execution, macros, external fetches and live schedule actions disabled. Bound archive resources and validate worksheet XML. Report worksheet name, visibility, declared table/header, actual nonempty range, formulas, cached values, comments, data validation, named ranges, links and supported types. Preserve meaningful metadata and report presentation-only objects.
3. Find table bodies and data-bearing rows beyond the last table row. Use stable keys and expected headers to identify candidates. Record sparse rows, duplicate IDs, unrecognized columns and conflicts. Ignore empty formatted tails. Import the 84 extra rows present in the supplied copy with their coordinates and compare with expected source identity. A new workbook revision is rescanned independently.
4. Record every input with dataset hash, sheet, table or section, source row/cell, original stable key, typed value, source path/anchor, original link target, formula and cached value when present. Store raw Date/DateTime and format separately from normalized timestamp. Interpret historical times using `America/Chicago`, preserve originals and flag ambiguous daylight-saving times rather than guessing. Track input counts, reasons and fingerprints without copying sensitive content into UI preview, command output or version control.

## 2. Map workbook workflows into Contexture

| Pack | Work and dependency | Required proof |
|---|---|---|
| Import registry | Add import jobs, dataset revisions, field mappings, row finding types and audit. Create staging views and safe owner preview. | Preview twice produces identical keys and counts. The live workspace stays available during preview or failure. |
| Identity and vocabulary | Create product and shared source owners, modules, feature and rule keys, aliases, audiences, tags, status mappings and type definitions. Preserve case and stable IDs. | IDs resolve exactly and user pickers show only eligible scoped values. Conflicts and obsolete values require explicit disposition. |
| Canonical and reference resolution | Resolve original rule and detail links, code folder and verified paths using registered sources. Keep authored and canonical wording with separate evidence. | Sample at least one exact FD rule for each rule type. Verify a moved or broken link and historical redirection. Verify no public/engineering scope leak. |
| Graph and computed index | Map both rule sheets and noncontiguous links, exact Feature IDs, test metrics, work, notes and gaps. Add reviewed operation and entry-path relationships where confirmed by product/source. | Recompute feature roll-ups across the entire source range. Categorize differences caused by blank/zero, limited workbook formula ranges, unresolved keys and deduplication. Human operation titles and entry paths remain explicit. |
| Work, notes and design | Import to-dos, ideas, known gaps, agent notes, in-flight plans and ERP/CRM drafts. Parse embedded checklists, with raw text and reviewable structured steps. | Preserve missing status, author and checkpoint fields. Cross-check 43 in-flight rows against 41 identities. Prove a question, note, work claim, completed checkpoint and approved design workflow. |
| Agent policy and jobs | Migrate Start Here, agent rules and recurring definitions as inactive proposals, preserving source attribution and triggers. Link to actual permitted tasks only after review. | Verify startup, scoped guidance and approval across Codex and Claude. Reconcile provider and original task IDs, compare observed history and test duplicate-prevention. |

## 3. Data and write contracts

- Use the stable workspace/product identity plus kind and source key to deduplicate. In-flight source records use Work ID + row type + step number, with a source-row disambiguator for incomplete rows. Rules preserve the original ID across both rule types, and qualify disagreements instead of silently renaming. Preserve raw displayed statuses beside canonical mapped statuses until reviewed.
- Preserve exact rule and feature identifiers and never recycle retired identities. For new FD work, use a unique meaningful lowercase slug with 2–6 hyphen-separated words and no more than 40 characters. Starting from a single to-do reuses its agreed slug as the Work ID under the same work identity. Preserve numbered work IDs supplied by the workbook. For numbered Future, Gap, Note, ERP and Job sequences, seed counters from the highest verified historical value before issuing a new ID. Include Git history where it is available and approved, or surface unverified historic allocation for review.
- Repeated application of an identical dataset and mapping version is idempotent. When the workbook changes, diff at field and reference level against the previous import. Retain manually updated Contexture values and require explicit conflict resolution. A deleted source row becomes a review item. It does not silently delete approved history or a portal-managed record.
- Snapshot promotion is atomic. Bookmarks and source links keep the source identity/anchor. Keep prior active data while import validation, mappings or approval are pending. Store per-row disposition including imported, duplicate same identity, unresolved reference, excluded explicitly or retained as source metadata.
- Separate historical ownership from live write rights. Controlled vocabulary and source mapping changes prepare a diff. Use typed updates for owner answer, rationale, branches, plan status, watch ownership and verification. Run and sync timestamps are provider-observed. Update writers are logged with reason and revision. Engineering MCP provides context. Agents write through approved proposal/review interfaces.
- Keep migration one-way by default. Any coexistence export is a dedicated owned projection and must preserve private scope. The original workbook remains readable for rollback. Never enable two uncontrolled writers for the same field or two dispatchers for one recurring task.

## 4. Application and API delivery

- The proposed **Import workbook** workspace would provide source selection, inventory, mappings, exclusions, issue filters, row/field preview, reconciliation and apply/rollback actions. Preserve linked rules and work in the usual portal surfaces. Show import progress, active snapshot and last successful import.
- CLI and API expose the same import plan, run report, authorization and mappings. Provide reusable test fixtures for XLSX tables, formulas, cached values, hyperlinks, invalid validation and rows outside tables, alongside a private verification process using the supplied workbook. Keep schema version, renderer and import versions in the evidence report.
- Product and work views include scoped search and filters, stable links, controlled vocabulary and clear authority. Work views expose active/resolved/archive, owner, priority, branch, milestones, open checkpoints and blocked reasons. Scheduler view exposes desired, effective, last sync, most recent run and full history.
- When ready to migrate the three recurring jobs, compare provider, external task ID, effective schedule/time zone, owner, prompt revision and enablement. Establish the migration baseline for expected sync (the workbook describes a two-hour window). Prove repeat sync does not duplicate a job, handle daylight-saving shifts, capture failure with no success claim, and require a local owner apply step for real provider changes.

## Reconciliation and cutover

| Stage | Release condition |
|---|---|
| Capture | Immutable workbook copy and checksum, mapping version and audited baseline. Count 2,317 original source rows in this provided copy, with 84 after table boundaries; report updated counts for any later copy. Save workbook/report under the owner's access policy. |
| Dry run | Per-tab and per-kind counts, source and normalized ID reconciliation, matched field/links, unknown statuses, formulas/caches, orphan references, and approved exclusion reasons. Verify narrow private previews and absence from sample/customer products. |
| Parallel comparison | Compare actual operations, rule lookup, feature index roll-ups, test counters, work ownership, notes, current plans, design drafts, agent rules and jobs against the workbook and verified repo. Retain the authoritative workbook write path during comparison. |
| Controlled switch | Freeze the workbook at an agreed capture, import the delta, resolve concurrent edits, verify scheduled bindings, and promote one reviewed snapshot. Change links and prompts only after owner review of parity and CTX gates. Keep the workbook readable and avoid double scheduling. |
| Rollback and recovery | Restore the previous active snapshot and route consumers to their prior authority if needed. Preserve new edits as a replayable reviewed change set. Verify backup, restore, conflict recovery, file integrity and audit. Record owner and cutover decision. |

### Mandatory test cases

- Validate source counts per tab, data below every listed table, note/comment and formula-backed reference handling, duplicates, extra columns, named lookup sets, source whitespace, controlled status and missing evidence.
- Compare expected and observed stable IDs, joins and values. Include a feature with rules beyond row 384, noncontiguous rule rows, a cached mismatch, explicit zero versus missing tests, and work IDs with multiple steps. Validate derived joins after an edit.
- Exercise question and answer, owner-only ERP feedback, archive, note limit, completion after verification, status and schedule drift, missing canonical text, two products plus shared owner, no credential or customer data publication, and reversible restart and cutover.
- Verify owner, engineer, coding agent and orchestrator workflows in Contexture, plus the customer consumer where configured. Verify FD production and current source against the real environment. Preserve fixture-versus-live status and let unresolved real inputs block the affected sign-off.

[Exact field ownership and 14 acceptance IDs](workbook-parity-matrix.md)
