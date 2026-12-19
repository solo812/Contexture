# Three questions to try with Contexture

Start with a decision someone needs to make. Check the rule, trace the actual condition and identify the test that would settle the question.

## A showing exactly 24 hours away

**Should the calendar offer 10 AM tomorrow if it’s 10 AM today?** Yes. The example rule, TOUR-01, requires at least 24 hours of notice. A calendar that requires *more than* 24 hours would hide a valid slot before the request ever reached the server.

![At 24 hours the minimum notice check passes. The tour API returns HTTP 200.](../assets/screenshots/oceanside-real-estate-backend.png)

Choose a time to see the request, the comparison and the server’s response. This demonstration uses a listed home and times offered by the [Oceanside Realty sample](../examples/real-estate/README.md). It sends no bookings. The [form](../examples/real-estate/shared/market.mjs) submits the home ID and hours of notice to `POST /api/tours`. Both [Node](../examples/real-estate/apps/node/api/tours.mjs) and [Python](../examples/real-estate/apps/python/tours.py) reject fewer than 24 hours. The [browser test](../tests/consumer-journey.test.mjs) verifies that 23 hours returns 422 and exactly 24 returns 200.

## The $500 refund

**Can a support agent settle a refund of exactly $500?** In this [fictional commerce fixture](../tests/explorer-fixture.mjs), only amounts *over* $500 require approval. The captured policy checks `cents >= 50000` for a non-manager.

![Product explorer displays the approved decision, source condition and five steps of a refund.](../assets/screenshots/explorer-desktop.png)

| Refund | Approved rule | Condition in the source |
| --- | --- | --- |
| $499.99 | Settle | Settle |
| $500.00 | Settle | Hold |
| $500.01 | Hold | Hold |

Choose **View impact** in the fixture to compare the boundary values. Ask the owner to confirm which outcome should apply at equality. A test for $499.99 alone would miss this difference. The [explorer test](../tests/explorer.test.mjs) checks how Contexture displays the mismatch. The fictional application still lacks its own assertion at $500.

## One policy, two recipients

[Start Fieldwork](../examples/monorepo/README.md#run-the-whole-example) with the default contacts. Leave **Site contact available** unchecked and the verified billing contact available.

| Action | What the caller checks | Result |
| --- | --- | --- |
| [Save visit](../examples/monorepo/apps/dispatch/Features/Visits/api/save.mjs) | Is a site contact available? | Saved with a warning. No confirmation. |
| [Record payment](../examples/monorepo/apps/billing/Features/Receipts/api/send.mjs) | Is a verified billing contact available? | Recorded with a receipt queued. |

![Billing's inspector explains why the verified billing contact qualifies.](../assets/screenshots/fieldwork-billing.png)

Both callers pass a Boolean to [planDelivery](../examples/monorepo/packages/notifications/Features/Delivery/policy.mjs). With notifications enabled, the shared function queues a message whenever that Boolean is true. Each caller decides which recipient counts.

Focus either action and press **Alt + Shift + C**. Compare the recipient policy and linked test. Now disable notifications and repeat. Neither product queues a message. The sample does not deliver real email.

## Try a question with your agent

Open the software checkout in a trusted agent. This read-only question works from the example files without a running service.

```text
Compare saveVisit and sendReceipt in examples/monorepo. Who supplies
addressAvailable in each case? Cite the shared policy and one test per app.
Explain what a queued status proves. Do not change files.
```

[Explore Fieldwork](../examples/monorepo/README.md) · [Read the pilot report](fieldwork-pilot.md) · [All guides](README.md)
