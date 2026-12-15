# Page diagnostics and traces plan

**Current page evidence.** The local inspector displays navigation duration and recent same-origin request timings at page level. A request appearing during a visit cannot establish which control caused it. A worker completion or server error needs an explicit correlation. Handle missing telemetry as unavailable and omit raw URLs, bodies and customer identifiers.

[Build roadmap](../initial-build-md.md) · Phase 4 · [Host embedding](host-embedding-plan.md)

The [current service](../src/api.rs) also supports authenticated `GET /telemetry?id=…` under the workspace prefix. With `CONTEXTURE_VICTORIALOGS_URL` configured and `CONTEXTURE_TELEMETRY_SCOPE` equal to the exact `repo/worktree/product`, it queries up to 50 events from the last 15 minutes. Only time, HTTP status, duration and rule key are projected. Keep the source restricted to approved metadata. An unconfigured source or different scope returns a disconnected state. Failed reads report unavailable. An empty result cannot establish success.

The [case journal](cases-delivery.md) records separately submitted release observations. A page timing, local comparison or form submission supplies no evidence of background delivery. The correlated visit and diagnostics model below remains a target.

## Inputs and data contract

| Signal | Capture and read behavior |
|---|---|
| Hard navigation | Read browser navigation entry timing for the current opted-in visit. Store timing definition, duration, capture source, normalized screen and app instance. |
| SPA timing | Record transition start and end only with an explicit reliable screen-ready signal. Show unavailable for missing completion and separate the metric from hard navigation. |
| API | Capture method, normalized route template, status, elapsed browser duration and optional request/action identifier. Add correlated server duration as a separate measurement. |
| Existing trace and error log | Discover actual local logs and trace conventions. Consume structured redacted metadata with bounded correlation. Prefer exact trace/request joins. Route/time-only findings appear as related activity. Reuse real event ID for dedupe where available. |
| Browser errors | During an inspection capture bounded safe fingerprints or explicitly allowed messages for runtime errors and unhandled rejections. Label them as browser observations. |
| Historical | Optional read-only VictoriaLogs adapter after verifying schema and environment, with bounded selectors and periods. Add separate adapter for metrics/traces if timing fields are held there. Aggregate consistent durations only, with measurement definition and sample count. |

Use `app_instance → visit → request → span` plus error links and an independent graph mapping. Label index/runtime revision mismatch or unknown. Keep declared checks and observed spans distinct. Pending queued work ends only when a linked consumer observes completion. Show missing instrumentation, no events, source unavailable and correlation quality independently.

## Controls and protections

Start/stop inspection and clear the bounded local view on the configured local app instance. Scope events with a paired inspection credential and time window. Drop payloads, headers, tokens, personal data, raw query strings and customer records before ingest/display. Validate source and event schema, use per-session bounds, redact fingerprints/log previews and query historical adapters on demand. Keep external credentials in the service. No remote mutation or generic replay is needed. If a future named local test or worker control is scoped, validate allowed targets explicitly.

In the blade and portal, show selected screen, environment, source, normalized route, range and current visit. Select a request to see browser vs server durations and errors. Offer a read-only MCP summary when enabled using the same pull scope and redaction. Render clean, missing and noisy fixtures with stage-specific timing and event labels.

## Completion checks

Run one real local page load and API request on the same visit. Tie a controlled local error to that request or label fixture evidence. Test clean/disabled/unavailable sources, exact and weak matches, overlapping requests and app instances, browser/server aggregation boundaries, redaction, retention and adapter timeouts. Demonstrate queued and inline evidence independently, with a fixture for an unsupported worker path. [Diagnostic requirements, CTX-053–058 and 081](acceptance-catalog.md)

The local record diagnostics view can query a configured VictoriaLogs origin using `CONTEXTURE_VICTORIALOGS_URL` and an exact `CONTEXTURE_TELEMETRY_SCOPE=repo/worktree/product`. The source must supply contexture_product, contexture_worktree and contexture_record fields. The adapter reads up to 50 matching events from the last 15 minutes and returns time, numeric HTTP status and duration, and a rule key when present. Configuration is optional. [VictoriaLogs query API](https://docs.victoriametrics.com/victorialogs/querying/)
