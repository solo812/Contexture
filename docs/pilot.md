# Local adoption evidence check

The P12 checker inventories an authorized workbook snapshot and checks a local bundle of evidence for [the four adoption gates](../contexture_redesign.md#p12). It runs entirely on local files. It opens regular files read-only and never follows spreadsheet instructions, changes a workbook, signs a decision, launches a task or switches the product's source of truth.

## Prepare a private plan

Agree on the sample, participants, targets, evidence retention and scope with the owner before running any pilot. Keep the source, receipts, observations and plan in a dedicated private directory outside Git. Use pseudonyms in the report and keep the principal register separately protected. Do not include credentials or raw customer data.

Start from the [whole-workbook snapshot](../plugins/contexture/skills/contexture/references/workbook-evidence.md#whole-workbook-comparison) and retain the untouched original. Use one tab for each role in the [parity matrix](workbook-parity-matrix.md), with a numeric `gid`, boolean `hidden`, numeric `header`, `last_row`, `versions` containing one consistent revision, and physical row arrays including null gaps. Each structured tab also needs `table_end`, the one-based last row of the declared table from the source metadata. It can extend past the last populated row. Normalize headers without overwriting the retained source. Use `header: 0` for introductory guidance with no header. For the hidden lookup sheet specify the column targets `rules`, `todo` and `work` in their actual order. Preserve cached values as scalar data. The checker reads neither Excel files nor the live provider.

From the software checkout, choose a fresh output name in the private directory. Keep the input and output distinct.

```sh
PRIVATE=/absolute/private/pilot
(umask 077; set -C; node tools/pilot.mjs --plan "$PRIVATE/input.json" > "$PRIVATE/pilot.json")
node tools/pilot.mjs --check "$PRIVATE/pilot.json"
```

The new plan starts in `fixture` mode with empty evidence. A check of this blank plan must report incomplete gates. Invoking `--plan` again never updates an earlier plan automatically. Compare against a fresh capture when the source changes. The CLI prints aggregate counts, measured statistics and reasons for missing proof. Exit 2 means the command or input format was invalid. Exit 1 covers missing evidence or any fixture, including an otherwise complete rehearsal. Exit 0 means the submitted pilot bundle passed the structural and measurement checks and is ready for human review. All paths preserve the original authority.

## Evidence bundle

The template enumerates required activities and actor roles. Supply `scope` as `repo/worktree/product` matching the snapshot product, and `sourceOnlyScope` for a distinct product verified without a workbook. Assign different principal aliases to owner, independent reader, engineer, QA, runner, release observer, reporter and agent. Select `pilot` only when all evidence is from an authorized controlled pilot. A fixture cannot establish a human result.

The `artifacts` map uses opaque reference keys, each pointing to one bounded local file in the same directory. Filenames and reference IDs use a leading letter or digit followed by letters, digits, periods, underscores or hyphens. The example below illustrates the shape of one private entry. Replace every sample value with the actual measurement or digest. The snapshot digest is the SHA-256 of the exact source JSON bytes. The artifact digest covers the complete evidence file.

```json
{
  "rollback-trial": {
    "file": "rollback-trial.json",
    "sha256": "REPLACE_WITH_ARTIFACT_DIGEST",
    "snapshot": "REPLACE_WITH_SNAPSHOT_DIGEST",
    "mode": "fixture",
    "actor": "release-observer",
    "scope": "example/local/portal",
    "activity": "rollback",
    "observedAt": "2026-12-13T12:00:00Z",
    "result": "The warning returned and previous receipts remained readable."
  }
}
```

The checker rejects a missing, empty, symlinked, altered, mis-scoped or mismatched file. File limits are 64 MiB for each input JSON file, 16 MiB per artifact and 256 MiB for the evidence set. A single evidence file cannot serve unrelated activities. Local hashes detect a changed file against the submitted manifest. A responsible reviewer still verifies identity, signed source authorization, observation authenticity, raw capture completeness, content and substantive findings against independently held evidence. An edited manifest with matching files is no substitute for that review.

## Reconciliation and recovery

- **P12.1** covers the complete source. The checker recounts rows by tab, identifies data after table ends, distinguishes physical in-flight steps sharing a work ID and compares all hidden lookup sets to the actual primary IDs. The plan binds each nonempty source row to its physical locator and typed values. Keep the generated locator, digest and outside flag. Set each disposition to `mapped`, `derived`, `metadata` or `exception`, with a destination and artifact. The reader's mapping report for one worksheet may cover multiple rows under an activity such as `WB-05/mapping`. Exceptions need a retained reason and owner evidence under `WB-05/exception`. Missing keys, duplicate non-work keys and unknown extra columns require explicit exceptions. Reconcile visibility, original formats, comments, derived relationships, unsupported values and canonical wording in the field-mapping and provenance reports. Empty or mismatched lookup sets require investigation. Historical totals and demo counts are never used as passing thresholds.
- **P12.2** records an owner and independent reader artifact for each of the fourteen workflows, using activities such as `WB-10/owner` and `WB-10/reader`. Exercise find, edit, review, return and restore, including the workflow-specific cases from the parity matrix. Confirm backup, export, clean restore, scoped links, authorized access to the handbook (`reader-view`) and rollback with actual evidence. The source-only product check uses its own scope.
- **P12.3** requires the full incident and recovery path, denied operations, stale reviews, independent actors, access matrix and checks of browser storage, links, search caches, logs, exports and customer projection. Each `checks` row names its expected role and activity. Record `observed` as `pass` only after the expected behavior was observed and supply the evidence reference in `artifact`. A successful denial means the request was rejected. Preserve failures. List remaining issues as `{issue,owner,next,severity}` entries in `outstanding`. Only minor and moderate issues with assigned follow-up are eligible for review. Resolve critical disclosures and authority bypasses first.
- **P12.4** supplies the agreed study plan, observations, seeded discrepancies, search experiment, controlled agent comparison, benchmarks and reruns of high-risk tasks. Record hardware and build. The reported p50 and p95 use nearest rank. Record query and case details in the named private artifacts.

### Fieldwork rehearsal

The [live pilot](fieldwork-pilot.md) records a separate reader and reporter, 14 restored links and 20 searches in two products. The [workflow guide](fieldwork-workflows.md) details WB-01 through WB-14. Use the [Fieldwork study worksheet](fieldwork-study.md) to start a private fixture with the exact source revision, search observations and 35 blank participant rows. The checker excludes incomplete or unsupported observations from the totals. It reports time, wrong turns, unsafe release assumptions and detection counts for each seeded error by persona. An unsafe interpretation blocks review.

The [CLI comparison](fieldwork-models.md) includes three tasks each for Claude and Codex. It remains separate from `study.comparisons`. A deferral produced no candidate to regression-test. Codex reported no dollar cost. Do not replace either null with a zero or pool results from different models.

### Measurement rows

Use `study.people` entries with distinct `person` aliases, a `persona` from dispatcher, support, owner, developer, qa, writer and maintainer, plus `human`, `unfamiliar`, `task`, `seconds`, `wrongTurns`, `recovery`, `correct`, `unassisted`, `mistookApprovalForRelease`, `seeded` and `artifact`. The independent reader's activity is `participant/ALIAS`. Record which seeded errors the person spotted as a subset of `intent`, `path` and `run`. The initial targets are five participants per persona, at least four of five correct without help and zero confusion between approval and deployment.

Use twenty distinct `study.searches` rows with `id`, boolean `exact` and one-based `rank` or null for a miss. Target at least 18 top-five hits and all exact IDs first. Supply repeated `study.timings` rows with `name`, `ms` and `bytes` for cold-import, incremental-edit, warm-search, callers, detail and replay. Initial p95 thresholds are below 300 ms for warm search and 1 second for useful detail.

In `study.comparisons`, record one trial each for `mode` bounded, full and none under identical `task`, `model` and `permissions`. Include measured `tokens`, `seconds` and `costUsd` (nonnegative US dollars, including fractional amounts), boolean `correct` and `stoppedAtCandidate`, and whole counts for `regressions` (broken callers), `unsupportedClaims` (claims lacking evidence) and `staleInputs` (outdated inputs used). Explicitly record zero when measured. A missing or invalid value leaves P12.4 incomplete. The checker reports valid measures by mode under `metrics.comparisons`. Retain the supporting measurements privately. Do not merge, release or schedule anything to validate these files.

Run `node --test tests/pilot.test.mjs` for synthetic checks of the checker. No real pilot, live workbook verification, participant study, signed reconciliation or owner acceptance is implied by this test.

## Fieldwork reconciliation rehearsal

Use the [Fieldwork driver](../examples/monorepo/scripts/pilot-trace.mjs) from the software checkout with Node 22.14 or later, Git and Python 3.9 or later. The generator uses the Python standard library. These checks initialize disposable Git directories, leave the tracked sample untouched and remove the copies after the run.

```sh
node examples/monorepo/scripts/pilot-trace.mjs
CONTEXTURE_TEST_BIN=target/release/contexture node --test --test-name-pattern=Fieldwork tests/trace.test.mjs
```

The first command reads the local sample. The second starts a disposable loopback service with three distinct credentials. The [Compose pilot](../examples/monorepo/scripts/pilot.mjs) calls the driver before introducing the incident. The driver compares the owner and the scoped reader in Dispatch, then compares the owner and the agent in Billing. The reader sees only Dispatch, receives 404 for Billing and 403 for the agent plan. The agent checks each product's plan. Both account reads must match the local source fingerprint, operation, rule wording, recipient assertion and trace counts.

For a direct run against the running pilot, supply `FIELDWORK_URL` as a loopback HTTP origin and use the pilot's private `FIELDWORK_OWNER`, `FIELDWORK_AGENT` and `FIELDWORK_READER` credentials. The reader requires `CONTEXTURE_CASE_SCOPE=fieldwork/example/dispatch` on the server. Missing or reused credentials fail the service comparison. The driver uses GET requests only. It checks the captures, rule versions, statuses and review digests again after reconciliation. A difference fails the run. The driver records scope, projection digests and denial outcomes without writing credentials or private reviews to the report.

### P11.2 and P11.3

The two callers share a delivery policy. Given no site contact and a verified billing contact, Dispatch saves the appointment with a warning and Billing queues the receipt. The pilot runs the checked-in Node assertions for each caller. The placement helper contributes a browser assertion to the trace. The separate Compose drill executes that browser action.

In the clean sample each product starts with one traced item out of four. The disposable check adds a product document and repository guidance, reopening four items and adding two per product. It checks backend, frontend, tests, documentation and provider evidence in order. Each checkpoint reports the denominator and counts for pending work, claims, current reviews, stale inputs, conflicts and unmapped callers. These count scoped trace tasks, never files as proof of behavior.

The coordinator rejects a late result after lease expiry, a changed source during submission and a missing external comparison. The workbook's count and the scanned annotations disagree, so it inspects the exact test line. The shared operation initially lacks the delivery feature link. Each product's temporary copy receives its own link after checking the caller, reopening affected results for another review. The coordinator reaches six current tasks out of six in each product. Disjoint, overlapping leases and sequential work must yield identical evidence, including source and operation hashes. This simulates the work schedule without launching agents or granting approvals.

### P12.1

The [Dispatch source workbook](../examples/monorepo/scripts/pilot-trace-dispatch.xlsx) is a separately authored test source. Its [standalone generator](../examples/monorepo/scripts/pilot-trace-build.py) has no dependency on the product handbook or service. Each run copies the XLSX into a fresh comparison directory and verifies its SHA-256 before and after extraction. Billing stays source-only. The checked-in workbook digest is `ced162c696d4ad906747818aa922c7820a7f1a84d60e38eea81474788f1e9498`.

The [comparison script](../examples/monorepo/scripts/pilot-trace-workbook.py) uses both the [packaged XLSX reader](../plugins/contexture/skills/contexture/scripts/workbook_tables.py) and an independent XML reader. The second reader resolves worksheet and table relationships, reads typed values at their physical coordinates, and checks the package for unexpected parts. Both paths must agree on cells, formulas, visibility and ranges. The [feature extractor and whole-workbook comparison](../plugins/contexture/skills/contexture/scripts/workbook_evidence.py) run against a temporary copy of the application. The [evidence checker](../tools/pilot.mjs) independently recounts the result. No spreadsheet formula or instruction executes.

| Check | Verified Fieldwork result |
|---|---|
| Physical inventory | 103 populated cells, 16 data rows, 14 worksheets and three blank physical rows. The rule in WB-03 row 4 and the second step in WB-10 row 4 account for 12 cells beyond their declared tables. |
| Provenance | Each cell digest binds the source file digest, sheet ID, coordinate, typed value and formula when present. The row ledger retains its worksheet, physical row, disposition, target and outside-table flag. |
| Work identity | The same work ID has steps 1 and 2 at rows 2 and 4. A blank row stays in between. |
| Hidden lookup | Two rule IDs, one to-do and one work ID match the primary records. Replacing a rule ID while preserving all counts fails the identity check. |
| Count conflict | The workbook records one unit test and zero integration tests. The scanner finds zero matching unit annotations. The driver checks the linked test's source digest and exact assertion, runs that file separately and observes one passing test. Both the annotation count and test count remain visible. |
| Rule references | The [contact page](../examples/monorepo/scripts/pilot-trace-contact.html) and [delivery page](../examples/monorepo/scripts/pilot-trace-delivery.html) supply independent reference wording. The comparison verifies each page's anchor, text hash and full source digest. The wording matches the scoped rule and component respectively. |
| Derived and unsupported content | Excel calculation is unsupported. The driver retains the formula and cached value of `10_DESIGN!C2` and independently counts the two numeric steps in `09_IN_FLIGHT!B2:B4`. |
| Review | All four comparison drafts remain pending. The live sample's rule stays at its original version and example status. The owner grants no exception, no guidance activates and no job starts. |

The negative checks alter eight separate in-memory XLSX copies. They change the outside-table rule, repeated step number, hidden identity, hidden state, formula, cached count, table boundary and disabled job flag in turn. Every altered copy must differ from the independent reading of the pinned file. The two clean readers returned the same normalized SHA-256, `ee2e16e1c7b2399affdb34bc0148955ee0158d70aeaa41c10bf8fa247bdaed6e`.

The sample checks cover Fieldwork only. They confer no authority to move an external workbook, sign an owner's decision or count a software account as a human participant.

## Repeated service measurements

Run `CONTEXTURE_TEST_BIN=target/release/contexture node tests/pilot-scale.mjs` after building the release binary. The [measurement script](../tests/pilot-scale.mjs) prints the hardware, checkout revision, executable digest, individual timings and nearest-rank summaries. Set `CONTEXTURE_BENCH_PROGRESS=1` for per-request progress on stderr.

The reference dataset uses the saved [Atlas workload](../design/atlas/scale.json) plus a guide. Each cold sample starts a fresh service, imports 300 features, seven components and one document, and compares the exact 3,300 business rules already in the disposable product. A new rule would require separate review. Setup and process startup are outside the timed request. The uneven workload increases the most-used component's callers, restricts five features, repeats a title, adds a long label and mismatches a saved source digest. It checks direct access, caller filtering and stale evidence. For both workloads the script measures owner edits, an exact warm search, the first page of callers, guide content from Studio and feature detail after each edit. Timings include transport and JSON decoding. Response bytes count the decoded HTTP body. Request sizes appear separately in the raw rows. Browser rendering and the isolated Fieldwork replay use separate checks.

After those measurements each dataset gains one synthetic notification worker and one linked test with a single required criterion. The driver reports a wrong recipient, confirms the scope with a temporary owner credential and submits a one-line correction as the agent. It repeats the candidate and replay steps five times. Each candidate has a distinct diff and digest. The local test runs against the proposed code in a fresh directory using a child process with an empty environment.

The **Case replay** row times only the authenticated runner's `POST /context/cases/receipts` through response decoding. The request supplies the exact candidate and required outcome. The check verifies five stored replay digests, successful results, version increments and a final state of `review`. Test execution, case creation, intent confirmation and candidate preparation are outside this measurement. The worker in the source tree stays unchanged. These trials neither approve nor release a candidate.

### Local release run

The local release run used an Apple M5 Pro, Darwin 25.6.0 arm64, Node 22.14.0 and the Contexture 0.1.0 release binary. The checkout included changes on top of `10f6613681322cd1ff57fadc948be8a94e8acd33`. The measured binary SHA-256 was `23310e47a61bb4a3d191e4931c85ff87f00e858e4335a37dc1605929dd97429e`. The restricted reader saw 52 callers in the reference dataset and 249 in the uneven one.

| Workload | Request | Trials | p50 ms | p95 ms | p50 bytes | p95 bytes |
|---|---|---:|---:|---:|---:|---:|
| Atlas | Cold import | 3 | 5,242.7 | 5,662.2 | 92 | 92 |
| Atlas | Incremental edit | 5 | 2,507.2 | 2,863.3 | 13 | 13 |
| Atlas | Warm search | 5 | 149.2 | 174.3 | 874 | 874 |
| Atlas | Callers | 5 | 123.6 | 162.7 | 8,934 | 8,934 |
| Atlas | Document open | 5 | 104.0 | 122.3 | 1,821 | 1,821 |
| Atlas | Feature detail | 5 | 106.3 | 131.0 | 5,690 | 5,920 |
| Atlas | Case replay | 5 | 139.7 | 159.4 | 67 | 68 |
| Uneven | Cold import | 3 | 5,393.1 | 7,717.7 | 92 | 92 |
| Uneven | Incremental edit | 5 | 3,137.7 | 3,784.5 | 13 | 13 |
| Uneven | Warm search | 5 | 196.3 | 270.5 | 874 | 874 |
| Uneven | Callers | 5 | 145.3 | 197.7 | 8,702 | 8,702 |
| Uneven | Document open | 5 | 145.6 | 206.1 | 1,821 | 1,821 |
| Uneven | Feature detail | 5 | 150.7 | 303.6 | 5,690 | 5,920 |
| Uneven | Case replay | 5 | 148.6 | 251.8 | 67 | 68 |

Both workloads met the proposed service targets for warm search and detail. Three to five observations make the reported p95 the slowest trial. Edits exceeded two seconds even for a single field. Profile archive generation and persistence separately before setting a write budget. These timings cover a local sample only and provide no evidence of human task completion.
