# Contoso Air source fixture

The [Fieldwork monorepo](../examples/monorepo/README.md) is the runnable Contexture example. These records reference the [Contoso Air checkout](https://github.com/Azure-Samples/contoso-air-refresh) pinned to `b9add8e2b942807f6c71856b7db9a344d4bead8f`. The sample uses a Vite/React frontend and an Express backend. No upstream checkout is needed to inspect the recorded inputs.

Use the [catalog](contoso-catalog.md) for the typed graph. Three proposal examples are stored under `tests/fixtures/contoso-air/` for the [search operation](../tests/fixtures/contoso-air/search-flights.json), [endpoint](../tests/fixtures/contoso-air/flight-search-api.json) and [airport rule](../tests/fixtures/contoso-air/require-two-airports-to-query.json). These fixtures illustrate the inventory and proposal review flow. For a current, authorized host use [Git onboarding](onboarding.md#attach-a-consuming-app).

## Flight search documentation evidence

| Record key | What the sample does | Local source |
|---|---|---|
| `search-flights` | The home search form sends flight criteria to the results page in the URL. Results load airport metadata, request demo flights when both airport codes are present, and render flight cards. | [Routes](https://github.com/Azure-Samples/contoso-air-refresh/blob/b9add8e2b942807f6c71856b7db9a344d4bead8f/frontend/src/main.jsx#L8), [home submission](https://github.com/Azure-Samples/contoso-air-refresh/blob/b9add8e2b942807f6c71856b7db9a344d4bead8f/frontend/src/App.jsx#L124), [load results](https://github.com/Azure-Samples/contoso-air-refresh/blob/b9add8e2b942807f6c71856b7db9a344d4bead8f/frontend/src/components/SearchResults.jsx#L28), [render cards](https://github.com/Azure-Samples/contoso-air-refresh/blob/b9add8e2b942807f6c71856b7db9a344d4bead8f/frontend/src/components/SearchResults.jsx#L120) |
| `require-two-airports-to-query` | The results page sends a flight search request only when both airport codes are present. Its empty results view appears if no results were loaded. This check is in the browser. The Express handler passes its body to the service. | [Results condition](https://github.com/Azure-Samples/contoso-air-refresh/blob/b9add8e2b942807f6c71856b7db9a344d4bead8f/frontend/src/components/SearchResults.jsx#L45), [empty view](https://github.com/Azure-Samples/contoso-air-refresh/blob/b9add8e2b942807f6c71856b7db9a344d4bead8f/frontend/src/components/SearchResults.jsx#L120), [API handler](https://github.com/Azure-Samples/contoso-air-refresh/blob/b9add8e2b942807f6c71856b7db9a344d4bead8f/backend/src/routes/flightRoutes.js#L11) |
| `flight-search-api` | `POST /api/flights/search` returns a copy of the bundled demo itineraries with the requested airport codes applied to the flight and each segment. The implementation reads its JSON data at startup and creates no booking or database records. Other criteria reach the API without affecting the returned itineraries. | [Express mounting](https://github.com/Azure-Samples/contoso-air-refresh/blob/b9add8e2b942807f6c71856b7db9a344d4bead8f/backend/src/index.js#L26), [browser request](https://github.com/Azure-Samples/contoso-air-refresh/blob/b9add8e2b942807f6c71856b7db9a344d4bead8f/frontend/src/services/flightService.js#L16), [route handler](https://github.com/Azure-Samples/contoso-air-refresh/blob/b9add8e2b942807f6c71856b7db9a344d4bead8f/backend/src/routes/flightRoutes.js#L11), [file load and transformation](https://github.com/Azure-Samples/contoso-air-refresh/blob/b9add8e2b942807f6c71856b7db9a344d4bead8f/backend/src/services/flightService.js#L8) |
| `flight-detail-api` | `GET /api/flights/:id` looks up an original fixture by its ID. It returns HTTP 404 for an unknown ID. | [Detail endpoint](https://github.com/Azure-Samples/contoso-air-refresh/blob/b9add8e2b942807f6c71856b7db9a344d4bead8f/backend/src/routes/flightRoutes.js#L27), [fixture lookup](https://github.com/Azure-Samples/contoso-air-refresh/blob/b9add8e2b942807f6c71856b7db9a344d4bead8f/backend/src/services/flightService.js#L50) |

The upstream package manifests expose build, lint or dev commands. There are no test scripts or checked-in test suites in this sample commit. The recommendation module has unfinished handlers in this branch. Flight search uses bundled data and needs no Azure credentials. [Recommendation service](https://github.com/Azure-Samples/contoso-air-refresh/blob/b9add8e2b942807f6c71856b7db9a344d4bead8f/backend/src/services/recommendationService.js#L54)

## Observed against the running sample

Built the frontend with the upstream lockfile and served that production build from the sample's Express process over loopback. Chrome submitted a JFK to LHR search for two passengers in Business. The sample returned HTTP 200 and rendered eight flight cards at `/search-results`. Changing the dates, passenger count and class returned the same demo itineraries. Opening results with only a departure airport showed **No flights found** and sent no flight search request. The detail endpoint returned 200 for fixture ID `0` and 404 for an unknown ID. The browser reported no uncaught client exceptions. The run used bundled fixture data.

## Catalog checks

The [operation catalog](contoso-catalog.md) contains 26 records and 48 typed relationships, including four business operations. Check the stable keys against the proposal files. Keep local source evidence separate from publication approval and production availability.

## Run the sample independently

This optional upstream-only reproduction assumes a separate authorized checkout at `$HOME/Code/contoso-air` on the pinned commit. The local URL is [Contoso Air on loopback](http://127.0.0.1:24791). To reproduce the sample behavior, use Node.js 22 and run the following after freeing port 24791. Express serves the built frontend and API from one origin. A startup shim binds Express to loopback without changing the upstream source.

```sh
npm ci --prefix $HOME/Code/contoso-air/frontend --ignore-scripts
npm ci --prefix $HOME/Code/contoso-air/backend --ignore-scripts
VITE_API_URL=/api npm run build --prefix $HOME/Code/contoso-air/frontend

sample_checkout="$HOME/Code/contoso-air"
sample_runtime="$(mktemp -d /tmp/contexture-contoso-runtime.XXXXXX)"
ln -s "$sample_checkout/frontend/dist" "$sample_runtime/public"
(
  cd "$sample_runtime" || exit
  env -i PATH="$PATH" PORT=24791 SAMPLE_CHECKOUT="$sample_checkout" node --input-type=module <<'JS'
import { Server } from 'node:net';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const listen = Server.prototype.listen;
Server.prototype.listen = function (port, callback) {
  return listen.call(this, Number(port), '127.0.0.1', callback);
};

await import(pathToFileURL(join(process.env.SAMPLE_CHECKOUT, 'backend/src/index.js')).href);
JS
)
```

Press Ctrl+C in that terminal to stop the process. Check availability with `curl -fsS http://127.0.0.1:24791/api/healthz`. The sample startup shell passes no Azure credentials.
