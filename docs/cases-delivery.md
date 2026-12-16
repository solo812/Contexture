# Review a discrepancy and its release

The Git-backed service stores a private incident journal for each registered product. An incident can link to the same decision or work item as another incident. Reading this journal starts no agent, runner, merge, deployment or support communication.

## Portal

1. Open the local portal and choose the product explorer. Start from the report link on a mapped control or from a feature, rule or operation. Review the linked decision, possible work items, placement and observation. The report accepts a fixed category. Keep private details out of later comments, diffs and runner output.
2. Open **Review inbox** to see reports grouped by decision and scope. Review the owner, affected roles, potential impact, unresolved outcomes and any hold reason before opening the case. A matching record, decision, work item and placement can add an observation to an open case. Choose explicitly when several open matches exist. If the previous case is closed, open it to review its disposition or start a new linked case. A recurrence preserves the original outcome. A retry with the same request key produces one receipt. The case link contains the registered workspace and a case reference. For example, a disposable product might use `#atlas?repo=example&worktree=local&product=dispatch&section=cases&id=feature%3AF001`. Opening one case adds the `edge` parameter.
3. Compare the intended result, recorded implementation and available test outcomes. The owner can pause or reject, reopen a case or open the separate wording review in Studio. Confirming intent binds the existing wording, exact files, required tests and affected records. It grants permission to prepare a proposal. It does not approve a code change.
4. With a current scope, the owner can choose **Add agent task**. Running it needs a configured provider and an explicit request. Return to the case and open **Propose a candidate** to review up to three matching drafts. **Load into editor** copies the proposed text for editing. A provider draft remains private until the owner selects the changes to share. Alternatively enter a manual unified diff. Use `--- a/path`, `+++ b/path` and counted `@@` hunks against existing permitted files. Contexture rejects unsupported headers, renames, extra paths and patches over 64 KiB. Submission records the digest and patch for review. No command runs and no source file changes.
5. An external, isolated runner must return evidence for every required outcome against the exact candidate. Expand each replay to inspect the assertion, expected and actual behavior, duration, environment and evidence key. A failure, timeout, skipped or inconclusive check blocks progression. A requested regression extends the existing required set. Reconfirm the original checks and every addition. After cancellation, a replacement patch or a request for another regression, submit a fresh candidate and replay. Earlier attempts remain readable. Once two proposals exist, use **Compare approaches** to compare the intended result, edited files, possible callers, uncertainty and required checks of any pair.
6. Engineering and QA approve independently, in either order, using their distinct review credentials. The owner can then authorize handoff. Merge, post-merge testing and deployment each need their own authenticated evidence. A passing candidate changes no deployed result.
7. The original reporting account verifies the deployed build at the starting placement. The owner then accepts the verified result. A linked Studio to-do gains a new revision with the completion reason and verified build. The private receipt links the required tests, affected guides and notes. It leaves authored text, ordinary Studio test results and public content untouched. Follow the guide and note review links to update them separately. The current search results and scoped record pages show acceptance, linked review work or rollback. Editing a linked record after acceptance flags it for review. Current agent briefs include up to five scoped release observations with revision and status, excluding private discussion. A support draft uses fixed text for human review. Nothing is sent.

## Investigate and return

The report form preselects a sole linked policy even when a supporting decision is present. Check the selection before submitting. The owner shown in the inbox comes first from the linked work, then the decision, then the originating record. Scope comes from the record or decision and uses the product when no narrower scope is available. Impact uses authored consequences when present. Otherwise the inbox describes a possible consequence of the selected observation. Unknown roles and missing assertions remain visible.

**Intent and evidence** loads authorized excerpts for the selected record and labels source freshness. Follow an unambiguous step or inspect the implementation. The browser Back action returns to the case. Use the case links in the originating operation, linked feature, rule, work item and applicable test to return even before scope confirmation. From the mapped control, choose **Report & investigate**, select the same decision and work item and use **Open match**. The support draft contains only fixed wording selected by case and release state. Copy it only after review. Case comments, source text, names, credentials and receipt keys are never interpolated.

