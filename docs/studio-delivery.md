# Record studio, test evidence and guides

These features use the Git-backed service and its authenticated portal. Choose **Product explorer** or use a scoped link such as `#atlas?repo=sample&worktree=local&product=commerce&section=studio`. Use the actual repo, worktree and product returned by `GET /api/v1/workspaces`. Use `section=coverage` for Test cases and `section=guides` for Documents. An optional `id` selects the native record, for example `id=test%3Aboundary`. In Test cases a feature or rule ID filters results instead. A URL supplies no authority.

## Author and recover records

Open the local workspace. In **Record studio**, select **New record**, choose the type and enter an unused stable key. Choose the entire product, an existing area, a single feature or direct links. Add links to existing records by title or ID. Use the archive to inspect retired or deleted records separately from active choices. Only edit records managed here. Source-owned fields remain read-only. A skill record describes a repository-relative source, trigger, revision and provider. Saving it neither writes a SKILL.md nor installs a plugin.

1. Enter the proposed change and reason. Choose **Review change** to see the before and after values, dependencies and mapped test evidence. The preview expires in 15 minutes. It grants no code, release or publication rights.
2. Confirm the exact change, revise it, reject it or defer it with a reason. A rejection or deferral leaves authored data unchanged and stores the review in private state. The rejection or deferral of a new unsaved record has no active record page. Cancel clears unsaved input. On a concurrent edit, compare original, current and draft values. Resolve the fields and rebase, then review again.
3. **Promote to to-do** on an enhancement creates one linked to-do with the same key in a single write. Closing a question requires an answer, verification and a completion reason. Active notes have a per-scope limit of seven. Existing overflow remains visible for consolidation. Notes referencing a superseded revision or uncertain freshness require review.
4. Retire an active record or delete a draft. Both retain its identity and links. Select **Archived**, open the record and expand **Change history** to restore an earlier saved version. Restore writes a successor. A restored decision, document or test retains the reviewed dependency versions from its saved snapshot. Check stale references and prior failures before saving a revised version.

