# Evaluate Contexture on one product

Start in a disposable checkout. Use synthetic records with the same dependencies, review roles and failure modes as the real workflow. Do not connect a production database, copy a live webhook, submit personal information, reuse credentials or attach an unredacted screenshot. Keep existing instructions, operational applications, assistants and integration services in place. A development trial cannot establish suitability for regulated records.

## Choose two decisions worth protecting

Use the [Oceanside Realty demonstration](../examples/real-estate/README.md) first. Then select two comparable decisions in the consuming application.

| Decision | What to capture | What would disprove it |
| --- | --- | --- |
| Reviewed records take precedence over incoming messages | Identify the reviewed store, staging feed, owner, reconciliation job, every downstream reader, precedence on duplicates and required review before promotion. | A low incoming price replaces the reviewed price, a feed-only listing appears publicly, or a retry bypasses review. Check both write paths and every downstream read. |
| Hiding an old entry leaves its contract intact | Identify the old entry, retained route and API, shared services, data retention requirement, review date, owner and separate authority for removal. | The link is still in navigation, a direct bookmark fails, the API stops returning equivalent reviewed data or related appointments change. A retirement date alone never authorizes deletion. |

Choose the enforcing files in the rule review. Add any shared service to all affected product scopes. Try revising the policy after the first comparison, denying it and editing through another client. Require a fresh decision after the base changes. Check the exact prior text, rationale, tests and reviewer in Git history. Run an independent diff review against the release base. Record missing scope separately. A green mapped check cannot account for an undiscovered writer.

## Build the inventory in stages

| Area | Evidence to collect before rollout |
| --- | --- |
| Architecture and environments | Service boundaries, owner, deployment tier, routes, background jobs, shared packages, access to each store and the current Git revision. |
| Customer or account authority | Record matching, duplicate reconciliation, conflict handling, imports, exports and the point where unreviewed data becomes eligible for use. |
| Integration events | Validation, replay keys, ordering, dead-letter handling, monitoring, replacement consumers and recovery from a partial failure. |
| Scheduling and reminders | Actors, status transitions, time zone, eligibility, timing boundaries, cancellation, suppression, retries and who may override the rule. |
| Billing and fulfillment | Matching, partial payments, exception queues, approval handoffs, corrections and evidence that a failed retry cannot duplicate an effect. |
| Access and audit | Roles by operation, denial paths, retention, credential boundaries, data exclusions, independent review and verified identity requirements. |
| Infrastructure and recovery | Local ports and privileges, measured disk and memory, update plan, outage behavior, backup ownership, restore rehearsal and rollback criteria. |
| Assistant knowledge | Reviewed explanations and procedures, revision, audience, expiry and withdrawal. Keep live balances, appointment state and service health behind separately authorized operational APIs. |
| Releases | Separate intent, implementation, test outcome, merge revision, deployment and rollback. Never infer deployment from a closed request or approval. |

For a service with no screens, link each operation to jobs, endpoints, rules and tests. For a browser product, map the controls and every state, including errors and legacy routes. In a monorepo, follow a common function to each product and verify a second product cannot read the first one's private thread. A new coding session should explain the decision from the guide alone, locate its tests and identify contradictions with stale documentation on another branch. Compare both branches before treating either as authoritative.

## Decide whether to expand

1. **Isolated evaluation.** Run the [verified journey](verification-1.4.md). Record cold startup, steady-state memory, disk growth and recovery time on the proposed host. For a Compose trial use `docker compose --env-file .lab/compose.env ps` and `docker stats --no-stream` for the three named Oceanside Realty containers. Size the deployment from the measurements. A single laptop run gives no capacity guarantee.
2. **Development integration.** Preview changes to existing agent instructions. Protect exact files, exercise shell and unsupported tool cases, check the staged result, audit Git history in trusted CI and require a separate human reviewer. Test interruptions, stale credentials, retries and simultaneous branches. Rehearse a [backup and restore](operations.md#back-up-and-recover) in isolation before broadly sharing the installation. Review [licensing](../LICENSE) with the appropriate owner before combining or distributing software.
3. **Optional staff access.** Design a separate publication boundary for approved procedures with independent authentication, permissions and revocation. Test that drafts, code, administrative credentials, developer comments, attachments and private evidence remain unreachable. Never publish a raw development guide directly to staff. An operational assistant connector and automatic production deployment are outside this trial.

A solo owner confirms each decision with a typed sentence, recorded under their Git email. A team should use separate checkouts, protected integration branches and independent review. An organization requiring verified identity, multi-party authorization, tamper-resistant retention or service-level escalation must establish those controls independently. The recorded Git email shows who the checkout belongs to, not who was at the keyboard. Display names and Git metadata cannot provide verified identity.
