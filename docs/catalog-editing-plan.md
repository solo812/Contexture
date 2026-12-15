# Catalog editing, work records, and ownership plan

Before applying any business-rule edit, require [confirmation of the exact change](data-stores-plan.md#business-rule-confirmation). Scope approval and rule confirmation are separate actions.

**Current editor.** Open the exact handbook record, check its editable fields, review a diff and supply a reason. The [private handbook commands](../plugins/contexture/skills/contexture/references/drafts.md#private-handbook-changes) use the same expected version. The inspector can copy a scoped request or open the [review inbox](cases-delivery.md). The JSON service writes the selected handbook and private journal on confirmation. It never edits application code or installed skill files.

[Build roadmap](../initial-build-md.md) · Phase 4 · [Data stores](data-stores-plan.md)

## Editor availability

Open [Record studio](studio-delivery.md) for features, rules, decisions, to-dos, enhancements, notes, skills and recurring job definitions. Use **Test cases** for criterion and assertion mapping, and **Documents** for ordered blocks and audience previews. [P03](../contexture_redesign.md#p03), [P04](../contexture_redesign.md#p04) and [P05](../contexture_redesign.md#p05) define the expected journeys and remaining gates.

The owner reviews dependencies, changes and a reason before accepting a version-bound preview. A conflicting save requires rebase and fresh review. Retirement and draft deletion retain identity. Restore creates a successor and keeps reviewed reference versions. Editing a criterion can invalidate prior evidence without altering the original report. A configured [change subscription](../contexture-developer-guide.md#run-an-agent-task) can request advisory work for selected confirmed changes. Restoring history cannot start a provider.

The following work packages describe the broader target, including source-file adapters, inverse relationship editing and custom metadata.

## Editor work packages

| Area | Build contract |
|---|---|
| Authored catalog | Create, edit and retire operations, features, rules and supported records. Edit scoped relationships from either direction. Validate typed endpoint pairs, product scope, anchors, alias/replacement keys, canonical wording and managed source formats. |
| Start Here and Agent Rules | Replace `00_START` and `99_AGENT_RULES` as entry points. Import accepted precedence and read-when triggers, reviewed rationale and aliases. Support titled sections/reordering, preview and scoped lookup. Preserve Every request vs When applicable. Authoritative instructions come from reviewed repo sources. |
| Content previews | Preview Markdown, Mermaid and authored HTML via isolated render surfaces. Show proposed source files, evidence links, format and diffs. Offer source jump for formats the editor cannot safely round-trip. Implementation code remains editable in the IDE. |
| Typed custom metadata | Define name, type, applicable kinds, validation and indexed filter behavior. Treat definition changes and incompatible existing values as reviewed migrations. |
| Local work state | Own eligible TODOs, notes, gaps, ideas, work claims and in-flight checklists in versioned JSON and protected service events with stable item IDs, versioned history, owner, approval, branch/PR and next open step. Link to records that remain external. |
| Scheduler descriptions and evidence | Edit description and proposed schedule with time zone. Show actual pause, last-run and observed results from the scheduler according to source. Leave scheduler execution authority with its integration. |
| Availability and customer controls | Edit evidence-backed presence and approved customer wording through separate role-checked workflows. Publishing and suppression remain explicit actions under the publication plan. |

## Workbook workspaces and change ownership

Provide explicit fields for owner answers, work and step approvals, completion date, branch, verification, source-linked rationale, and owner ERP/CRM feedback. View active queues by domain, product, status, owner and priority. Keep completed/deleted-at-source entries in history without cluttering active views. Retain worksheet fields and original source keys through migration. Keep scheduler observed fields governed by the provider adapter. [Workbook field matrix](workbook-parity-matrix.md#field-level-contract)

## Save protocol

1. Resolve selected owner, worktree, snapshot and permitted authoring roots. Record base revision and content hashes in an expiring preview. Validate links, relationship impacts, formatting and allowed file changes. Show source path and Git diff to the authorized editor. Keep diagnostics and inferred records read only as evidence, allowing annotations or proposed mappings.
2. On apply re-validate edit permission, expected revision and target digest. Acquire local file/path locks, invalidate inconsistent previews, and use atomic replace with an edit operation journal for multi-file changes. Verify prior and resulting hashes to reconcile an interrupted write safely. Stop on conflicting external changes and keep the rejected proposal available for comparison. Never overwrite unrelated staged or unsaved changes.
3. Queue incremental reindex after writing to the selected working tree. Report written/indexing/ready and last good snapshot separately. Keep versioned edits uncommitted for ordinary Git review. Local records use a transactional compare-and-swap, revision append and audit entry. Validate custom field types and owned record extensions in the same transaction.

## Completion checks

Create or retire a feature, edit a relationship from the inverse side, change an exact rule through its configured source, update Start Here and a scoped Agent Rule, and attach a typed custom field. Verify search, graph and agent reads match the expected revision after indexing. Test concurrent writers, external edit conflicts, path restrictions, unauthorized roles, partial-write recovery, update retries, work-claim conflict and checklist persistence. [Editor acceptance criteria](../contexture_redesign.md#p03)
