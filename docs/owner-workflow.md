# Manage a product from Contexture

[Product vision](product-vision.md) · [Portal](knowledge-portal-plan.md) · [API](api-plan.md) · [Agent integration](agent-integration-plan.md)

## Incident review and delivery

The [local incident workflow](cases-delivery.md) handles report through rollback. [Agent tasks](../contexture-developer-guide.md#run-an-agent-task) can prepare a proposal. The current service accepts external receipts for review, testing and release. It cannot perform those external actions.

Apply [P07–P10](../contexture_redesign.md#p07) to the board below. A report can corroborate existing work. Hold pauses dependent actions. Confirmation of unchanged intent must identify the allowed scope. A wording change needs its own exact decision. Entering Review requires the current candidate's required evidence. A new base, changed scope, patch or suite withdraws affected approvals and preserves the earlier attempt.

Keep owner acceptance of work, engineering review, QA evidence, merge, deployment, projection refresh and reporter verification as separate facts. Apply the board's Done rule independently. A failed verification reopens the appropriate item. The [simulated case](../design/atlas/snapshot/FD-218.json) compresses these events for illustration.

## Product contract

The owner can go from a question about one button to a verified change without rebuilding the story from a chat transcript. Contexture is the shared workspace for the owner, developer and agent. The portal, inspector, Claude Code and Codex all refer to the same request, evidence and decision history. The consuming application owns its code and release process.

A plugin result should include **Open the full portal** and, when applicable, **Open this record** or **Follow this request**. Resolve the configured service origin and exact repository, worktree and product. A link provides navigation only. Never include credentials, a local filesystem path, user-entered field values or a customer identifier. If the service is stopped, label the link offline and keep the unsaved work visible. Never substitute a different workspace after a move.

### Current baseline

The authenticated [product explorer](explorer-delivery.md) links records, criteria and cases. [Studio](studio-delivery.md) handles authored changes, owner decisions, restore and guide publication. An operator can configure Claude or Codex for advisory background work. The local service can store a proposal and verify the sequence of authenticated receipts. It cannot identify individuals sharing a token, apply a proposal to source, run CI or deliver a release. The board, named membership and cross-system assignment model below remain targets.

## Local example

Use the [Fieldwork monorepo](../examples/monorepo/README.md) to try the portal with two isolated products, shared implementation and synthetic contacts. From the software checkout with Docker Compose available, start the [sample project](../examples/monorepo/compose.yaml).

```sh
docker compose -f examples/monorepo/compose.yaml up --build --wait
docker compose -f examples/monorepo/compose.yaml exec -T contexture node /verify.mjs
```

1. Verification reads both products, three paths per operation, current source, one traced backend item each and the distinct recipients in the scoped briefs. If a service is still starting, check `docker compose -f examples/monorepo/compose.yaml ps` before retrying.
2. In [Dispatch](http://127.0.0.1:24880/dispatch), leave the site contact unavailable and the verified billing contact available. **Save visit** should show a warning and skip the confirmation. In [Billing](http://127.0.0.1:24880/billing), **Record payment** queues a simulated receipt for the verified billing contact. No message leaves the example.
3. Follow **Inspect Dispatch in Contexture** or **Inspect Billing in Contexture** to the [sample portal](http://127.0.0.1:24881/). In a private terminal, obtain the sample reader credential with `docker compose -f examples/monorepo/compose.yaml exec -T contexture cat /keys/agent`. Use `/keys/owner` only to rehearse owner controls. Keep both out of source, URLs and transcripts.
4. Compare `business-rule:contact` under `fieldwork/example/dispatch` and `fieldwork/example/billing`. Inspect the recorded test mappings, open **Report discrepancy** and check what the form will attach. Submitting creates a private sample case. For an isolated board transition test see the [owner model fixture](../tests/fixtures/owner-model.mjs).

Stop with `docker compose -f examples/monorepo/compose.yaml down`. This preserves the sample handbook, private state and credentials in dedicated volumes. The example uses local records and synthetic evidence. It supplies no provider or release credentials.

## Owner journey

The following target scenario uses a profile sign-in example from the [inspector fixture](../tests/fixtures/inspector/index.html). The sample above exercises the available product controls.

1. In the app, inspect **My Profile**. The sign-in rule says the requested address is preserved. The three unit tests only establish whether the profile or login page opens. Select **Request a change** and ask for a test of the complete return journey.
2. Contexture records the request with the selected placement, rule, current version, affected operation, source revision and missing assertion. Return a receipt and durable portal link. A repeat submission with the same idempotency key returns the same request.
3. In the request thread the owner and developer or agent agree on allowed return destinations, failure cases and acceptance checks. Keep questions, decisions, proposed edits and attached proof separate. Approval pins the exact scope. Editing it invalidates that approval.
4. Choose a developer or an eligible Claude or Codex connection. Moving an approved card to **Ready** queues one task. The human receives a claimable assignment. The agent gets the approved scope, repository binding and permission limits. The owner can follow progress and reply in the same thread.
5. Review changed callers and tests against the approved checks. Request revisions, accept the evidence or reopen the work. Show the resulting source revision and refreshed handbook side by side. Keep shipped status unknown until a separate release receipt exists.

## Board and task lifecycle

| Column | What can move the card here | Required behavior |
|---|---|---|
| Requested | Owner, authorized member or plugin creates a request | Capture source, affected records, outcome and requester. Keep untriaged items visible. |
| Scoping | Owner or assignee starts discussion | Record open questions, alternatives, risk, acceptance checks and dependencies. A scoped analysis task may read approved evidence only. |
| Ready | Authorized owner approves a scope version and selects a worker | Validate destination, access, provider availability and budget. Save transition, audit event and one queued assignment atomically. |
| In progress | Human claims the work or an agent run acknowledges it | Record worker, attempt, isolated checkout, start time and heartbeat. A drag alone cannot prove execution. |
| Needs input | Worker asks a question, permission changes, or a run fails | Pause dependent work. Preserve the question and last safe checkpoint. A reply resumes only the approved scope. |
| Review | Worker attaches proposed change and evidence | Show diff, affected consumers, tests, failures, gaps and draft handbook updates. Require independent acceptance. |
| Done | Owner accepts evidence for the approved revision | Preserve review history. Track merge, release and publication independently. A new material change reopens review. |

Drag and drop, keyboard **Move to**, API calls and MCP tools share transition rules. Show a reason when a move is refused. Cancel and retry are explicit actions. A failed or expired attempt remains visible. Reassignment revokes the previous claim before another worker can write. A stale page reloads the current card and offers a fresh comparison.

### Thread and scope

Each request has an ordered conversation with attributed messages, timestamps, replies, attachments, visibility and links to evidence. Persist structured questions and their answers, proposed scope versions and decisions separately from prose. A comment can suggest work. Only an authorized transition can approve it. Agents see the approved brief, applicable rules, unresolved questions and safe excerpts. They can request more evidence by ID. Exclude private reasoning, credentials, unrelated conversations and raw terminal logs.

## Access and accountability

Use named principals and grants scoped to organization, workspace, product and environment. Start with roles below and allow narrower capabilities. Deny access by default. Intersect role, resource classification and requested action on every server read and mutation, including counts, search, generated files, previews and MCP responses.

| Principal | Typical capability | Boundary |
|---|---|---|
| Product owner | Manage members, approve scope, assign work, inspect changes and accept results | Disposal of evidence, deployment and customer publication require explicit grants. |
| Analyst or reviewer | Read permitted rules, comment, propose wording, review assigned evidence | Source, exports and agent execution are independent grants. |
| Developer | Claim assigned work, inspect permitted source and attach changes or tests | Cannot grant access or approve their own implementation. |
| Automation identity | Read assigned context, ask questions and submit evidence during its lease | Restricted to one run, approved roots and tools. Cannot change policy or broaden the assignment. |
| Customer reader | See approved released explanations for the entitled product | No internal IDs, work items, prompts, tests, implementation or engineering reports. |

The access screen should show **who can see this**, effective permissions, the source of each grant and a preview as the intended audience. Recheck access before issuing an artifact, following a link or resuming a task. Revocation blocks new reads and cancels outstanding write authority. Record actor, action, version, timestamp and outcome. Previously downloaded files cannot be recalled.

## Execution adapters

For available one-time and event-driven requests, use the [agent task instructions](../contexture-developer-guide.md#run-an-agent-task). The following assignment and outbox requirements extend that queue.

Support a human queue, a provider API connection and a locally authenticated CLI runner. Verify each provider's supported unattended execution and authentication modes before enabling it. A paid subscription alone does not establish API access. The owner selects a connection, permitted repositories, read/write scope, provider, model, cost and time limits, concurrency and permitted tools. Keep credentials in the runner's secret store. Expose only connection identity and health to the board. Never silently switch providers, accounts or billing modes.

A worker claims a leased job from a transactional outbox. Deduplicate by workspace, request, approved version and attempt. If a provider accepted work but acknowledgment was lost, reconcile its external reference before retry. Reject late writes from an expired lease. Cancel at the provider when possible and report whether cancellation was confirmed. A document, comment or model response cannot supply an executable shell command. Reviewable code changes run in the authorized host checkout under its instructions. Merge, deployment, billing changes and customer publication are independent operations.

## API and MCP contract to build

The [JSON storage contract](data-stores-plan.md) governs version selection and human confirmation. Add scoped history, compare, proposal and review resources for every editable record. MCP may request review and read the outcome. Route an approver to a dedicated authenticated human interaction for each decision. Never expose blanket confirmation through an agent credential.

All routes below extend the registered workspace prefix in [onboarding](onboarding.md#http-entry-points). Keep one service implementation for portal, plugin and MCP. Separate read capabilities from opt-in management tools. An agent's access cannot exceed the calling principal or active assignment.

| HTTP resource or action | MCP equivalent | Contract |
|---|---|---|
| `GET /portal` | `get_portal_links` | Authorized workspace URL and optional record or request URL. |
| `GET /members`, `POST /grants` | `list_access`, `update_access` | Effective access and reviewed grant changes, including last-owner protection. |
| `GET /reports/coverage`, `GET /reports/reuse` | `get_coverage_report`, `get_code_usage` | Scoped, paged evidence at a pinned revision. |
| `POST /exports`, `GET /exports/{id}` | `prepare_export`, `get_export_status` | Policy-filtered manifest, state, expiry and authorized download. |
| `GET /changes`, `POST /changes`, `GET /changes/{id}` | `list_changes`, `create_change`, `get_change` | Stable identity, subject, scope, version, priority, assignee and linked context. |
| `GET/POST /changes/{id}/messages` | `read_thread`, `reply_to_change` | Cursor-based discussion with audience checks and attributed messages. |
| `POST /changes/{id}/scope`, `POST /changes/{id}/transition` | `propose_scope`, `transition_change` | Expected version, decision, reason and idempotency key. The service checks approval before queueing. |
| `GET /runs/{id}`, `POST /runs/{id}/cancel`, `POST /runs/{id}/evidence` | `get_run`, `cancel_run`, `submit_evidence` | Run status, limits, leased writes, artifacts and cancellation receipts. |

## Engineering evidence and downloads

- **Code viewer.** From a rule, open the exact branch with syntax highlighting, line numbers, source revision, surrounding context and applicable operation. Move between UI handler, endpoint, domain decision, storage and background worker. Show missing source explicitly.
- **Where used.** For frontend components, partials and JavaScript handlers, list each verified layout, route, placement and caller. For backend methods, list endpoints, services, events, workers and scheduled jobs. Distinguish references, verified call sites and observed execution. A repeated file citation alone proves only shared evidence. Show impacted tests and consumers before approving scope.
- **Coverage.** Drill down from operation to feature, decision, UI state and test level. Report the known denominator, assertion-backed cases, missing scenarios, skipped tests, stale runs and exact run revision. Label an unassessed level unknown. An owner can create a linked request from a gap. No global pass threshold is assumed.
- **Artifacts.** Offer separate feature, business-rule, agent-rule and architecture-rule indexes, architecture and sequence diagrams, coverage gaps, reuse reports and request history. Provide readable Markdown, CSV for tables, editable Mermaid where available, JSON for automation and offline HTML for browsing. Include generation time, product, source revision, scope and omitted evidence. See [export policy](exports-plan.md).

## Acceptance checks

1. Opening a plugin link for a moved checkout resolves the registered workspace or reports the mismatch. Unauthorized members cannot infer private records from titles, counts or downloads.
2. A request from a control and a request created in the portal use the same queue. A reader can follow the rule, covered behavior and missing assertion back to the original control.
3. An owner approves one scope. Two concurrent moves produce one assignment. A scope change invalidates the previous approval. A stale worker cannot publish results.
4. Test Claude, Codex and human handoffs independently with a controlled adapter. Cover offline credentials, budget exhaustion, questions, cancellation, lost acknowledgment and retry. Record live-provider tests separately.
5. Download each permitted artifact and verify revision, audience and counts. Narrow a user's permissions and retry the same download. Confirm a blocked response.
6. A reviewer can follow a reused UI component and backend method through their callers, inspect tests, accept or return the change, and verify the handbook against the resulting revision. Acceptance alone cannot mark it deployed.