The comparison uses the paths parsed from each saved patch and the expected outcomes recorded at scope confirmation. Caller candidates are current, authorized operations, features, screens, jobs and endpoints with evidence or excerpts for an edited file. Inspect each caller before inferring line-level impact. An unverified digest, missing mapping, changed inventory, dynamic invocation or cross-product dependency needs further checking. Up to 24 caller references appear per file with a total. Changing the comparison has no effect on the selected candidate, approvals or evidence.

For a case-bound task the provider receives the approved file and test IDs, current source locations, scope, versions, outcome statuses and synthetic setup instructions. A `Counterexample` field can identify a regression only when its entire value matches an approved test ID. Imported wording, report contents, case notes, criterion names and assertion text stay local. The owner supplies the task instruction and reviews the paths and identifiers before transfer.

## Access and setup

Keep service credentials outside Git. Supply a separate random 32–128 character URL-safe token for each account. Owner and agent API credentials are optional. Reader, reporter and external observation accounts are optional. Set `CONTEXTURE_CASE_SCOPE` to one registered `repo/worktree/product`, for example `fieldwork/example/dispatch`, before enabling scoped accounts. The service refuses to start with a reader or reporter token and no scope, a malformed scope or reused account secrets, including the customer and receipt credentials. Supply tokens through the service environment and restart to apply changes.

Local portal links open directly as owner. Anyone with access to the local service can use that role. For scoped API tests send the selected credential in the Authorization header using the Bearer scheme. The original reporting account is bound to the first report by role and credential. A subsequent observation never changes this binding. Sharing a token prevents individual attribution.

| Service variable | Capability |
|---|---|
| `CONTEXTURE_READER_TOKEN` | Read the configured workspace, filtered handbook and search, authorized inventory summary, Studio, case summaries, outcomes and case activity. No writes. |
| `CONTEXTURE_REPORTER_TOKEN` | Read the same product, submit reports, add observations and comments, verify or reopen the account’s original reports. Cannot submit proposals or approve work. |
| `CONTEXTURE_AGENT_TOKEN` | Read internal products, report, comment, inspect briefs and submit proposals within confirmed scope. The agent can verify and reopen cases it originally reported. |
| `CONTEXTURE_OWNER_TOKEN` | Maintain records, confirm scope and policy, control tasks, authorize handoff, reopen a case or accept a verified release. Verification still requires the original reporting account. |
| `CONTEXTURE_RUNNER_TOKEN` | Record isolated candidate replays, merged-build runs, Studio criterion observations and separate indexing receipts. |
| `CONTEXTURE_ENGINEERING_TOKEN` | Review the exact replay as engineering or request a regression. |
| `CONTEXTURE_QA_TOKEN` | Review independently as QA or request a regression. |
| `CONTEXTURE_RELEASE_TOKEN` | Record an observed merge, deployment or rollback. |

Use `CONTEXTURE_CASE_REPORTING=off` to disable new reports while preserving existing help and review. Remove receipt credentials to stop new observations. Receipt tokens work only in the case scope. Rotating a review or runner token invalidates its earlier authority for further handoff. Rotating a reporting credential removes verification authority for that credential’s earlier cases. A new observation on an open case cannot transfer verification. If the team closes that case, a new reporting account can start a linked follow-up. Reviewer credentials are entered only for individual review requests. The service cannot prove the external runner's isolation or the authenticity of its underlying artifacts. The operator must enforce these at the producer.

A wording review passes the selected `case_id` to Studio. The preview binds both the rule and case versions. Confirmation writes the review and the case event in one transaction. A stale review requires a fresh preview. Cancel or finish to return to that case. An accepted wording change requires a fresh investigation scope before further work.

## HTTP contract

Append `/context/cases` to `/api/v1/workspaces/{repo}/{worktree}/{product}`. Use GET with optional `record`, `placement`, `id` (case ID), `q` (source and record options) or `offset`. Supply the record and placement together to inspect matching cases before reporting. The response contains the current snapshot in `capture`, up to 24 inbox entries, the requested case and authorized detail. Use `case.version` and a fresh request key for each mutation. A successful response gives the case ID, version and state. Retry an identical request with its original key after connection loss. A changed request needs a new key.

