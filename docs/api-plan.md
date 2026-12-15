# HTTP API and shared resolver plan

The [management contract](owner-workflow.md#api-and-mcp-contract-to-build) and [Git snapshot contract](data-stores-plan.md) apply to every planned writer.

**Current interface.** Use the [implemented workspace routes](onboarding.md#http-entry-points) and [Rust router](../src/api.rs). The general endpoint table and versioned embed bridge below are design targets. The scoped Git routes and current incident transitions are available now. The [local inspector](host-embedding-plan.md) reads a host-owned map. A clipboard request is untrusted input for the plugin and never a bearer of write authority.

[Build roadmap](../initial-build-md.md) · Phase 1 · [Agent tools](agent-integration-plan.md)

## Incident transition requirements

The [current credential matrix](cases-delivery.md#access-and-setup) includes optional reader and reporter tokens restricted to `CONTEXTURE_CASE_SCOPE`. The workspace directory reports the authenticated role and visible products. The server enforces scope for direct links, history, search, Studio and cases. Only the original reporting account can verify a release. Neither scoped account can read private task output or submit proposals.

The [Git service router](../src/api/atlas.rs) adds [exploration](explorer-delivery.md), [typed authoring](studio-delivery.md), [case transitions and receipts](cases-delivery.md), [indexing](../contexture-developer-guide.md#indexing-and-external-evidence) and [private tasks](../contexture-developer-guide.md#run-an-agent-task) under the existing workspace path. Use the scoped routes in these links for current clients.

For [P07](../contexture_redesign.md#p07) through [P10](../contexture_redesign.md#p10), check the current case, selected placement and version before each mutation. Repeated reports can join a matching open case. A recurrence can start a linked successor after closure. Current commands cover report, hold, confirm intent, propose candidate, submit replay evidence, review, attach release evidence and verify or reopen. All require an authenticated actor and workspace, a case or deduplication key, expected version and request identity. Resolve authority at execution time. Re-read the case after a change to see its updated state, checks and evidence.

A replay belongs to one candidate digest and required suite. Rejection, expiry, conflict, failed checks and partial reconciliation must be recoverable states. Verify idempotent retries and denial of illegal transitions at the service even when the UI is bypassed. No such command is implied by an existing read tool.

## Contract

The remaining routes describe the intended API. Current clients use the authenticated scope prefix and methods in [onboarding](onboarding.md#http-entry-points). In particular, `POST /context/explore` reads current records and rejects unauthorized or unavailable links. `POST /context/studio` uses a separate owner confirmation. `/context/tasks` requires owner access. The current service has no general cross-product `all` selector.

Version engineering HTTP JSON under `/api/v1`, embed assets and bridge messages under `/embed/v1`, and customer delivery schemas independently. Maintain a checked OpenAPI spec and TS types. Validate DTOs and reject unknown fields for mutations. Use the same typed resolver for HTTP, server-side deep links, CLI and MCP.

Resolve `{repo, worktree?, product, ref?}` before querying. Product is an explicit product key or authorized engineering `all`. Worktree defaults only to an authorized configured alias. A pin uses a full SHA and committed mappings. Scope can narrow with app instance, placement, path, or scenario. Every result carries `snapshot_id`, repo/worktree alias where relevant, ref, dirty flag, index timestamp, effective product scope and data/provenance. Resolve screen/route using the product and app instance binding, clipping graph, fields and counts before returning. Reject conflicting scope values. Share stable deep links with UI and tools.

| Method and path (under `/api/v1` unless shown) | Request and result |
|---|---|
| `GET /health/live`, `GET /health/ready` at service root | Minimal status and readiness, with no registry or environment details. |
| `POST /auth/pairings`, `POST /auth/pairings/{id}/exchange`, `DELETE /auth/session` | Owner-approved, time-limited scoped pairing and one-time exchange for embed, extension or bridge, plus revocation. Portal session is established from a host CLI bootstrap or approved existing session. |
| `GET /repositories`, `GET /repositories/{repo}/worktrees`, `GET /products`, `GET /snapshots`, `GET /status` | Scoped registry, coverage, revision and freshness. No absolute mount paths. |
| `POST /attachments/plan`, `POST /attachments/apply` | Work from registered or host-CLI-approved worktree handles. Preview intended changes and preconditions, then apply that plan. Return registry IDs and initial job. |
| `POST /scans`, `GET /jobs/{id}`, `POST /jobs/{id}/cancel`, `POST /jobs/{id}/retry` | Idempotent queued scan or unified scoped progress/cancel/retry for scans, imports and exports. Return status, safe error reasons and counts. |
| `POST /imports`, `GET /imports/{id}/preview`, `POST /imports/{id}/apply` | Bounded upload or authorized import root handle, mapping dry run and reviewed promotion. Plans expire and include input digest. |
| `GET /candidates`, `PATCH /candidates/{id}` | Review accept/edit/merge/dismiss with version checks, provenance and validation. |
| `GET /search`, `GET /records`, `GET /records/{kind}/{key}`, `GET /resolve-reference` | Ranked scoped hits with reasons, typed catalog/record, alias/retirement resolution and optional field selection. |
| `GET /operations/{key}/context`, `GET /entry-paths/{key}`, `GET /relationships`, `GET /flows/{key}` | Outcome, ordered steps, branches, typed bounded edges, inbound/outbound links, scope and evidence. Optional bounded path-between query uses endpoints and the same filters. |
| `GET /screens/resolve`, `GET /source-context` | Resolve screen/action/placement by explicit ID or normalized route. Map path/symbol/IDs both ways. Include direct/inherited applicability, evidence and mapping gaps. |
| `GET /sources/{id}/excerpt`, `GET /sources/{id}/document`, `GET /history`, `POST /ide/open-intents` | Bounded content or isolated renderer, event history and an expiring, single-use, validated editor intent. |
| `GET /start-context`, `GET /agent-rules` | Versioned Start Here and rule summaries filtered by client, task and scope. |
| `POST /edits/previews`, `POST /edits/{id}/apply`, `GET /work-items`, `GET /work-items/{id}`, `POST /work-items`, `PATCH /work-items/{id}`, `GET /metadata-fields` | Preview/create/edit/retire reviewed repo-owned records and relationships. Local items use revision checks. Apply reviewed custom definitions through the same edit flow. |
| `GET /test-inventory`, `GET /test-obligations`, `GET /test-metrics`, `GET /test-gaps`, `POST /test-imports`, `POST /test-gaps/{id}/work-items` | Proof by product, revision and scope. Import inventory, runs and artifacts. Draft a local work item with backlink. |
| `POST /inspection-sessions`, `DELETE /inspection-sessions/{id}`, `POST /inspection-sessions/{id}/events`, `POST /inspection-sessions/{id}/clear`, `GET /diagnostics` | Named local target controls, redacted typed event ingest, aggregate and visit detail with explicit source status. |
| `GET /availability`, `POST /publication/preview`, `POST /publications`, `GET /publications/{id}`, `PUT /publication/controls/{scope}` | Evidence-backed availability, safe preview, publication job and independent hide/pause with effective service receipt. Availability edits use the edit flow. |
| `POST /exports/preview`, `POST /exports`, `GET /exports/{id}`, `GET /exports/{id}/download` | Authorized projection, selection counts and redactions, job, status and audited expiring download. |

## Example resolver exchange

```http
GET /api/v1/search?repo=helloworld&worktree=pilot&product=fd-maintain&q=create%20visit&limit=8
```

```json
{
  "scope": {
    "repo": "helloworld",
    "worktree": "pilot",
    "product": "fd-maintain",
    "snapshot_id": "fixture-snapshot-1",
    "ref": "0123456789abcdef0123456789abcdef01234567",
    "dirty": false,
    "indexed_at": "2026-12-08T12:00:00Z"
  },
  "data": [
    {
      "kind": "business-operation",
      "key": "create-service-visit",
      "title": "Create Service Visit",
      "match_reason": "title_terms",
      "review_state": "verified",
      "href": "/r/helloworld/business-operation/create-service-visit?product=fd-maintain&worktree=pilot"
    }
  ],
  "next_cursor": null
}
```

This is fixture data. Record endpoints can include source and applicability evidence. Keep search compact and use the reference or ID to request it.

## Workbook and catalog API extensions

Give imports separate registration, structural preview, field mapping, issue, reconciliation and activate operations. Job definitions, provider bindings and run observations use separate ownership and review contracts. Catalog publication validates one active inventory, typed graph and evidence against an owner-reviewed manifest. Private catalogs require engineering access. An explicitly configured public demo preview contains only pinned values from its published sample graph. Other accepted records remain outside its payload. [Workbook migration](workbook-migration-plan.md#4-application-and-api-delivery)

## Limits, errors and security

- Default search returns eight hits, and traversal returns up to 20 edges. Cap traversal at three hops, 100 nodes and 100 edges per call in the pilot. Use deterministic ordered cursors tied to authorization scope, snapshot and filters; invalid or mismatched cursors require a new read. Bound excerpts initially to 120 lines or 16 KiB and provide continuation. UI suggestion limit is five.
- Return structured `{code, message, request_id, details?}`. Distinguish unresolved, stale, ambiguous, retired, unavailable revision and authorization failure. Use 202 and job location for async writes, 400/422 for invalid input, 401/403 for authentication/role, a scoped 404 for invisible/missing records, 409 or 412 for conflicts, 410 for expired cursors/artifacts, 429 for a bound and 503 for dependency failure. Never substitute HEAD for a missing pin. Preserve details only within authorized scope.
- Principal classes are reader, editor, owner and scoped machine/installation identities. Engineering MCP is read only. Pair per app instance and bind embed credentials to contextual reads and opted-in diagnostics. Require explicit owner privilege for origin approval, repo mount registration, and publication. Updates carry `If-Match` or plan revision/digest plus idempotency key where applicable. Use parameterized SQL, CSRF protection on cookie writes, exact origin rules and a targeted CSP. Customer credentials and engineering credentials are audience-separated.

## Contract checks

Validate payloads and TS generation in CI. Exercise product/qualifier pruning before traversal and counts, stable pagination, a pinned full SHA, no leakage through errors, role/credential/origin denials, cancellation, stale writes and exact ID priority. Use the same fixture for HTTP, MCP and React blade parity. [Shared contracts](../contexture_redesign.md#contracts-shared-by-the-phases)
