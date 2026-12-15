# One product handbook, available where the work happens

[Start](../README.md) · [Embed an application](host-embedding-plan.md) · [Assess and change](../plugins/contexture/skills/contexture/references/assessment.md)

A product owner notices that a screen behaves unexpectedly. From that control they should be able to read the intended decision, follow the actual path, see which outcomes have tests, ask for a change, and return later to inspect the evidence. An engineer or agent starting from a failing test should be able to follow the same links in reverse.

The unit of work is a **business operation**. An operation can start in several places. Each entry can use different features or skip a check. A shared button can lead to different operations. Contexture keeps the identity of the shared implementation separate from each place it is used.

## Current entry points and intended landing page

Choose a product to open [Product explorer](explorer-delivery.md). It opens a scoped operation or feature, with links to [Studio, tests and guides](studio-delivery.md), the [Review inbox](cases-delivery.md) and [agent tasks](../contexture-developer-guide.md#run-an-agent-task). The dedicated owner landing page below remains a design goal.

The [redesign](../contexture_redesign.md) gives a returning owner a short list of unresolved disagreements. A reader arriving from a control, search hit, job or test stays at the selected outcome. Every view separates the owner's decision, observed implementation and current assertion results. An approved rule can still fail. From the disagreement, preserve the same identities through investigation, review, release evidence and verification at the original placement.

The [screen library](../design/atlas/snapshot/index.html) and [visit walkthrough](../design/atlas/snapshot/FD-Maintain-tour.html) demonstrate this target with fictional data. Their action buttons and role changes are simulations.

## What a reader sees

| Starting point | First answer | Deeper evidence |
|---|---|---|
| Standalone portal | Outcome, actor and consequential exceptions, followed by features and governing rules | Alternate entry paths, decisions, history, gaps, diagrams and source |
| Page or route | What the current screen supports, including navigation and shared layout | Matched route template, controller, page composition, applicable roles and build |
| Component, partial or tab | What this instance displays and why it may be empty, hidden or disabled | Input contract, rendering conditions and explicit upstream dependencies |
| Button or state | What this action does now and how failure appears | Handler, validation, endpoint, write, queued work, retries and terminal state |
| Customer help | Approved, released product guidance for the caller's audience | Only approved customer explanations. Exclude code, private notes, agent policy, tests and internal diagnostics. |

For a customer account, the global search, navigation, overdue-services card, profile panel and confirmation switch are different targets. Inspecting the switch should explain its effect on scheduling and rescheduling, then indicate which paths and recipients have supporting evidence. Whether it sends immediately or queues work requires tracing the actual handler. Never infer that behavior from the label. Changing a shared search rule should show affected placements before an owner approves it. These are design cases, not claims about a particular customer's implementation.

The inspector uses one transient icon for the nearest marked control. The page has its own entry point. The current implementation scopes by URL and explicit placement. For state-specific help, the host changes the placement key when its state changes. A future resolver can add authorized role, build and flag predicates. Never guess a route, transfer permissions across products or send the current customer identifier to the portal.

## From a question to a verified change

```mermaid
flowchart LR
  A[Portal or selected control] --> B[Feature and applicable decisions]
  B --> C[Owner requests change]
  C --> D[Agent reads live version and traces host source]
  D --> E[Review wording and affected paths]
  E --> F[Authorized host change and tests]
  F --> G[Reassess changed evidence]
  G --> H[Review capture and update map]
  H --> B
```

1. **Assess.** The skill runs in the chosen host checkout. It inventories documentation and code, checks annotations and follows the actual paths. Unresolved or contradictory claims become findings. The compiler checks a complete authoring document against source. Only the owner imports a full capture.
2. **Read.** The portal, CLI and engineering MCP resolve the selected repository, worktree, product and stable record ID. The host displays an approved subset. It can link to the exact record without receiving credentials. For agents, fetch a brief first and request an excerpt, rule or assertion when the task needs it.
3. **Decide.** The owner edits the portal record with a reason and reviews a diff. Alternatively the inspector copies a request for the skill. The skill verifies scope, reads the current version and proposes changes through the CLI. A request may describe a correction to documentation, a desired change in behavior, or a missing test. Keep them distinct.
4. **Implement.** Once authorized, Claude or Codex changes the consuming application under that repository's rules. Record the affected callers, before/after behavior and targeted evidence. Product code stays in its repository. Product-specific prose stays out of the plugin.
5. **Reconcile.** Refresh the inventory and regenerate the affected records against current source. Compare the previous import, owner edits and incoming evidence. Retain unconflicted edits. Surface concurrent changes, deleted source records and stale test results. Regenerate the reviewed host projection separately. Release evidence and customer publication require their own decisions.

In the [profile fixture](../tests/fixtures/inspector/index.html), the rule says guests go to sign-in with their requested address. Three written unit tests cover access or redirection. They do not establish that the address survives sign-in. A request to preserve the address should first check current behavior. If the behavior exists, the next deliverable may be a missing assertion instead of an implementation change.

## What should live in the host repository?

The consuming repository owns a [versioned Contexture JSON handbook](data-stores-plan.md). Each commit pairs application behavior with its documented features, rules, placements, diagrams, decisions and test evidence. The owner can read captured evidence and Studio revisions. Plain-language comparison across arbitrary commits remains planned. Private discussions, credentials, access grants and running jobs stay outside Git. The Rust service reads and edits the selected JSON workspace. Back up private receipts with the matching handbook revision.

The [maintenance skill](../plugins/contexture/skills/contexture-maintain/SKILL.md) checks affected documentation as the host evolves. When the intent of a business rule changes, the owner sees the exact current and proposed wording, affected users and coverage gaps. Only a specific human confirmation can authorize that decision. Reopen review if the proposal changes.

The [owner workflow](owner-workflow.md) describes how the working incident journal and advisory task queue fit into a future assignment board with granular access and reports. Try the [two-product example](owner-workflow.md#local-example) to see how caller-specific decisions differ for shared code.

## Lessons from the two readings

[Hatchery's agent-memory experiments](https://hatchery.build/blog/the-bitter-lesson-for-agent-memory) suggest keeping original evidence available for questions that summaries did not anticipate. Contexture already has scoped captures, excerpts and search. Use summaries to navigate, retain authorized evidence with provenance, and invalidate derived answers when their inputs change. Compare brief-only answers with brief plus scoped lookup on a stale rule, an exception and a cross-product question. Measure correct answer, correct citation, retrieval cost and scope leakage. The article studies agent memory. It does not establish that every product should retain every raw event. Avoid indiscriminate chat, traffic or customer-data collection.

[Bend's laws and proofs](https://bend-lang.com/) suggest recording a precise invariant and the evidence for that specific invariant. For example, an unauthorized route must never yield a component record. A browser check on one origin and a unit test on several patterns provide bounded evidence. A formal proof would require a precise model, assumptions, proof artifact, checked revision and a connection to the deployed implementation. Keep formal proof, written assertion, observed execution, scenario coverage and instrumented line coverage separate. Retain Rust and React. Evaluate a proof tool first on a small pure resolver if it can check a valuable invariant better than existing tests.

## Delivery boundary

The portal, captures, versioned changes and local CLI/MCP exist. The inspector reads a curated local map. It does not query private records or automatically republish after an edit. The skill orchestrates analysis and persistence using existing commands. End-to-end unattended code changes, synchronized offline editing, authenticated inline mutation, selective production delivery and a universal parser remain design work. See [verification](verification-plan.md) for release gates.
