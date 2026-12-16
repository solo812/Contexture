# Product explorer and operation reader

Open **Product explorer** on the Git-backed JSON service. Choose a product if the server lists several. A scoped private link opens the requested record directly. Pick an operation or feature. Use **Search everything** or press ⌘/Ctrl+K or / to search across the selected product. Select a result or press Enter to see all matches. The current directory also has its own search. Exact keys and titles precede aliases, other field matches and close spellings. Clear an individual filter to widen the results. A direct link must include all three workspace keys from `GET /api/v1/workspaces`.

The following examples use the disposable workspace in [the explorer fixture](../tests/explorer-fixture.mjs).

- `#atlas?repo=sample&worktree=local&product=commerce&section=operations&id=operation%3Arefund&path=held&step=3` opens the approval check for a held refund. Steps in Atlas links are numbered from one.
- `#atlas?repo=sample&worktree=local&product=scale&section=features&f=component%3Dcomponent%3Apart0` compares the callers of the notification policy. Choose a result or a risk, open a caller and use Back to return.
- `#guide?repo=sample&worktree=local&product=commerce&section=operations&id=operation%3Arefund` opens the operation in **Product guide**. Use the handbook to inspect captured revisions and export the visible records.

## Interpret a path

Select **Overview**, **Business rules**, **Implementation**, **Tests**, **Work & notes**, **Documents** or **History**. Reading perspectives select a starting tab or expose a scoped JSON view. They grant no permissions. Choose an execution path and compare Map, List and Mermaid. Mermaid offers a flowchart, an ordered step sequence and its generated source. Open a step with Enter to inspect its linked rules, overlapping source spans and captured excerpt. Use Previous, Next step or Escape to return. The diagram and excerpt downloads contain internal information. Store them only in authorized locations.

**View impact** appears only on a branch with an explicitly bound current comparison. It shows amounts just below, at and just above the recorded and proposed limits. Compare the authored decision with the captured operator, try another limit, and switch to the exempt actor when configured. A mismatch at equality differs from a proposed change in policy. The table makes no edits, approvals or service calls. Check other uses of the span separately. An authored status such as “Approved” is a label. Consult the owner's actual decision before relying on it.

