# Fieldwork

Fieldwork is a small monorepo with two web apps, a shared notification policy and a [handbook generated with Contexture](contexture/manifest.json). The products deliberately use the same rule ID, `business-rule:contact`. The caller determines which contact matters.

| Product | Entry point | Default result |
|---|---|---|
| [Dispatch](http://127.0.0.1:24880/dispatch) | [Save visit](apps/dispatch/Features/Visits/api/save.mjs) | The visit is saved. A missing site contact produces a warning and no confirmation. |
| [Billing](http://127.0.0.1:24880/billing) | [Record payment](apps/billing/Features/Receipts/api/send.mjs) | A verified billing contact receives the queued receipt, even without a site contact. |

Both call the [same policy](packages/notifications/Features/Delivery/policy.mjs). These are synthetic decisions. There is no payment processor, database of orders or email sender.

## Run the whole example

Use Docker with BuildKit and Compose v2+. To try the demo separately from your application, start in a directory where you keep projects. Skip this block if you are already in `examples/monorepo`.

```sh
git clone https://github.com/solo812/Contexture.git
cd Contexture/examples/monorepo
```

Start the sample and verify both products. The first build needs registry access.

```sh
docker compose up --build --wait
docker compose logs prepare
docker compose exec -T contexture node /verify.mjs
```

The one-shot **prepare** service runs the packaged plugin's apply, trace reconciliation and read-only inspection in an isolated Git checkout. Expect it to exit successfully. An unchanged sample reports two products, zero changes and empty review lists. The other two services stay running. The verifier checks that separate reader and reporter accounts can see only Dispatch. It also checks three paths, current source spans, the traced handler and the expected recipient independently for each product.

1. Open [Dispatch](http://127.0.0.1:24880/dispatch) using the literal loopback address. Save the visit. Check **Site contact available** and save again. Select **Repeat event** to check duplicate suppression. Turn notifications off and save to test the third policy outcome. Focus the result and press **Alt + Shift + C** for the reconstructed event and worker path. A new save uses a fresh event. The worker remembers up to 1,000 delivered IDs in memory until restart.
2. Open [Billing](http://127.0.0.1:24880/billing) with its defaults. Record the payment. Remove the verified contact and try again.
3. Focus the action and press **Alt + Shift + C** or hover and select its icon. Review the rule, trace and test. Escape returns focus. **Open in product guide** takes you to the private record. The link below the form opens the record’s Implementation part.
4. Open the [portal](http://127.0.0.1:24881/) and choose Dispatch or Billing. The browser opens as owner. Keep the service on loopback. The pilot uses separate API credentials to exercise scoped roles.

The example has no model profiles, provider keys, scheduled jobs or live runner. Written tests remain unobserved until a trusted runner submits evidence. See the [developer guide](../../contexture-developer-guide.md#run-an-agent-task) for configuring an authorized service.

## Follow a report

Open the inspector on the action, select **Report & investigate**. Check that the placement is `delivery` and that the selected decision is for this product's recipient. Submit a synthetic report. Choose **Trace the record** and then Back to return to the same case. Reopening the report form shows matching cases. This writes only to private sample state. It sends no email or provider request.

## Run the live pilot

Use a local Docker daemon, Compose v2+ with BuildKit, Git, `diff`, Node 22.14 or newer, Python 3.9 or newer, Chrome and Playwright. Set `CONTEXTURE_PLAYWRIGHT_MODULE` to the absolute Playwright module path if it is installed outside this checkout. From this folder run

```sh
node scripts/pilot.mjs
```

A fresh Compose project uses random ports and nine temporary credentials. It checks a separately authored Excel source, 20 searches, [14 owner and reader journeys](../../docs/fieldwork-workflows.md) and the same links after restoration. The [pilot](scripts/pilot.mjs) runs browser and API checks, injects a worker defect into an isolated copy, tests an exact two-file patch, exercises a failed merge, releases the fix to the sample, then rolls it back. It restores the private journal and handbook into empty volumes before continuing. It leaves the normal example project untouched. Expect progress on standard error and a JSON report on standard output. See [verification and recovery](../../docs/fieldwork-pilot.md) for the evidence and limits of this exercise.

### Compare background tasks and prepare human sessions

The Compose pilot runs without model calls. With a local release build, `node scripts/pilot-models.mjs --verify` replays six saved Claude and Codex tasks through a private native service. The [CLI comparison](../../docs/fieldwork-models.md) explains opt-in live runs, model configuration and possible charges. The [study worksheet](../../docs/fieldwork-study.md) prepares 35 blank participant rows and a fresh Fieldwork snapshot. Both guides give commands from the software checkout root.

## Inspect or regenerate the sample

With Git and Node 22.14 or newer, these commands work from this directory without Docker.

```sh
node --test apps/*/Features/*/tests/*.test.mjs
node scripts/prepare.mjs
node scripts/prepare.mjs --generate /tmp/fieldwork-handbook-review
```

The first command runs the unit and worker tests. The second copies the application and existing handbook into a temporary directory, runs the same plugin and removes the copy. The last command requires a new output path. It builds fresh indexes, writes the authored [sample records](scripts/products.mjs) with their source excerpts, claims and submits the backend traces and inspects the result. Compare the output with [contexture](contexture/). Expect new timestamps and trace identities. Review any source or policy changes before replacing records. An index refresh alone cannot verify edited wording or remap an assertion.

## Data, restart and cleanup

The project binds only to loopback. For a port conflict export `FIELDWORK_APP_PORT` and `FIELDWORK_PORT` to two free ports before starting and use them in the URLs above. Run `docker compose ps -a` and `docker compose logs prepare contexture app` for startup failures. A stale source result requires checking the source, recorded excerpts and trace together.

Application and plugin mounts are read-only. The first run copies the checked-in handbook into a named volume. Later runs refresh that copy and retain edits. Private history and keys have separate volumes. Stop with `docker compose down` and rerun the startup commands to resume. To discard **all** sample edits, history and credentials and seed again from this checkout, run `docker compose down --volumes` from this directory before restarting. This project does not install a desktop client plugin or change a consuming application.
