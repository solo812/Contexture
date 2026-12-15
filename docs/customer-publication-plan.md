# Production availability and customer publication plan

**Audience boundary.** The [local inspector example](host-embedding-plan.md) is a developer integration. Do not serve its engineering map as customer help. Resolve the released product and audience on the service before sending any explanation or count. A role or URL supplied in HTML cannot authorize private context.

[Build roadmap](../initial-build-md.md) · Phase 5 · [Data stores](data-stores-plan.md)

## Available locally

[Studio guide publication](studio-delivery.md#review-audience-specific-guides) can supply an approved local customer projection through the existing customer API and MCP. Internal case receipts, agent drafts and authored blocks stay private. An owner confirms separate plain customer wording and a production evidence reference. [Guide eligibility](../src/studio/guide.rs) checks linked dependencies and available outcomes. A newly failing or changed linked test can suspend the projection. Deleting the failing test cannot silently restore the edition. Verify a corrected edition before publishing again. Hosted distribution and independent publication verification remain open.

## Eligibility and safe record model

- Track release availability per product, environment and operation, feature, rule, function or path using release/deploy/flag evidence, conditions and verified time. Support production, production with conditions, staging, local-only, unknown and retired. Roll up partial releases when child paths differ. Workbook status and local branches remain engineering context.
- Enable the service capability by default for production-confirmed records with approved customer wording, valid product scope and supported kind. Exclude drafts, unknown/local-only behavior, explicit hides and pauses. Evaluate entitlement from trusted tenant, module, role or feature context where known. Report uncertain account eligibility accurately.
- Generate a strict allowlist projection with public key, approved title, explanation, customer-facing conditions and outcomes, product, availability and approved related links. Engineering IDs, filenames, source graph, endpoints, commits, tests, logs, instruction content and diagnostic payloads stay outside the customer envelope. Recompute visible links, counts, aliases, search text and snippets after scope and suppression.
- Authorized per-item cross-product exceptions record destination, safe wording, rationale, approver, time and audit trail. Evaluate independently for the destination with its eligibility constraints. Prefer reviewed shared applicability for actually shared behavior.

## Control flow and service integration

1. In Contexture, preview the exact scoped customer payload with inclusion/withheld reason. Record actor, reason, projection schema, source snapshot, digest and effective audience. Run field validation, exclusion and isolation checks before creating an immutable projection job.
2. Discover the existing FD Maintain customer MCP auth and integration conventions. Transfer only a versioned safe artifact via authenticated push or controlled deployment. Apply revisions with idempotent digest and monotonic generation. The customer service validates schema, target product and digest, then activates atomically and returns a scope/version receipt. Failed publication leaves the last safe revision available and visible as such to the owner.
3. Implement independent controls for per-record/product hide, product pause and global kill. Send versioned suppression updates through an authenticated control channel independent of the catalog worker. Apply them at the customer service before acknowledging success, and check active controls before any lookup, relationship expansion, counts or cache reply. Prevent restores from undoing suppression, invalidate scoped caches and show pending status until effective. Re-enable only within approved visibility, a reviewed action and current entitlement.
4. Expose `search_product_knowledge` and `get_product_knowledge` with safe customer keys. Bind scope to the service's authenticated caller/config, bound results, and clip scope before retrieving/expanding. The service answers independently of Contexture, engineering MCP, local mounts and trace sources.

## Completion checks

Demo one production-confirmed eligible record and an allowed customer-style query. Test local-only records, hidden output via search/direct/alias/relationships/snippets/counts, scope and entitlement variation, one approved cross-product exception, restart and replay, publication failure, and suppression racing a pending catalog update. Test engineering-field leakage with schema and response assertions. Gate the real handoff on service-side evidence, credentials, owner authorization and a receipt. [Customer access requirements, CTX-066–070, 088, 091–098 and 130](acceptance-catalog.md)

## Local verification

For ordinary handbook records, the Customer publication action lets the local owner approve separate wording against its current version and enter production evidence. The decision history is append-only. Editing that source version or excluding the record removes it from the active projection. Studio guides use separately approved editions, so an unfinished author edit can coexist with the prior approved edition. The customer interface returns only approved keys, titles, summaries, product and visible related keys.

Set `CONTEXTURE_CUSTOMER_SCOPE` to an exact repo/worktree/product and supply a distinct `CONTEXTURE_CUSTOMER_TOKEN` to enable the local customer endpoint. For the customer stdio client run `contexture customer-mcp` with that credential in `CONTEXTURE_TOKEN` and the local service origin in `CONTEXTURE_URL`. It exposes search_product_knowledge and get_product_knowledge. An approval applies to the selected destination workspace. Cross-product publication requires a separate destination decision and production evidence. An external FD service needs its own integration and product-specific approvals.
