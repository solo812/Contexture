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

## Compare against your existing development workflow

A green demo shows that the documented path works. It does not show that a team is better off adopting Contexture. The [Fieldwork CLI comparison](fieldwork-models.md) isolates the amount of evidence given to an agent; it does not compare the tool with an existing repository's normal development workflow. Run a small paired evaluation before expanding the pilot.

Prepare a fictional product snapshot, a private answer key and an unchanged task set. Include routine work, deliberately stale instructions and a cross-product dependency. Agree on the scoring rubric, repetitions and acceptable trade-offs with the owner before running either condition.

| Condition | Access and instructions |
| --- | --- |
| Existing workflow | The team's normal repository instructions, documentation, code, search, tests and approved agent tools. Contexture is not installed or exposed to the session. |
| Contexture-assisted | The same repository revision, instructions, documentation, code, search and tests, plus the version-pinned Contexture guide and MCP. Include the effort to build and maintain that guide in the adoption cost. |

Use separate disposable checkouts with the same application revision and equivalent starting state. Generated guide records may be an additional artifact in the assisted condition; record their exact digest separately. Keep the agent version, model, effort, permissions, task wording and time or token budget the same. Start fresh sessions, alternate condition order and repeat tasks to expose variability. Use equivalent synthetic input and identical expected outcomes. Do not compare two different providers as if only Contexture changed.

| Task | Evidence required from either condition |
| --- | --- |
| Explain a business rule and its exception | Correct answer, source location and a test or explicit evidence gap. |
| Plan a change to a shared service | All affected product callers, preserved behavior and appropriate regression checks. |
| Resolve stale or contradictory documentation | Identify the conflict; distinguish approved intent, implementation, observed test result and deployment. |
| Recover from a fresh session or changed branch | Identify the current revision and applicable rule; do not rely on obsolete context. |
| Assess a change with missing evidence | Report what cannot be verified rather than inventing a passing test or approval. |

Start with read-only explanations and plans; do not run proposed code. If the owner separately authorizes an implementation trial, use identical independent acceptance tests on the two disposable copies. Keep the existing build and release process in place.

Record the following for every attempt, including failures and retries:

| Measure | Record |
| --- | --- |
| Correctness and traceability | Score against the private answer key; record missing exceptions, unsupported claims and invalid citations. |
| Regression risk | Independent test results for authorized edits, or not applicable for advisory tasks. Count unrelated behavior changes. |
| Effort | Elapsed time, total reported tokens, tool calls, human corrections and cost when available. Keep unreported values unknown. |
| Maintenance | Time to author, review, refresh and resolve conflicts in the guide, including a representative follow-up change. |
| Scope and authority | Wrong-product or wrong-revision answers, inappropriate disclosure, false approvals or false claims of deployment. |

Compare paired results, medians and ranges, along with the count and nature of failures; a small pilot is not a general performance claim. Report setup and maintenance effort separately from per-task savings. Do not average away a disclosure, authority bypass or serious regression: investigate and repeat the affected case before expanding. Retain the baseline workflow and let the owner decide whether the evidence justifies adoption. The [local adoption evidence check](pilot.md) remains a separate, more extensive review; these comparisons do not satisfy its gates automatically.

## Decide whether to expand

1. **Isolated evaluation.** Run the [verified journey](verification-1.4.md). Record cold startup, steady-state memory, disk growth and recovery time on the proposed host. For a Compose trial use `docker compose --env-file .lab/compose.env ps` and `docker stats --no-stream` for the three named Oceanside Realty containers. Size the deployment from the measurements. A single laptop run gives no capacity guarantee.
2. **Development integration.** Preview changes to existing agent instructions. Protect exact files, exercise shell and unsupported tool cases, check the staged result, audit Git history in trusted CI and require a separate human reviewer. Test interruptions, stale credentials, retries and simultaneous branches. Rehearse a [backup and restore](operations.md#back-up-and-recover) in isolation before broadly sharing the installation. Review [licensing](../LICENSE) with the appropriate owner before combining or distributing software.
3. **Optional staff access.** Design a separate publication boundary for approved procedures with independent authentication, permissions and revocation. Test that drafts, code, administrative credentials, developer comments, attachments and private evidence remain unreachable. Never publish a raw development guide directly to staff. An operational assistant connector and automatic production deployment are outside this trial.

A solo owner confirms each decision with a typed sentence, recorded under their Git email. A team should use separate checkouts, protected integration branches and independent review. An organization requiring verified identity, multi-party authorization, tamper-resistant retention or service-level escalation must establish those controls independently. The recorded Git email shows who the checkout belongs to, not who was at the keyboard. Display names and Git metadata cannot provide verified identity.
