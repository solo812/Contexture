# The Contexture handbook format

[Product vision](product-vision.md) · [Owner workflow](owner-workflow.md) · [Maintenance skill](../plugins/contexture/skills/contexture-maintain/SKILL.md) · [Example tree](../examples/monorepo/contexture)

**Decision.** Store the durable product handbook as Contexture-defined JSON in the consuming repository. Every Git commit then selects the exact product code and handbook together. Owners use the same portal and embedded controls to read and propose changes. They never have to edit JSON. The service validates and resolves records for every client.

**Implementation status.** The [Rust store](../src/json/store.rs) and [handbook API](../src/json/library.rs) read one bound host directory. The portal and MCP share these records. The plugin refreshes the selected Git inputs. The private service manages [review cases](cases-delivery.md) and opt-in advisory agent runs. The full assignment board remains a design target.

## Current workspace extensions

[Studio records](studio-delivery.md#stored-data-and-recovery) retain the Git envelope. The same locked journal stores scoped [incident receipts](cases-delivery.md), job observations, [task automation and attempts](../contexture-developer-guide.md#run-an-agent-task) in private state. Keep it backed up with captures and the corresponding Git revision. Restoring Git files cannot trigger a provider. [Personal preferences](explorer-delivery.md#scope-storage-and-access) remain in the browser.

## Physical design

Place this directory at the participating application's Git root. It is separate from an optional ignored checkout of the Contexture software under `third-party/contexture/`. Only the host's own product records travel with the host commit. An independent portal can connect through a scoped host adapter. A folder without Git can be assessed, but cannot offer commit history.

```text
contexture/
  manifest.json
  products/<product>/
    index.json
    frontend.json
    backend.json
    tests.json
    documentation.json
    operations/<id>.json
    features/<id>.json
    business-rules/<id>.json
    agent-rules/<id>.json
    architecture-rules/<id>.json
    placements/<id>.json
    flows/<id>.json
    tests/<id>.json
    diagrams/<id>.json
    changes/<id>.json
    decisions/<id>.json
```

The manifest declares `format` (`contexture/1`), a repository key, product keys and each product's source roots. Each product index identifies the last source assessment. The four source maps contain relative paths and SHA-256 digests. Each record lives in a plural collection folder under its stable key. The runtime uses a qualified ID such as `feature:accounts`, a key, kind, title, summary, fields, links, editable fields, source, row, version and history. Generated records also carry evidence and a management marker. The [Fieldwork tree](../examples/monorepo/contexture) uses this format. Its [preparation script](../examples/monorepo/scripts/prepare.mjs) exercises the real Git adapter on a temporary copy.

The tree shows a possible product layout. Current records include operations, features, rules, screens, components, decisions, tests, guides, work, notes, skills and job definitions. Studio stores guides under `documents/`, to-dos under `todos/` and enhancements under `ideas/`. The planner creates `trace-work.json` alongside the layer files. Paths, diagrams and scenarios can live in record fields. Dedicated placement, flow, diagram and change collections remain design options. Incident journals, proposals and review receipts stay private.

| Record | What belongs there |
|---|---|
| [Feature](../examples/monorepo/contexture/products/dispatch/features/visits.json) | Plain-language outcome, actor, exceptions and evidence. Each citation names its role, repository-relative file and SHA-256 of the Git blob contents. Extend with symbols, line ranges, verified links and lifecycle as needed. |
| [Business rule](../examples/monorepo/contexture/products/dispatch/business-rules/contact.json) | Stable ID, applicable features and captured wording. The Fieldwork record has sample status and no real approval. Add explicit applicability, exceptions and authority. Keep proposals separate. When another source owns the exact wording, use a verified reference and digest with a labeled summary. |
| Operation, placement and flow | Route template, layout, partial, instance and action keys. Connect UI states to handlers, backend branches, writes, jobs, retries and failure outcomes. Model shared symbols separately from where they are used. |
| Agent and architecture rules | Reviewed trigger, applicability, rationale, precedence and source. Loading a file cannot grant execution rights. |
| Tests and diagrams | Expected cases by level, assertion locations, applicability, run revision and evidence references. Preserve diagram source with references to the steps it illustrates. Keep raw reports outside Git. |
| Change and decision | Sanitized request, scope version, outcome, before and after values, rationale, affected IDs, review reference and evidence digests. Preserve rejected and superseded proposals in permitted history. Keep private discussion outside Git. |

The staged checker compares Git HEAD with the index, checks layer maps and mapped evidence, and flags changed rules. An exact local owner decision can clear a matching rule change on that machine. The receipt includes the prior and accepted record and inventory fingerprint. Local files are trusted by the local operator. This is not a signed CI proof or a hosted identity system. Cross-machine verification, revocation and general-purpose graph validation remain future work.

## A commit is a snapshot

The following is the versioning target. The current service reads a bound workspace, supports private captures and checks inventory freshness. The explorer serves the active snapshot. A capture digest, source fingerprint and commit SHA identify different inputs. Use [history tools](source-history-plan.md) to inspect them separately.

1. Resolve the exact repository, worktree, product and revision. Read the manifest, source and records from that tree together. For a commit candidate use Git's index. Label working changes separately. Follow the selected branch on a switch. Keep open comparisons pinned.
2. Build forward and reverse references, search, scenario coverage and impact lists from those inputs. Cache by repository, tree, schema and compiler version. Validate before atomically swapping the active pointer. Keep the last good read available with a stale warning on failure. Pin a snapshot for a whole request or export.
3. Compare two trees by stable ID. Show feature wording, governing decisions, placements, callers and tests added, changed or removed. Show the author of the commit separately from the decision maker. File history is evidence to inspect. Source-only commits do not establish a decision. Untouched JSON carries forward without writing duplicate files.
4. For every code change the skill looks up affected records and unmapped callers, verifies behavior, updates evidence and reports missing coverage. Flag source drift even when rule text is unchanged. A configured pre-commit check and required CI comparison with the trusted target revision should catch omitted documentation, split commits and changes introduced by merging. Neither is automatically installed by the example.

## Business-rule confirmation

For the existing owner preflight, see [Studio](studio-delivery.md#author-and-recover-records). The following requirements also cover future multi-user approval and revocation.

Show one decision at a time. Compare approved and proposed wording, scope, reason, consequences, exceptions, reusable components and test gaps. Offer **Confirm this exact change**, **Request revisions** and **Reject**. Additions, removals, reassignment, changed applicability and divergence from the authoritative wording also need review. A request to fix a bug under an unchanged rule needs evidence of restored behavior.

Bind an authenticated human decision to the workspace, product, rule ID, base revision, current and proposed content hashes, affected scope and proposal version. The service checks authority, expiry, revocation and replay at apply time. Revalidate after merge or rebase. Editing any bound field cancels pending confirmation. Record the reviewer, decision, timestamp and receipt reference. An agent cannot approve its own draft. A JSON flag or a digest alone cannot establish who approved. Keep rule approval separate from approval to implement, merge, deploy or publish.

## Ownership and retention

- Anyone with repository read access can see the committed data and its history. Portal permissions cannot conceal tracked files. Commit only information suitable for every repository reader. Exclude credentials, customer values, private messages, raw code captures and sensitive logs. Browser projections are a separate allowlisted subset.
- Keep grants, identity bindings, private threads, background task attempts, provider receipts, pending reviews and operational audit in protected service storage outside the checkout. Separately, the Git tracing queue includes worker claims for source assessment. A tracing claim cannot grant service access. Use a single writer with durable, sequenced JSON events, atomic checkpoints and replay for the local service. Store secrets in the operating system or runner's secret store. Never resume or dispatch work merely by checking out a branch.
- Keep large evidence and exports in a restricted artifact store with digest, owner, retention and expiry. A missing artifact remains visibly unavailable. Search caches are disposable. Restore permissions from trusted service backups only. Customer publication has an independent reviewed projection and suppression controls.

## Atomic saves and backup

The [service](../src/json/store.rs) writes per-record JSON under an exclusive workspace lock. It checks content before replacement and records pending updates in a private recovery journal. Immutable captures live under the private state directory and are addressed by digest. A mismatch between the product index and assessed layer files blocks reads until the source assessment is complete. Inspect those files and repeat the assessment for the intended Git inputs.

1. For backup, stop the writer and preserve the product handbook, including reviewed but uncommitted edits, alongside the corresponding Git revision and private state directory. Protect credentials separately. Record the exact repository, worktree and product keys.
2. For a restore drill, preserve the current files first. Recover the matched pair in an isolated location with provider execution disabled. Verify ownership and workspace identity before starting the service. Never transfer private approvals to a different scope.
3. Allow a pending journal to recover on the next access. If files have changed independently, retain the journal and conflicting versions for reconciliation. Re-read the affected records, proposals, decisions, guide editions, work and runner evidence before resuming writes. Confirm that the restore itself queued no task.
4. Review the host diff separately. A portal save cannot stage or commit source. Use the [workbook reconciliation procedure](workbook-migration-plan.md#reconciliation-and-cutover) if the host is adopting data from a workbook.

## Recovery and tests

Exercise a fresh clone at two commits, one staged-only edit, an unrelated source change, a moved rule, conflicting branches, missing evidence and an invalid or replayed approval. Confirm no cross-product leakage, even for identical names. Interrupt a multi-file write, replay it twice, restore private records and rebuild one index. Test cancellation during a queued task and confirm that restoring a historic commit cannot run it again. See [verification](verification-plan.md).
