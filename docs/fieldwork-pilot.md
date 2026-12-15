# Fieldwork live pilot

On 13 December 2026 the [monorepo example](../examples/monorepo/README.md) ran as a local Docker Compose deployment. Chrome exercised the sample app, the authenticated portal and the customer endpoint. The [run report](fieldwork-pilot.json) contains scope fingerprints, measured observations, denied requests, replay digests, release effects and timings. UTC timestamps in the report fall on 14 December. The pilot is a local engineering check. The [adoption checker](pilot.md) requires separate evidence and independent signoff.

## Scope and outcome

One driver controlled nine separate random credentials. The owner and proposing agent could read both products. The reader and reporter had Dispatch access only. Runner, engineering, QA, release and customer accounts could not browse the internal workspace directory. The server rejected 72 requests in the main run, including cross-product reads, unauthorized writes, self-approval and stale transitions. The browser confirmed that the reader could not verify a release and the original reporter could.

A single Chrome tab first displayed the owner’s Billing search result. After disconnecting, the driver used Back and signed in as the Dispatch reader. The old Billing route was unavailable, the next Dispatch search showed the site policy and there were zero successful restricted Billing responses. Browser history state and local and session storage contained no readable Billing title or credential. Cache Storage and IndexedDB were empty.

Two workbook readers independently checked the [Dispatch workbook](../examples/monorepo/scripts/pilot-trace-dispatch.xlsx). The pilot exercised [all 14 workbook journeys](fieldwork-workflows.md), restored the authored state into empty volumes, compared exact scopes, versions, record digests and capture, then reopened all 14 links in a fresh reader session. Billing used repository evidence alone. The pilot separately restored the incident journal and checked the release, failed merge and rollback.

The Compose run made no external model requests. The [six live CLI tasks](fieldwork-models.md) ran separately against native Fieldwork services. No business records, real payments, emails or production deployments participated. The accounts are automated. No human decision, independent participant observation or transfer of authority is implied.

## Repeat the run

From the software checkout use Node 22.14 or newer, a local Docker daemon with Compose v2 and BuildKit, Git, `diff`, Python 3.9 or newer, Chrome and Playwright. Install Playwright where Node can resolve it or set `CONTEXTURE_PLAYWRIGHT_MODULE` to the absolute path of its JavaScript entry point. Docker needs access to the build dependencies on an uncached machine.

```sh
node examples/monorepo/scripts/pilot.mjs > fieldwork-run.json
```

Use a fresh report filename. Only trust the output on exit code zero. Progress goes to standard error. A successful run ends with `acceptedViews.state` equal to `accepted`, `reopenedViews.state` equal to `reopened` and `release.work` equal to `Open`. New runs have their own identities, times and digests. The [driver](../examples/monorepo/scripts/pilot.mjs) uses a unique project, random loopback ports and temporary volumes. It never uses the default Fieldwork project's handbook, keys or private journal.

The driver removes its own containers, local service image, temporary files and volumes on exit. If the process is killed, find the exact `fieldwork-pilot-…` project printed at startup with `docker compose ls -a`. Inspect its services and volumes by project label. Remove only that run's resources. The temporary overlay and copied sample are disposable. A failed health check calls for checking Docker, available resources and logs for that project. Re-run from a fresh project after correcting a failure.

## What the evidence covers