The Tests panel counts the full set of accessible outcomes. The detail response carries up to 100 rows, placing failures and conflicts first, then stale and missing evidence. Open **Test cases** for the [criterion-level evidence](studio-delivery.md#record-assertion-evidence). A path reconstructed from source does not establish a runtime event. A matching indexed digest marks a source span current. A mismatch marks it stale. Missing digests, files or lines remain unverified. A step with no matching span or disagreeing overlapping spans stays untraced. Freshness compares a supplied digest to the inventory. It cannot independently establish the contents of the source file. Refresh the underlying Git inventory and recapture changed evidence before relying on it. Authored status and risk labels are distinct from the criterion outcomes read from the test service. A risk label is not a run receipt.

## Scope, storage and access

The explorer reads current `contexture/1` records. It computes direct links, reverse links and applicable area or product references on each locked read. The request uses the authenticated owner or agent role. Records marked `Access` or `Source access` equal to `owner` are excluded from agent results. Unknown and restricted records give the same missing-record response. Retired and deleted records remain in the Studio archive.

Use **Save view** near the filters or **Save current position** at the foot of a page, then **Restore saved view** in navigation. The stored view includes the directory, query, filters, page cursor and scroll offset. A changed snapshot can invalidate the saved page. Return to the first page and save again. Personal pins and one saved filter view are encrypted with Web Crypto in this browser's local storage, scoped to this browser profile and workspace. The key lives in the same browser storage. Preferences from former sign-in sessions cannot be restored. **Pinned → Clear pins and saved view** removes the saved preferences for the selected product. Clearing this site's storage removes all local copies. If local storage is unavailable, preferences last only in memory. Search text and filters appear in the URL fragment. Keep sensitive details out of searches and shared links.

## Read contract

Send an authenticated `POST /api/v1/workspaces/{repo}/{worktree}/{product}/context/explore`. The following JSON body searches feature titles for the dispatcher role.

```json
{"section":"features","q":"schedule","filters":{"actor":"Dispatcher"}}
```

Use `features`, `operations`, `rules`, `shared`, `work`, `search` or `pins`. A pinned list requires `pins` with up to 64 scoped IDs. The filters are `actor`, `area`, `component`, `expectation`, `risk`, `kind` and `linked`. Results include scope, access, revision, inventory fingerprint and a digest of the visible active snapshot. A list contains up to 12 cards and up to 100 options per facet. Pass the returned `list.next` or `list.prev` as `cursor` with the same criteria. A changed scope, permissions, query, inventory or snapshot invalidates that page. On a conflict start at the first page. For detail send `{"id":"operation:refund"}`. The detail includes previews of up to eight linked records per kind, 64 total. Use **All related** to paginate. Full evidence, authoring and task controls live in their respective scoped tools.

`Entry paths` and `Source excerpts` are JSON arrays encoded as strings. A path may add `condition` and `result` to its ID, title, route, placement and ordered steps. Each step may identify an implementation role, an async boundary, failure and linked rule IDs in addition to the captured path and line. The projection accepts up to 12 branches with 32 steps each, 48 excerpts and 4,096 characters per excerpt. It flags incomplete analysis and never reads an arbitrary path from a browser request.

For a threshold comparison add an optional `boundary` to a branch in `Entry paths`. The following is a template for [the refund fixture](../tests/explorer-fixture.mjs). Substitute the digest of the indexed file. The one-based step must cite the active linked business rule at the given version. The step's path and line must resolve to an unambiguous current span containing the specified comparison on that line.

```json
{"step":3,"digest":"REPLACE_WITH_FILE_SHA256","rule":"business-rule:threshold","version":1,"operand":"cents","decision":">","observed":">=","limit":50000,"unit":"$","actor":"Support agent","exempt":"Manager","matched":"Hold","otherwise":"Settle"}
```

The operator choices are `>` and `>=`. The limit uses integer hundredths from 1 through 99,999,999. A proposal uses at most two decimal places. An exempt actor always gets the alternative outcome. The source check looks for the literal comparison, such as `cents >= 50000`, in the mapped excerpt. It cannot infer arithmetic, exceptions or policy from arbitrary code. Missing mappings leave the authored risk visible without guessing a comparison. An invalid mapping flags incomplete analysis. The detail includes `outcome_counts` keyed by result state and a bounded `outcomes` preview.

A shared component is a native `component`, `symbol` or `shared-code` record linked to its features. To display a caller's distinct policy, that feature must also link to a business rule. Its optional `Shared expectations` string can encode a map like the following.

```json
{"component:part0":{"group":"Billing contact","rule":"business-rule:F144-007"}}
```

A missing or inaccessible rule leaves the expectation unknown. This is a mapping of known uses. It cannot enumerate dynamic callers or infer every shared policy. Choose **Investigate** for a missing mapping.

## Verification

Run `cargo build --locked` and `npm run build --prefix web`, then `node --test tests/explorer.test.mjs`. Set `CONTEXTURE_TEST_BIN` to the optimized binary when measuring release throughput. The browser test runs only when `CONTEXTURE_PLAYWRIGHT_MODULE` names the installed Playwright module. It uses Chrome or `CONTEXTURE_CHROMIUM`. An optional `CONTEXTURE_CAPTURE_DIR` receives `explorer-desktop.png`, `explorer-phone.png` `explorer-features.png` and `explorer-impact-phone.png`. The fixture makes temporary synthetic products using native record envelopes. It does not use a consuming checkout or credentials from the environment.

| Check | Evidence in the fixture |
|---|---|
| P01.1 | Two products reuse one operation ID. Verify denied scope and credentials, restricted source, authenticated reload and the scoped handbook link. |
| P01.2 | Compare a recorded rule with equality at $500 and a hypothetical $750 threshold. Check manager exemption, ambiguous spans, wrong versions, changed digests and a failed outcome beyond the first hundred. |
| P01.3 | Inspect a step with the keyboard, return with Escape, follow overlapping source references and change one inventory digest. |
| P01.4 | Check Mermaid, forced renderer failure with readable text steps, zoom, list, captured text downloads, literal hostile labels, Back and layout widths of 1440 and 390 pixels. |
| P02.1 | Build 300 features, 3,300 rules, 15 areas and seven components. Pin, save a nonzero scroll position, reload, switch products and restore the filtered view. |
| P02.2 | Check exact key, title, filename, route, typo, result ordering and stale page rejection. Recover from an empty list by clearing one facet. |
| P02.3 | Compare all 52 expected caller IDs, preserve different requirements, narrow to billing risk, open the counterexample and return. |
| P02.4 | Check list bounds, source exclusion and switching perspectives. Open an owner-only link from an agent session with forged role parameters. |

The initial debug run on macOS arm64, Apple M5 Pro preceded the added comparison and authorization checks. The `SV-011` response was 861 bytes. The first search took 334 ms. Five further searches took 325, 328, 336, 322 and 327 ms. Each read rebuilt the index. This local development build exceeded the proposed 300 ms warm target. The pilot still needs measured human use, assistive technology, adversarial access checks and a larger performance sample on an optimized build.

## Release measurements

On 13 December 2026, [the scale fixture](../tests/explorer-fixture.mjs) ran on macOS arm64, Apple M5 Pro, against the uncommitted release build based on `7e3e9d8`. Use `cargo build --locked --release` and `CONTEXTURE_TEST_BIN=target/release/contexture node --test tests/explorer.test.mjs` with the browser setup above. The test records elapsed request time including local transport, index reconstruction and response decoding. Response size is the UTF-8 byte length of reserialized JSON. These are synthetic service measurements.

The first SV-011 query took 144 ms and returned 861 bytes. Five repeats took 121, 101, 112, 123 and 104 ms. Twenty separate exact, alias, typo, route and source queries all returned the intended record in the first five, with every exact ID first. The table uses nearest-rank percentiles.

| Request | Trials | p50 ms | p95 ms | p50 bytes | p95 bytes |
|---|---:|---:|---:|---:|---:|
| Warm search | 20 | 98 | 137 | 1,146 | 5,456 |
| Feature detail | 10 | 91 | 128 | 5,002 | 5,112 |
| Shared callers, first page | 10 | 99 | 119 | 8,971 | 8,971 |

The proposed local search and detail targets held on this run. Response sizes can change as detail fields evolve. Browser reflow at 720 × 480 does not verify 200% browser zoom or assistive technology. Repeat on pilot hardware with the additional workloads and independent readers in the [study plan](../contexture_redesign.md#usability-and-scale-study).
