# Contoso Air catalog fixture

Use the [Fieldwork example](../examples/monorepo/README.md) for current setup and the two-product walkthrough. Use this fixture to inspect graph structure, source references and local verification evidence.

The [Contoso Air seed](../tests/fixtures/contoso-air.json) contains four business operations, five features, six business rules, two screens, four endpoints, and five local verification checks. It records 48 typed relationships and five ordered entry paths. Each operation starts with what the traveler or API caller is trying to achieve.

| Domain | Operation | Result |
|---|---|---|
| Flight planning | Search for a flight | Find demo itineraries for the requested airport pair. Start from the home page or refine an existing search on the results page. |
| Flight planning | Compare flight itineraries | Compare price, duration, airports, times, and flight numbers on the results cards. |
| Destination discovery | Browse featured destinations | See promoted cities and starting fares on the home page, or a clear empty or error state. |
| Flight information API | Look up a flight by reference | Retrieve the underlying demo itinerary by ID or receive a 404 for an unknown identifier. |

The seed describes commit `b9add8e2b942807f6c71856b7db9a344d4bead8f` of Contoso Air. The [Contoso Real Estate fixture](../tests/fixtures/contoso-real-estate.json) describes a different sample. The Air seed labels all entries **Local**, and every catalog record and relationship cites an indexed source path and line. Three proposal examples are in `tests/fixtures/contoso-air/`.

## Inspect the seed

Open [the JSON file](../tests/fixtures/contoso-air.json) to inspect **Search for a flight**, its two entry paths, **Airport picker** and **Flight search API**. Review publication only with the matching source inventory and an explicit owner decision. Keep that evidence separate from the Fieldwork scope. For an authorized catalog publication against a matching workspace, see [the current workflow](../contexture-developer-guide.md#install-in-a-new-host).

## Verification against the sample

- A browser opening a JFK-to-LHR search showed eight flight cards. With the arrival airport missing, it showed **No flights found** and sent no flight search request. [Results request guard](https://github.com/Azure-Samples/contoso-air-refresh/blob/b9add8e2b942807f6c71856b7db9a344d4bead8f/frontend/src/components/SearchResults.jsx#L45)
- A returned card showed its fare and segment flight number. Clicking **Select Flight** kept the results page open and issued no flight request. The sample does not connect this control to a reservation. [Flight card](https://github.com/Azure-Samples/contoso-air-refresh/blob/b9add8e2b942807f6c71856b7db9a344d4bead8f/frontend/src/components/FlightCard.jsx#L5)
- The home page showed all eight destinations flagged as featured in the 26-row API response. Controlled API responses produced the expected empty and request-failure messages. [Destination grid](https://github.com/Azure-Samples/contoso-air-refresh/blob/b9add8e2b942807f6c71856b7db9a344d4bead8f/frontend/src/App.jsx#L29)
- The flight search API copied the requested airport pair onto every itinerary and segment. Changing date, cabin class and passenger count returned the same fixture rows. The separate flight detail API returned HTTP 200 for a known ID and 404 for an unknown one. [Search service](https://github.com/Azure-Samples/contoso-air-refresh/blob/b9add8e2b942807f6c71856b7db9a344d4bead8f/backend/src/services/flightService.js#L23) · [Detail API](https://github.com/Azure-Samples/contoso-air-refresh/blob/b9add8e2b942807f6c71856b7db9a344d4bead8f/backend/src/routes/flightRoutes.js#L27)

These are local smoke checks against the sample and controlled browser responses. The upstream checkout has no test scripts or checked-in suites at this commit. The recommendation service has unfinished handlers, so the catalog does not represent recommendations as an available operation. [Sample commands](https://github.com/Azure-Samples/contoso-air-refresh/blob/b9add8e2b942807f6c71856b7db9a344d4bead8f/README.md#frontend-scripts) · [Recommendation implementation](https://github.com/Azure-Samples/contoso-air-refresh/blob/b9add8e2b942807f6c71856b7db9a344d4bead8f/backend/src/services/recommendationService.js#L54)
