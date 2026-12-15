# Product test inventory, evidence, and gaps plan

See the [owner workflow](owner-workflow.md#engineering-evidence-and-downloads) for turning an uncovered assertion into a scoped request.

**Current inspector.** Show only the written assertions supplied for this placement, separated by Unit, Integration and UI. Keep unknown execution explicit. The [Fieldwork inspector](owner-workflow.md#local-example) supplies a recipient assertion for each product with unknown execution. In the [profile fixture](../tests/fixtures/inspector/index.html), three stub-user checks still leave return-address behavior open. A file inventory, a reported tally or a proof of a different predicate cannot close that gap. Only show a percentage when its applicable denominator is known.

[Build roadmap](../initial-build-md.md) · Phase 4 · [Testing Contexture itself](verification-plan.md)

## Prove each effect separately

The [Studio run contract](studio-delivery.md#record-assertion-evidence) accepts criterion observations using a scoped runner credential. [Candidate replay](cases-delivery.md) records a separate suite and exact diff digest. Approval and merge never promote the observations to Studio proof.

[P04](../contexture_redesign.md#p04) uses the [failed scenario](../design/atlas/snapshot/screens/criteria.png) as a minimum counterexample. One test proves persistence, fails to suppress an email and never checks the warning. Show those three states together. A run cannot satisfy a criterion without a matching assertion, relevant revision and compatible inputs. Display assertion reach and proven outcomes with separate denominators.

[P09](../contexture_redesign.md#p09) adds replay. Preserve candidate and deployed runs independently. The shared change must fail both the warning and billing checks even though the original queue check passes. A changed suite invalidates technical acceptance. Retain the unrelated provider-timeout gap after release.

On the JSON service, coverage excludes drafts and archived tests. Bind each criterion to an active linked rule when a test covers several rules. Changing a reference, test or inventory can invalidate proof. In the [explorer](explorer-delivery.md#interpret-a-path), status counts include every visible outcome, even when its row falls outside the preview. The service accepts bounded reports, with work still required to verify a production runner and instrumented coverage.

## Planned data and adapters

- Model a versioned obligation as a stable expected behavior, scoped level, expected outcome, affected products, states/placements and evidence. Include positive, negative, boundary, permission, empty/loading/error/ready and retry/worker cases where applicable. Store explicit reviewer-approved exclusions with reason.
- Inventory actual supported runners before selecting FD adapters. Start with .NET discovery/TRX, Playwright reports, and Cobertura or LCOV and source maps where available. Ingest immutable, bounded report artifacts by producer run ID/hash. Retain logical test ID, parameterized variant ID, framework, level, source, ref, result and execution attempt. Re-ingest idempotently. Validate reports as data.
- Link tests to rules and obligations by reviewed maps or verified `ctx: verifies` and `ctx: covers` annotations. Keep unreviewed discoveries visible with incomplete evidence, and flag stale references after a move or obligation/state change. Mark run SHA/environment and capture time. Keep raw artifacts and test names out of customer projections.

## Target metrics and UI

| Measure | Calculation and presentation |
|---|---|
| Scenario coverage | Count distinct applicable obligations with reviewed mapping evidence divided by distinct applicable obligations per Unit, Integration or UI level. Show numerator and denominator, linked unique tests, gaps, and approved exclusions. Show no target defined or evidence unavailable when applicable. |
| Execution health | Show latest applicable run and passed, failed, retry/flaky, skipped and not-run counts. Include full run SHA, time and environment and display mismatch/staleness. A failed run can correspond to a reviewed scenario mapping. |
| Instrumented coverage | Sum covered distinct lines or branches over the matching instrumented executable identities for selected source and compatible revisions. Show artifact, methods, source mapping and instrumented subset. Report unmatched, generated, external or uninstrumented scope separately. Avoid averaging aggregate percentages and double-counting lines/branches shared by placements. |

Create Test coverage workspace plus Tests tabs for records and blade. Filter operation, feature, rule, screen, placement, UI state, entry path, source symbol, product, revision and level. Page scope includes resources, mapped backend calls and declared vs observed dependencies. Metric selection opens denominator and supporting evidence. The gaps list distinguishes uncovered, unverified, incomplete requirements, missing inventory and missing or stale runs. Draft a linked local work item or issue draft and attach the regression case when available. Expose equivalent bounded internal API and MCP summaries.

## Completion checks

Replay an artifact twice, exercise renamed and parameterized tests, verify scopes in both sidebar and portal, and exclude cross-SHA, uninstrumented or duplicated ranges. Demo a reviewed obligation, a known gap, stale/missing report, failing run and separate code coverage. Show a real warning/calendar path where verified plus labeled synthetic UI-state evidence for unverified states. No tests run through report import or lookup. [Test evidence requirements, CTX-080 and 116–129](acceptance-catalog.md)