| Criteria | Exercise | Evidence |
|---|---|---|
| P04.3 | Record the API unit result, five worker and caller outcomes and a browser warning separately. Reject a different scope, a conflicting receipt, an owner submission and a changed revision. Replay identical receipts. | `control`, `incident`, `denials`, [runner](../examples/monorepo/scripts/pilot-replay.mjs) |
| P05.1, P05.4 | Author and reopen stakeholder, developer and QA guides. Compare preview, internal download and reader order, repair an invalid diagram and cancel edits. Check mobile, private search terms, direct customer access, JSON download, withdrawal, fresh browser storage and blocked external requests. | `guides`, [browser and API checks](../examples/monorepo/scripts/pilot-guides.mjs) |
| P06.3, P06.4 | Inspect the sent-confirmation output. Follow the reconstructed UI, API and job sequence. Check the runtime evidence warning and the vetted return URL. Inspect requests with a sentinel in a field, browser storage and a cookie. The inspector map request carries no cookie. No portal request occurs while inspecting locally. | `placement`, `before`, `deployed`, `rollback`, [outage and denial checks](../tests/monorepo.test.mjs), [disabled and stale map checks](../tests/inspector.test.mjs) |
| P07.2, P07.4 | Bind one report to Dispatch's operation, recipient rule, placement and bug. Stop the service. Restore the handbook and journal into empty volumes, compare the full case and follow the report from the sample app in a new reporter session. Traverse six links and check that reading preserved the case. | `restore`, `inbox`, [reporter and owner checks](../examples/monorepo/scripts/pilot-inbox.mjs) |
| P08.2, P08.3 | Check a bounded case brief. Generate the two-file unified diff locally from the known worker fix and regression. Reject a shared-policy path. Compare candidate scope, callers, effects and required tests in the [browser suite](../tests/cases-smoke.mjs). | `incidentBrief`, `denials`, [privacy and refusal checks](../tests/cases.test.mjs), [provider tests](../tests/tasks.test.mjs) |
| P09.1 | Apply only the known diff with Git in a temporary copy. Match its application digest to the reviewed source. Run the worker, caller and regression suite as an unprivileged Docker user with no external networking, no credentials, read-only files, dropped capabilities and resource limits. Bind the results to the intent, candidate, expected suite and source. | `failedMerge`, `release`, [receipt gates](../tests/cases.test.mjs) |
| P10.2, P10.4 | Simulate an incorrect merge by restoring the faulty worker in an independent copy. The post-merge failure blocks deployment. Reconfirm scope, replay, review, deploy and verify the second build. Check acceptance, ten exact effects, four untouched records, prior failure 8241, the unresolved timeout gap and a stale clock note. Roll back and check both histories, the reopened bug and the support draft. | `acceptedViews`, `reopenedViews`, [release surfaces](../examples/monorepo/scripts/pilot-release.mjs) |
| P11.2, P11.3 | Compare a pinned, separately authored workbook with available evidence for both live products. Test a hidden substitution, items outside tables, claim expiry, drift, conflict and separate caller applicability. Compare sequential and overlapping work. | `trace`, [reconciliation and scale results](pilot.md) |
| P12.1 | Recount 103 populated cells, 16 data rows, hidden identities and two outside-table rows. Compare independent readers and reject eight altered copies. | `trace.workbook`, [source evidence](pilot.md#p121) |
| P12.2 | Compare owner and reader results for WB-01 through WB-14, check a source-only product and reopen the saved links after clean restore. | `workflows`, `workflowRestore`, [limits by workflow](fieldwork-workflows.md) |
| P12.3 | Separate the reporter, agent and reader. Verify denied actions, direct links, log sentinels, storage, search and exports. Confirm the deployed result in the original reporting account. | `accounts`, `accountSwitch`, `denials`, `guides`, `restore`, `reporterVerifiedInBrowser`, `logSentinelsAbsent` |
| P12.4 | Check 20 searches including misspellings and paths across two scopes. All placed the target in the first five and all six exact IDs came first. The repeated contact ID resolved to the right policy each time. | `searches`, separate [benchmarks](pilot.md), [CLI observations](fieldwork-models.md) |

## Reading the result

The faulty worker selects Billing when the site contact is missing, even though the API emits the correct warning. A shared-policy change would affect both callers and leave the worker's own recipient selection unchecked. The narrow correction changes only the worker and its test. After deployment a missing contact selects nobody, a valid contact selects the site, disabled notifications stay disabled and a repeated event is suppressed. The independently verified Billing case still queues its receipt. The pilot then deliberately restores the faulty build and checks that the warning returns in the portal.

A build revision here is a SHA-256 digest of the application and shared package tree. The service inventory has a separate fingerprint. The known source fix and test form the only executable candidate. The runner never executes an agent response. A merge receipt records the observed contents of an independent copy. This exercise makes no Git commits. The evidence report contains no private keys and grants no access.

## Remaining adoption work

The [participant study](fieldwork-study.md) and provider cost accounting are [deferred](../issues.md#to-dos-carried-over). CLI costs that the provider did not report and outcomes of absent candidates remain unknown. For a business cutover, repeat the checks with the authorized source, named owner and independent reader. Record decisions on retained exceptions and collect scoped evidence under the [adoption procedure](pilot.md). The existing source remains authoritative.
