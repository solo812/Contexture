# Fieldwork workbook workflows

The [P12.2 rehearsal](../examples/monorepo/scripts/pilot-workflows.mjs) exercises the [fourteen workbook journeys](workbook-parity-matrix.md) against a disposable Contexture server. Dispatch uses the [Fieldwork workbook](../examples/monorepo/scripts/pilot-trace-dispatch.xlsx) and Billing uses repository evidence alone. The workbook remains authoritative. This automated check grants no human approval, spreadsheet migration or cutover.

## Run a focused check

Use the built Contexture service, `web/dist`, Git, Python 3, Node 22, Chrome and Playwright. From the software root, run the following commands. When Playwright is installed outside this checkout, set `CONTEXTURE_PLAYWRIGHT_MODULE` to its absolute module entry point first.

```sh
CONTEXTURE_TEST_BIN=target/release/contexture node --test tests/fieldwork-workflows.mjs
```

The [native test](../tests/fieldwork-workflows.mjs) generates a temporary Fieldwork handbook and private state, opens the service on a loopback port, runs the portal in isolated browser contexts and removes the fixture at teardown. The test process provides fresh owner, reader, agent and customer tokens. Both `CONTEXTURE_CASE_SCOPE` and `CONTEXTURE_CUSTOMER_SCOPE` are `fieldwork/example/dispatch`. No external account, model, provider connection or installed client is required.

Expect two passing tests. The first rejects reused credentials, changed rule wording and mismatched hidden references before opening the workspace. The second exercises all 14 journeys with 16 physical data rows and a separate Billing session. The diagnostic counts include one additional reader visit to resume the interrupted work plan. A failure includes the workflow step. Rebuild the service and portal together if the reader cannot sign in. If a source check fails, compare the sheet cells, the reference IDs, the text hash and the matching repository evidence. Run again with a fresh fixture.

For the backup and recovery exercise, run the [full Fieldwork pilot](../examples/monorepo/scripts/pilot.mjs) in its isolated Compose project as described in the [pilot guide](pilot.md). That driver passes the same worksheet rows used for source reconciliation. After the workflow checks it copies the handbook and private state to empty volumes, compares the reader’s capture and records, then opens the saved links in the restored portal. The focused native test checks historical capture lookup and record restoration separately.

## What is exercised

The owner account creates new records under a unique prefix in Dispatch. Each journey compares owner and reader views of the version, title, summary, fields and links. A separate read-only mobile browser opens the scoped record URL and checks its title, ID, version and absence of editing controls. The harness also tests denied writes and cross-product access. It compares every original Dispatch record at the end. Publication tests use the customer credential only for reads.

| Check | Action and observed result |
|---|---|
| WB-01 | Edit the startup instruction with source precedence, scope and time convention. Verify Dispatch trigger lookup and absence in Billing. |
| WB-02 | Edit a feature and filter the index by area. Compute its separate rule totals before and after related records are added. |
| WB-03 | Verify the source text hash, reject a replacement, save revised wording, retrieve the earlier reader capture and restore the original wording as a new version. |
| WB-04 | Bind the separate architecture rule to the shared component, source path and written assertion. Its new mapping has no runner receipt and stays unrun. |
| WB-05 | Deny resolution without an answer. The owner fills the answer, verification and completion reason in the browser, reviews the change and checks the completed status and branch. |
| WB-06 | Unpark and promote the idea, verify effort, preserved history and the reverse work link, then reject a second promotion. |
| WB-07 | Give the gap an owner, impact and next verification. Close its related bug. Verify that the brief retains the open gap and the assertion remains unrun. |
| WB-08 | Rename the linked tag, reject a competing edit, restore its title and check that the feature still points to the same ID. |
| WB-09 | Supersede and restore a note revision. Query notes by feature, distinguish seven direct notes from one inherited area note and reject an eighth direct note. |
| WB-10 | Preserve both ordered source steps, including the row outside the table, under one work ID. Reopen the plan, resume at step two and retain verification, branch and earlier handoff notes. |
| WB-11 | Update the draft design with fixture feedback, retain the previous wording, reject unsupported publication and check customer search, direct access and download. |
| WB-12 | Retain the original guidance number. Check draft exclusion, activate the synthetic instruction and test its exact trigger, linked brief and product boundary through agent lookup. |
| WB-13 | Compare active primary IDs against both roles’ live rule, to-do and work options. Add a new work ID, use it in the owner’s browser picker and reject a nonexistent link. |
| WB-14 | Keep the weekly job disabled in Central Time. Reject an incomplete provider pair. Verify that sync and run history are empty and the task queue stays unchanged. |

The agent opens Billing's contact rule in a third browser context. The test checks the distinct recipient, feature relationship, operation branch, current shared source and written test expectation. It rejects a Dispatch fixture ID in Billing and compares the complete original and final Billing captures.

## Evidence and limits

The full report's `workflows.workflow` entries record worksheet positions and row digests, a test record ID, a short action description, matching owner and reader digests and a digest of the visible reader text. `ids` and `idVersions` identify the final records for recovery. A later workflow may change an earlier record, such as assigning a tag to the feature. `requests` counts explicit API calls by credential. It excludes network requests made by the browser UI. `reviews` counts simulated decisions, including a rejected edit. No credentials or browser contents are included in the workflow report.

These checks cover the sample's available fields. Work steps are ordered text under one parent. Tags use explicit record links and editable metadata. The note check uses the scoped query. Draft feedback is internal and visible to the authorized reader. The schedule has no provider binding. This run cannot establish enforcement of a complete tag vocabulary, independently approved checklist steps, owner-only feedback, an external scheduling round trip or parity with another workbook. The [owner pilot](pilot.md) still needs human observations and evidence from the authorized source.
