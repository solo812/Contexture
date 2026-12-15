# Recurring agent jobs plan

For owner-initiated changes use the [board and task lifecycle](owner-workflow.md#board-and-task-lifecycle). Restoring a Git snapshot must never start a task.

**Scheduling boundary.** [Assessment](../plugins/contexture/skills/contexture/references/assessment.md) inventories declared schedules. It cannot establish that a job ran. A user request or a hook can trigger review without granting permission to change the scheduler, rerun a worker or approve its own findings.

[Workbook replacement specification](workbook-replacement-spec.md) · [Workbook parity](workbook-parity-matrix.md) · [Agent integration](agent-integration-plan.md)

## Current local behavior

[Record studio](studio-delivery.md) saves a desired job definition. [Indexing](../contexture-developer-guide.md#indexing-and-external-evidence) accepts scoped provider observations and tracks earlier versions separately. [Agent tasks](../contexture-developer-guide.md#run-an-agent-task) support one-time work and opt-in record events. The provider scheduler, remote polling and schedule-apply routes below remain planned.

A Studio job version and its provider/external ID pair identify the observations. The runner posts an occurrence, past timestamp, evidence key and either a sync status or a run result. **Indexing** shows up to 50 definitions and 12 recent runs per definition. An identical retry is idempotent. A changed binding or stale version requires review.

The [background queue](../contexture-developer-guide.md#run-an-agent-task) serves advisory tasks. Select Claude or Codex and an operator-configured CLI or API profile, model and effort. One opted-in change subscription per workspace can react to additions, edits and deletions of features, decisions, agent skills, agent rules, architecture rules and business rules. Changing the tracked handbook directly, importing, restoring or indexing does not fire these subscriptions. A recurring job definition cannot turn on an agent task subscription.

## Ownership and record design

Move the three source job definitions into a product-scoped administrative registry. Separate desired values from provider-observed values. Retain original job ID, authorized provider and external task ID as distinct keys. Version title, objective, description, reviewed instructions, schedule/time zone, model preference, reasoning level and desired enabled state. Store historical author and source cell. Keep provider binding and credentials separate. Store credentials through the approved local connector or secret store.

Store observed sync status, provider version and timestamp, runtime occurrence ID, result, duration, safe result summary, link to the run and time of the observation. Keep an append-only execution history and show the latest observed result. Imported timestamps, previously observed status and new observation times remain distinguishable. Preserve unsupported providers, models and modes as review findings.

## Flow and endpoints

1. **Import preview.** Convert known human intervals into a schedule kind and time zone. Retain the original label and note schedule variants. Import as metadata with safe preview. Use `America/Chicago` wherever the owner confirms a workbook schedule was intended in Central Time. Keep inactive until a binding or explicit new scheduling action is approved.
2. **Reconcile.** A provider adapter reads known schedules using least privilege. Compare exact provider/task ID, desired/effective state and prompt/schedule revision. A mismatch, unknown identity or unsupported option becomes an actionable finding. The workbook's two-hour scheduling expectation becomes a measured synchronization target once the owner confirms the adapter and operating cadence.
3. **Apply.** Only an authorized job owner can change a real provider setup. Preview the target, expected revision, schedule, job instruction version and affected state. Use an idempotency key scoped to job ID, version and provider. Persist apply attempts, response receipts and failures. Simultaneous edits must produce a conflict.
4. **Observe.** Bound provider queries. Use an occurrence ID to deduplicate results and distinguish failed, succeeded, pending, paused and unavailable. Stale status remains timestamped and is not displayed as current. Sanitize excerpts and authorized links. Provide retry, reconnect and read-only provider status affordances.
5. **Cut over.** Adopt an existing job in place when authorized and verified. Before a configuration moves, stop overlapping execution in the source scheduler with explicit approval. Document rollback and verify that only one scheduler can dispatch each occurrence.

Proposed HTTP routes are `GET /api/v1/job-definitions`, `GET /api/v1/job-definitions/{id}`, `GET /api/v1/job-definitions/{id}/runs`, `POST /api/v1/job-definitions/{id}/sync-preview` and `POST /api/v1/job-definitions/{id}/apply`. Bind workspace/product scope and role at the resolver. Keep read-only MCP summaries restricted to authorized engineering data. Automated work and job definitions are outside the customer projection.

## Acceptance

- Reconcile all original workbook job fields, ownership and allowed values. Two identical imports create no provider tasks. Unregistered instructions never run.
- In a controlled provider test, verify observed existing schedule, intentional enable/disable, duplicate retries, conflicts, provider errors, delayed sync, unobserved status, and Central Time behavior at seasonal transitions.
- Confirm that scheduler changes, run observation and rollback preserve an audit trail and leave one effective task. Escalate missing provider access as a cutover blocker for the affected jobs.