Check `GET /api/v1/workspaces` first. Reader and reporter accounts return their exact role and only the configured product. For these accounts the permitted workspace reads are GET on the workspace itself, `/context`, `/context/captures/{digest}`, `/context/search`, `/context/indexing`, `/context/studio`, `/context/cases` and POST on the read-only `/context/explore`. Agent briefs, raw catalogs and records, proposals, task queues, desktop tickets and owner actions are unavailable. A read targeting another product returns HTTP 404. Insufficient authority returns HTTP 403. An unknown credential returns HTTP 401. Owner-only dependencies restrict the entire case.

Readers and reporters receive case activity without candidate diffs, intent packets, replay payloads, provider drafts or internal review references. For an original report in the deployed state, the authenticated reporter receives `verification` containing `candidate`, `revision` and `placement`. Check the build at that placement, then choose **Confirm at original placement** or **Verification failed**. A client can use those three values in its `verify` request. Another account cannot acquire verification authority by supplying the same values. Mismatched state, version or reporting account returns HTTP 409.

POST an envelope like this example to `/context/cases` using a reporter, agent or owner bearer token. Replace the synthetic record keys and capture with the actual current values.

```json
{
  "request": "synthetic-request-001",
  "version": 0,
  "change": {
    "action": "report",
    "record": "feature:F001",
    "placement": "send-confirmation",
    "rule": "business-rule:SV-011",
    "work": "todo:TODO-003",
    "observation": "wrong-recipient",
    "capture": "replace-with-returned-capture"
  }
}
```

To corroborate an existing open case, send its root `id` and `version` with the report. When only closed matches exist, a new linked report must name the selected predecessor in `change.after` as `{"id":"case-…","version":3}`. Use the actual ID and observed version from the matches. For subsequent actions include `id` at the envelope root. Use the same envelope on POST `/context/cases/receipts` with the appropriate observer bearer credential. The [action schema](../src/cases.rs) and [synthetic HTTP fixture](../tests/cases.test.mjs) show exact inputs for each action. Never supply a caller-selected role or approval state.

| Action | Required change fields |
|---|---|
| `confirm` | `capture`, `reason`, `paths`, `checks`, optional `affected`. The server binds the reviewed versions and current plan brief. |
| `candidate` | `intent` from `case.intent.digest`, `diff`, `reason`. Subsequent receipt fields named `candidate` use the last attempt's `digest`. |
| `cancel` | `candidate` and `reason`. Keep the attempt and submit a new one before replay. |
| `replay` | `candidate`, `run`. Use the complete set of keys in `case.intent.suite`. Authored test criteria have keys of the form `test:record#criterion`. |
| `approve`, `handoff` | `candidate`, `replay` from the attempt's `replay_digest`, `reason`. Only the technical reviewers approve. The owner authorizes handoff. |
| `revise` | `candidate`, `check` (another native test), `reason`. All previously reviewed tests remain mandatory alongside the new test on reconfirmation. |
| `merge` | `candidate`, `base` from the approved intent, full merged Git `revision`, `evidence` key. |
| `post-merge` | `candidate`, merged `revision`, separate `run`. |
| `deploy` | `candidate`, merged `revision`, `environment`, `evidence` key. |
| `verify` | `candidate`, deployed `revision`, original `placement`, `passed` boolean, `reason`. |
| `accept` | `candidate`, updated `capture`, `reason`, `acknowledge` containing the exact changed guidance references after owner review. |
| `rollback` | `candidate`, deployed `revision`, `evidence` key. |

A run contains `id`, `environment`, synthetic `input` reference, `evidence` key, `isolated: true` and `results`. Each result includes `id`, `status`, `assertion`, `actual` and `duration_ms`. Supply concise, sanitized text and safe identifiers. Do not upload raw logs, URLs, cookies or customer data.

## Recovery and evidence

