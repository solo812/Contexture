# Embed Contexture in a web application

[Product vision](product-vision.md) · [Build roadmap](../initial-build-md.md) · [Assessment contract](../plugins/contexture/skills/contexture/references/assessment.md)

## From inspection to an incident

The [development adapter](../plugins/contexture/skills/setup/inspection.md) now pairs its script with a hashed map. Add an optional actor-specific decimal comparison and branch trace. **Report & investigate** opens the private [review inbox](cases-delivery.md) with scope, record and placement. The host keeps live input values local. The map must be refreshed separately after source changes.

[P06](../contexture_redesign.md#p06) extends the local integration with placement-specific explanations and an optional local boundary warning. Compare eligible values inside the host. Send only approved context references, never the entered value or raw message. A static trace cannot identify a particular runtime delivery. Label the difference and retain the host's normal behavior if no service is available.

[P07](../contexture_redesign.md#p07) binds sanitized reports to the authorized placement, caller and snapshot. On return in [P10](../contexture_redesign.md#p10), verify the environment and original placement again. The [visit blade](../design/atlas/snapshot/screens/01-visit.png) shows the intended experience. Real customer help remains subject to the separate publication rules.

## Current local integration

Choose **Enable** in [plugin setup](../plugins/contexture/skills/setup/SKILL.md) for source analysis and the development build adapter. The [integration procedure](../plugins/contexture/skills/setup/inspection.md) covers host markers, generating the approved map, preserving the host pin and verifying the result. The [developer guide](../contexture-developer-guide.md#optional-host-integration) describes build options and switches. The build derives other usages by matching the component key across reviewed placements. The hover icon anchors to the upper right and moves just outside compact actions.

### Manual embedding

Serve [the classic script](../plugins/contexture/skills/setup/inspector/contexture-blade.js), [its SVG](../plugins/contexture/skills/setup/inspector/contexture-inspect.svg) and [host CSS](../plugins/contexture/skills/setup/inspector/contexture.css) beside it, and an approved JSON map from the application's development server. Copy only those assets. Do not expose a repository root. Use a development template condition or an equivalent local adapter. The application can use any backend. No React installation or API credentials are required in the host.

```html
<script defer src="/dev/contexture-blade.js" data-ctx-style="host"
  data-ctx-portal="http://127.0.0.1:4780"
  data-ctx-origins="http://localhost:5014"
  data-ctx-repo="example" data-ctx-worktree="main" data-ctx-product="bookings"
  data-ctx-map="/dev/contexture-map.json"></script>

<button data-ctx-placement="profile">My Profile</button>
```

Replace the origin and all three workspace keys with the values for your attachment. The working copy key can change after a move. The origins attribute takes space-separated exact loopback origins. Scheme, host and port must match. The map is same-origin and fetched without credentials. No allowlisted origin means no map request. A matching origin alone cannot display a record. The current path must have a unique best route match. A wildcard is deliberate permission for the matching subtree. Use narrow patterns. The allowlist is a display filter. Anything in the JSON file can be read by the host.

```json
{
  "routes": {
    "/account/:id": [
      {"kind":"operation","id":"operation:open-profile","title":"Open My Profile"},
      {"placement":"profile","kind":"feature","id":"feature:user-profile",
       "title":"My Profile","note":"See saved listings, payments and reservations."},
      {"placement":"profile","kind":"business-rule","id":"business-rule:profile-requires-sign-in",
       "title":"Who can open My Profile?","note":"Guests go to sign-in.",
       "steps":["Select My Profile","Check sign-in","Open the profile or go to sign-in"],
       "coverage":[{"level":"Unit","assertion":"A guest sees the login page."}],
       "gap":"Returning to the requested address is unverified."}
    ]
  }
}
```

- Without a placement, entries belong to the page button. For component help the nearest marked element selects **only** matching entries. Explicitly include each applicable rule, operation and agent reference. Use separate keys for alternative states. Inline DOM titles and IDs cannot inject arbitrary records.
- Hover to reveal the icon, then select it. Focus a marked control and press Alt + Shift + C for keyboard access. Escape closes the panel. The control's own click still belongs to the application. The separate page icon opens page-level context and browser timings.
- Use `data-ctx-route-source="hash"` for hash routes. Paths ignore query values. Dispatch `window.dispatchEvent(new Event('contexture:navigate'))` after client-side route changes when the browser does not emit navigation events. Call `ContextureBlade.teardown()` when disabling the integration. Reinitialize with the new map when changing workspaces.
- **Request a change** copies a scoped request for [the change workflow](../plugins/contexture/skills/contexture/references/assessment.md#contexture-change). Nothing is persisted by copying. **Open in product guide** links to the selected record. Owners edit there. Authorized readers can review code, tests and diagrams there. Keep private content and credentials out of the host.
- The **Test coverage** count is the number of supplied written cases. Each case has a level, assertion and optional result label. Use **Run unknown** unless an observed result has a revision and run reference. Unavailable evidence is distinct from zero tested cases. See [test measures](test-coverage-plan.md).
- The map describes this particular build. After source or handbook changes, reassess placements and regenerate the reviewed fields. Editing the private record does not change this static file.

Try the inspector in the [Fieldwork Compose example](owner-workflow.md#local-example). Focus **Save visit** in Dispatch or **Record payment** in Billing. Both controls use the same `delivery` placement within different product maps. In Dispatch, focus the result to follow the `sent-confirmation` placement through the event to the worker. The inspector labels this route as reconstructed. Use the [Fieldwork pilot](fieldwork-pilot.md) for observed delivery decisions and network checks. Compare the [host server](../examples/monorepo/scripts/app.mjs), [Dispatch control](../examples/monorepo/apps/dispatch/Features/Visits/ui/index.html) and [Billing control](../examples/monorepo/apps/billing/Features/Receipts/ui/index.html). The controller projects only selected fields for the active product. The **Report & investigate** link passes scope and selection to the authenticated portal. Submitting a case is a separate action there.

The [inspector fixture](../tests/fixtures/inspector/index.html) illustrates adjacent JSON comments. Static comments support discovery. At runtime the script uses placement attributes and the reviewed map. Where markup cannot be changed, a host adapter can assign stable attributes at render time.

## Planned authenticated integration

The current loader uses a closed shadow root for style isolation. A browser extension, server-registered pairing, a private embedded editor and an isolated Contexture-origin frame remain planned. Keep the standalone link available where framing is blocked. The following requirements apply to that future implementation.

### Pairing and browser boundary

1. An owner registers the exact host scheme, host and port and pairs it with a selected local app instance and worktree. Set `frame-ancestors` for that allowlisted origin on the embed page only. Document host `script-src` and `frame-src` for the selected Contexture origin, plus any documented loader module CORS allowance. Scope CORS to allowed module asset fetches. The iframe calls Contexture API in its own origin.
2. If an iframe cannot use an established session, pair through a user-initiated top-level Contexture page. Bind one-time approval to a per-frame challenge generated in the frame, registered host origin, app instance and a short TTL. Return pairing completion to the waiting Contexture frame via same-origin exchange or polling. Keep short-lived scoped credentials in the frame, including when third-party cookies are blocked. The host script receives only public configuration and UI control messages.
3. Validate exact origin and window for the initial message handshake. Use a dedicated MessageChannel with versioned message shapes for route, selection, resize and lifecycle. Treat route and selection input as untrusted. Keep source, diagnostic payloads and credentials in the frame. Full-tab links carry scope/selection and resolve under a normal top-level session. Revoke pairing and provide visible expired/reconnect states.
4. Use matching local HTTPS with trusted dev certificates when the browser or host policy requires it. Also support an extension side panel or standalone portal link where CSP, workspace/browser isolation, remote previews, or local network policy prevent direct framing. Verify actual browser behavior during integration. Never weaken a consuming app's production CSP for Contexture.

### Future picker and controls

Open **Inspect this screen**, show the matched screen and revision, then list component, nested placement, action, endpoint and implementation. Enter temporary picker mode with highlight and left-click selection. Escape restores host behavior and focus. Resolve nearest mapped ancestor and explain remaining coverage if the selected element is unmapped. Display direct/inherited rules, docs, code, tests, history, trace and diagnostics where available. Show mismatch if the running build cannot be associated with indexed source. A full-tab link restores page, placement, product, worktree and selected panel.

### Additional release checks

Run plain HTML, server-rendered fixture and SPA tests with/without attributes. Verify browser Back/Forward, instance reuse, pinning, listener cleanup, stale async response handling, disabled service, unauthorized origin and blocked cookies/CSP. Exercise approved HTTPS configurations on the designated browser. Inspect the real Control Center when available. Tests assert normal consuming-app builds and deployments contain no local loader, assets, routes, telemetry configuration or startup relationship. [Blade requirements](../contexture_redesign.md#p06)


### Inspect the selected path

An authored `boundary.paths` pair supplies the two path keys for an operation or feature. On a valid amount and matching actor, the inspector selects the implemented branch. **Inspect this path** opens the scoped Product explorer to inspect uses, evidence and source. Each written check may set `branch` to `yes`, `no` or `always`. Invalid input and role changes remove the branch link and conditional checks. The report uses the placement only. See the [inspector contract](../plugins/contexture/skills/setup/inspection.md#compare-a-local-boundary).