**Recurring job** records desired schedule and time zone as text with a Yes or No preference. Provider and external ID must be supplied together or both omitted. Saving a definition starts no job. Use [Indexing](../contexture-developer-guide.md#indexing-and-external-evidence) to compare the most recent sync with individual run receipts. To request advisory work for a record, see [Agent tasks](../contexture-developer-guide.md#run-an-agent-task).

### Stored data and recovery

The record envelope uses `contexture/1`. Typed data is stored in string fields, including `Studio schema` = `1`, `Scope`, `Lifecycle`, `Criteria` and `Blocks`. Scope accepts an empty string for direct links, `@product`, `@area:Service` or a feature ID. Criteria and blocks are JSON arrays encoded as strings. Review and confirm Studio changes with the scoped owner credential. A source-owned field must be updated through its declared source.

Tracked version history stays alongside the record. Restore points reference pre-change snapshots in the workspace's private captures directory. Review events, preview digests, idempotency receipts, run reports and approved guide editions use the product's private state outside the checkout. Keep that state and the Git-backed handbook in a coordinated backup. The workspace write lock and pending journal cover changes to both. If recovery reports a conflict, preserve the journal and reconcile the files before retrying. Never copy a private approval to another scope. No automatic retention sweep removes run evidence. The local store has a 64 MiB per-file limit. Keep raw logs elsewhere and send only bounded observations and artifact references.

### Scoped API

Append the following paths to `/api/v1/workspaces/{repo}/{worktree}/{product}`.

- `GET /context/studio?kind=test&level=Integration&status=failed` returns up to 40 rows, outcome counts, applicable rule counts, revision and source fingerprint. Use `offset` for the next page, `target` for an applicable feature or rule, `q` for title or ID, and `archive=true` to browse retired and deleted records. `GET /context/studio?id=test%3Aboundary` resolves the record, linked evidence, mappings, observations and previous revisions. An agent token grants a read projection. Owner-only records, owner-only source and private review history are unavailable through the restricted Studio projection.
- `POST /context/studio` requires owner access. Send `id`, expected `version` (zero for creation), current owner `base`, a fresh `request_id`, `action`, `reason` and a map of string `fields` for `save`. Other actions are `retire`, `delete`, `restore` (with the earlier numeric `restore` version), `promote`, `publish` and `withdraw`. Inspect the returned changes and affected records. For an authorized human decision, repeat the same payload with `confirm` equal to the preview digest and `decision` equal to `accept`, `defer` or `reject`. Supply `review_reason` for a deferral or rejection. A repeated identical decision returns the original response. A changed or stale request returns a conflict. Re-read and use a fresh request ID.
- The owner and agent routes retain their separate credentials. Prevent unattended clients from reading owner or runner tokens. New tasks, application changes and real-world approvals require their own authority.

## Record assertion evidence

Create a test with Given, When and one criterion for each independently observable Then. Assign a distinct key and Unit, Integration or Browser level. For each mapped assertion include setup, assertion text, indexed relative path and line range. Use the criterion’s `rule` field to select a linked active rule. On tests with multiple linked rules, bind each criterion explicitly. An unmapped criterion cannot establish proof for every rule. An owner-entered excerpt is a mapping. A file path alone cannot contribute proof. The service checks inventory membership and the supplied span shape. It does not independently parse the assertion or execute it.

A runner can post `/context/studio/runs` only with a distinct `CONTEXTURE_RUNNER_TOKEN` and matching `CONTEXTURE_CASE_SCOPE=repo/worktree/product` configured on the service. Leave the token unset to disable ingestion. Authoring and prior observations stay available. The following synthetic example requires the exact test version and source values from the selected workspace. Pass the runner credential as a Bearer token, outside the report.

```json
{
  "id":"build-8241", "test":"test:boundary", "version":1,
  "revision":"REPLACE_WITH_REVISION", "fingerprint":"REPLACE_WITH_FINGERPRINT",
  "suite":"Refund tests", "input":"fixture-a", "environment":"isolated",
  "observed_at":"2026-12-13T12:34:00Z", "evidence":"report-8241",
  "results":[{"criterion":"settled", "status":"failed", "actual":"Held for review"}]
}
```

Use a non-future `observed_at` value. An observation timestamp later than its receipt cannot establish proof. A draft, archived test or inactive dependency cannot receive a fresh run. Each result needs an actual observation. Supported report statuses are `passed`, `failed`, `skipped` and `inconclusive`. Duplicates are idempotent. A reused run ID with a changed payload, a wrong scope or incompatible revision cannot replace an existing result. Contradictory reports at the same version stay visible as conflicting runs. Changing the test, its referenced records or the source inventory invalidates prior proof. The current reader distinguishes missing assertions and written but unrun criteria. Open a result to inspect the mapping and immutable run history. Coverage excludes drafts and archived cases. Its ratio counts distinct applicable rules with current mapped assertions separately from passed criteria. A stale mapping cannot contribute to the numerator. Select a rule or feature to inspect just the relevant outcomes. A zero denominator remains unknown. The [case replay](cases-delivery.md) is a separate form of evidence and does not populate these runs.

## Review audience-specific guides

Use **Documents** to add ordered headings, text, checklists, live rules, tests, code for QA or developer readers, and restricted Mermaid flowcharts or sequences. Select **Preview** before saving. Reorder or remove a section with its buttons. A stale reference or failed linked check requires review. A published edition preserves a copy of its linked content so it can be compared with the working draft. An invalid diagram keeps its source or a readable explanation available. Saving an edit leaves the prior approved edition available. Publish a saved edition separately with a reason. Withdraw it to remove the active edition.

Select a specific feature to bind the guide to it and its applicable test evidence. A live rule or test also adds a related record. Removing a section leaves the related record attached until you explicitly remove that link. The **Stakeholders** and **Support** guide bodies show expected outcomes and results without the linked test’s assertion text, test IDs or runner IDs. **Developers** and **QA** can include code sections and inspect assertion details. These are internal presentation choices. They do not change who can open the underlying engineering records.

Start a diagram with `flowchart TD` or `sequenceDiagram` on its own line. Use ordinary nodes and edges or messages. Leave out actions, links, styles, HTML and configuration. Preview the diagram and correct any rendering error in **Edit sections**. If validation fails when you choose **Review change**, the editor keeps your unsaved text available for correction.

**Download guide** saves the displayed internal working copy or published edition as a plain text file. It includes the audience, version, review warning when applicable, ordered sections, allowed diagram source and linked results. Keep it within the internal audience. The whole-handbook downloads also contain engineering context.

Customer wording uses a separate public key, title, explanation and private production evidence. A local owner must explicitly review these fields during publication. An internal-only publication withdraws previous customer wording. Use plain wording without markup, file paths, internal identifiers or links. The validator rejects recognizable internal references. Human review still has to check the meaning. Customer publication requires current linked records and passing available criteria. Where no criteria exist, the owner must still supply production evidence. The approved edition binds the inventory and dependency set, including linked tests. An inventory change, changed dependency, failing evidence, retirement or withdrawal can withhold earlier wording. Removing a failing test does not silently reinstate a suspended edition. Resolve the issue and review a fresh publication. The configured customer endpoint and customer MCP expose only the approved fields under their configured scope. They receive no authored blocks, code, diagrams, work IDs, review history or diagnostics. This local projection does not transfer data to a hosted service. Audience selection in the internal editor changes presentation only.

### Customer lookup and download

Configure `CONTEXTURE_CUSTOMER_SCOPE=repo/worktree/product` and a distinct `CONTEXTURE_CUSTOMER_TOKEN`. Use the customer credential as a Bearer token in the Authorization header. Keep it out of URLs. The server chooses the product from the configured scope.

| Request | Successful response |
|---|---|
| `POST /api/v1/customer/knowledge` with `{"query":"visit"}` or `{"key":"visits"}` | Up to 30 approved matches in `records` |
| `GET /api/v1/customer/knowledge/visits` | The approved record with only `key`, `title`, `summary`, `product` and `related` |
| `GET /api/v1/customer/knowledge/visits/export` | The same record as a `customer-knowledge.json` attachment |

Replace `visits` with the approved public key. Each request reevaluates visibility and uses `Cache-Control: no-store`. The service returns HTTP 401 with the wrong credential. An unavailable or withdrawn record yields no search match and HTTP 404 on its direct URL and download URL. Previously downloaded files remain with the recipient. The served projection needs no additional artifact store.

## Verification and open gates

After the portal and service builds, run `node --test tests/studio.test.mjs`. For a release build, set `CONTEXTURE_TEST_BIN=target/release/contexture`. With the same browser and module setup used for the Atlas smoke tests, run `node tests/studio_smoke.mjs`. This checks mobile guide search, including whether typing can continue as matches refresh. Both checks use disposable workspaces and synthetic credentials.

The [Fieldwork guide pilot](../examples/monorepo/scripts/pilot-guides.mjs) runs as part of the [isolated Fieldwork Compose pilot](../examples/monorepo/scripts/pilot.mjs). After loading current passing dispatch runner results, the harness calls `pilotGuides({ origin, owner, agent, customer, browser })` with the Contexture loopback origin, three distinct ephemeral tokens and an open Playwright browser. It creates three uniquely named dispatch guides, reviews customer wording and withdraws that sample publication. The guides and review receipts remain in the isolated volume until teardown. The pilot verifies the original feature, rule and test are unchanged. Each role uses a separate browser context. The returned measurements include the section counts, download sizes, denied requests, rejected unsafe inputs and hidden search probes. Credentials, draft text and artifact bodies stay out of the report.

| Acceptance | Repeatable evidence | Additional verification |
|---|---|---|
| P03.1–P03.4 | Owner preflight, denied write, conflicting saves, retirement, restoring saved rules, promotion, note cap, skill tombstones and a concurrent browser edit | The fixture exercises interrupted writes and note overflow. Review local retention and deferred-review discovery with an operator. |
| P04.1–P04.4 | Separate effects and per-rule mappings, draft exclusion, partial observations, future times, duplication, wrong revisions, contradictions and restored dependencies | Independently validate mappings against a real authorized runner, including source contents and artifact provenance. |
| P05.1–P05.4 | Fieldwork checks three guide audiences, editing, ordering, cancellation, diagram recovery, internal downloads, customer search, URLs, JSON downloads, rejected hostile input and withdrawal. Service tests cover stale references and failed evidence. | The isolated service exercises the hosted routes. Independent review of actual customer wording and delivery to a separate production service require the appropriate owners. |

These checks use fixture data. They do not establish a production release, grant access to customer systems or replace the owner pilot.