Case history, request receipts, authorization bindings and private release references live in the configured state directory's per-workspace `private.json`. Protect and back up the state directory together with the handbook. There is no automatic pruning of the case history. Local state shares the store's 64 MiB JSON file limit. The store journals multi-file changes, recovers interrupted writes on the next access and rejects conflicting disk contents. Stop the service and inspect the journal and both snapshots before recovery. Never reset a newer author edit to clear a conflict.

After a stale version, refresh and compare before retrying. Scope, policy, source or test changes require fresh review. Acceptance or rollback on a second case concerning the same target can invalidate a pending handoff. Changed documents can be explicitly acknowledged and preserved. A changed test, rule, primary record or work item requires reopening. Failed verification or failed post-merge checks reopen the case. A rollback also reopens the unchanged Studio work item, preserving later author edits. A changed or source-owned work item needs separate owner review.

Each release decision stores its own revision and affected versions. Affected records are the originating record, selected decision and work, required tests and additional records explicitly confirmed by the owner. In **Activity**, expand **Release scope** to review the historical set. **Updated context** shows the latest effect per record in that release. Search, the review inbox, execution diagrams, overlapping source usage, record pages and agent briefs take release status only from releases that included the displayed record. The receipt stays separate from authored test evidence, including prior failures, coverage gaps and stale notes. Merely linking a case to a caller, or including a record in a discarded proposal, never marks that record as verified. Reopening, a failed merged run, failed reporter verification or rollback restores a warning. A new proposal leaves that warning in place until a later acceptance covers the same record.

Run `cargo build --locked` and `node --test tests/cases.test.mjs` from this checkout. Build the web application and run `node --test tests/cases-smoke.mjs` with the Playwright module and Chrome as described in the [developer guide](../contexture-developer-guide.md). Set `CONTEXTURE_SCREENSHOT_DIR` for the desktop hold and phone candidate views. These checks use disposable synthetic workspaces and local credentials.

For the Fieldwork incident pilot use `node examples/monorepo/scripts/pilot.mjs` with local Docker Compose, Playwright and Chrome. The runner creates a disposable sample with a faulty worker, records isolated test observations and restores the incident into empty volumes. Its [read-only inbox check](../examples/monorepo/scripts/pilot-inbox.mjs) signs in separately as owner and reporter, opens the original delivery control by keyboard, follows six return paths including the failing worker criterion and compares the safe drafts. It checks that the case version and history are unchanged. The surrounding runner checks reader restrictions and verifies the deployed result through the reporter’s browser. The same-tab access test disconnects an owner, returns to a Billing search with Back and signs in as a Dispatch reader. It checks the unavailable screen, visible results, successful response scopes and browser storage. It exercises releases and rollback only in that disposable sample. Inspect the JSON output for inbox timing, role checks, observed results and the restored state. Failures stop the run and the runner tears down its project.

The [read-only release check](../examples/monorepo/scripts/pilot-release.mjs) inspects both acceptance and rollback. It checks the effects on the operation, rule and ten reconciled references, plus four unaffected witnesses. It also checks the work status, prior failure `#8241`, stale clock note, unresolved timeout coverage and guide links, search and diagram labels, release history, reply and inbox. Both checks run against synthetic accounts and records. A distinct case permission regression verifies that Studio readers lose the case link if one dependency becomes owner-only, while owners can still see it.

| Acceptance | Evidence and remaining work |
|---|---|
| P07.1–4 | Service, browser and Fieldwork checks cover role-scoped return paths, duplicate selection, scoped restart, hold, rejection, recurrence and reporting disablement. Shared local accounts do not prove individual identity. |
| P08.3–4 | Tests compare two patches, check caller visibility after access changes and reject stale candidates. The controlled provider fixture exercises private draft retrieval. The [signed-in CLI comparison](fieldwork-models.md) measures one synthetic repair in three contexts for each provider. |
| P09.1–4 | Controlled receipts cover partial and failed replay, changed suite, approval order, stale authority, cancellation and receipt replay. The Fieldwork pilot runs its own isolated replay producer. The service launches no runner. |
| P10.1–4 | The controlled journey compares ten reconciled references and four unchanged records. Fieldwork checks merge failure, the deployed sample, contact and duplicate behavior, reporter verification and rollback. Review and rebuild any public guide or static inspector map separately. |
