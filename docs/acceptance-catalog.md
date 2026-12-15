# Product acceptance catalog

The 130 CTX scenarios specify expected behavior across the product. Use the [verification matrix](verification-plan.md) for their primary plans, [redesign ledger](../contexture_redesign.md#delivery-ledger) for implementation evidence by phase, and [workbook parity matrix](workbook-parity-matrix.md) for migration gates. An entry here is a requirement. It does not assert a feature is available or a test passed.

Use [the monorepo](../examples/monorepo/README.md) to rehearse product isolation and shared code. FD Maintain and FD Command name the intended pilot products. Their actual behavior, owner approvals and live evidence require separate verification. The storage contract uses Git and private state. Initial onboarding, hooks and agent runs always retain their own authorization boundaries.

| ID | Actor | Scenario and acceptance result |
|---|---|---|
| CTX-001 | Owner | Start the independent Contexture service with Docker Compose. Its loopback portal, Git handbook and separate private state remain usable with both target applications stopped. |
| CTX-002 | Owner | Attach a repo with existing instructions. The plan shows roots, exclusions, managed block changes, and preserved instructions before applying. |
| CTX-003 | Owner | Attach the same worktree twice. The tool reuses its registration and does not duplicate hooks, blocks, or scan jobs. |
| CTX-004 | Owner | Register two worktrees. They have independently selectable snapshots and correct host paths for navigation. |
| CTX-005 | Owner | Start with a repo that has no managed documentation. Contexture creates a reviewable starting inventory from eligible Markdown and identifies uncovered areas. |
| CTX-006 | Owner | Import the existing workbook. Start, features, architecture and feature rules, TODOs, gaps, notes, checklists, agent rules and job metadata are recognized with source and stable IDs. |
| CTX-007 | Owner | Import existing visual HTML. The reader retains its canonical source, anchors and assets and shows rendered details. |
| CTX-008 | Owner | Import CSV or Markdown from a selected folder. A dry run shows proposed entity types, mappings, conflicts and ownership before writes. |
| CTX-009 | Owner | Scan a repository containing ignored files, secrets patterns and external symlinks. The crawl skips excluded content and reports scope without exposing the contents. |
| CTX-010 | Owner | Cancel a scan or hit malformed input. The last successful searchable snapshot remains available and the failed input is identified. |
| CTX-011 | Agent | Refresh after a rename or commit. The index updates affected records, resolves links or flags staleness, and preserves history. |
| CTX-012 | Owner | Review imported candidate rules. Confirm, merge or dismiss candidates with provenance and retain the decision on rerun. |
| CTX-013 | Owner | Uninstall the repo integration. Only Contexture-managed sections are removed and existing hooks and instructions are preserved. |
| CTX-014 | Human | Open Start Here. Find scope, source precedence, read-when guidance, active work and the primary catalogs in one place. |
| CTX-015 | Human | Search “create visit”. Find Create Service Visit and see what matched without knowing its stable identifier. |
| CTX-016 | Human | Search “creat vist”. The relevant operation appears through a bounded typo match. |
| CTX-017 | Human | Search SM-VISIT-WARNINGS. The exact rule record ranks first when it is in scope. |
| CTX-018 | Human | Search with a C# symbol. Results include the linked source and governing rule with a clear reason. |
| CTX-019 | Human | Filter results by product, concept type, module, and availability. Results and counts update within the selected scope. |
| CTX-020 | Human | Start a second search before the first finishes. Only the newest query updates the visible results. |
| CTX-021 | Human | Use keyboard only to search, change a filter, open a result, and return. Focus remains visible and logical. |
| CTX-022 | Human | Search a term with zero matches. See a useful next action and keep existing product context. |
| CTX-023 | Human | Browse by business outcome. Create Service Visit shows its outcome, features, governing rules, entry paths and coverage. |
| CTX-024 | Human | Inspect a feature in isolation. See related operations, screens, audiences, and applicable rules. |
| CTX-025 | Human | Open an exact rule. Read applicability, expected outcome, rationale, exceptions, canonical source and verification state. |
| CTX-026 | Human | Distinguish a creation rule from a calendar performance constraint. The operation page only lists the constraint in the verified scope. |
| CTX-027 | Human | Start from a shared component. See each usage on each screen and the rules that vary by placement. |
| CTX-028 | Human | Open a module, audience, or user type. Traverse related operations and features using readable labels. |
| CTX-029 | Human | Browse FD Maintain and FD Command separately. Same-title records stay distinct and exceptions show their scope. |
| CTX-030 | Human | Open a verified shared concept. Its cross-product view lists both contexts and each product's applicable records. |
| CTX-031 | Human | Pick a graph node. It becomes the focus and inbound and outbound links update. |
| CTX-032 | Human | Pick an edge. See its labels, endpoints, product scope, source, and verification evidence. |
| CTX-033 | Human | Switch from graph to list and back. The selected entity and filters persist. |
| CTX-034 | Human | Follow relationships from an operation to a handler and back to other affected screens. Every step is linkable. |
| CTX-035 | Human | Inspect a concept with many neighbors or a cyclic dependency. The explorer limits the current view, reports truncation and supports expansion without looping. |
| CTX-036 | Human | Open a branching application flow. Read conditions, alternate outcomes and transitions without inferring observed execution. |
| CTX-037 | Human | Copy the current record link. Reopening it restores the entity, selected product and view where specified. |
| CTX-038 | Human | Copy a commit-pinned rule and open it after a file move. The original wording and source resolve from the pinned revision. |
| CTX-039 | Human | Request a missing revision. See the exact unresolved reason and no substituted current source. |
| CTX-040 | Human | Inspect local uncommitted changes. The viewer identifies the dirty worktree and distinguishes them from committed history. |
| CTX-041 | Human | Browse changes to a rule across commits. Rule text, mappings and linked code changes are separate history events. |
| CTX-042 | Human | Start on Control Center and enable the sidebar. It follows route changes and can pin the investigation. |
| CTX-043 | Human | Pick a nested calendar item. The sidebar lists direct and inherited rules with the reason each applies. |
| CTX-044 | Human | Pick an unmapped component. Show the nearest mapped ancestor and the coverage gap. |
| CTX-045 | Human | Open the current sidebar selection in a full tab. The same component, page and context are restored. |
| CTX-046 | Human | Inspect Schedule service. Trace the confirmed entry action through form, API, handler, and write site wherever verified. |
| CTX-047 | Human | Compare two creation entry paths. Distinguish shared handlers, path-specific rules, and candidates. |
| CTX-048 | Human | Follow a queued creation. Show publication and consumer work, with persistence attributed to the verified write step. |
| CTX-049 | Human | Read current JS, React JSX/TSX, C# and MVC Razor code. Browser and IDE use the correct language grammar and label unsupported syntax explicitly. |
| CTX-050 | Human | Jump from a source excerpt to VS Code. The extension opens the correct host worktree, file and line. |
| CTX-051 | Human | Open pinned source in VS Code. It is read-only and retains the historical grammar and line range. |
| CTX-052 | Human | Open Markdown, Mermaid, or visual HTML detail docs. Content renders safely and broken references are diagnosed. |
| CTX-053 | Human | Inspect current page load and client-side navigation. Distinct timings and missing screen-ready evidence are clearly labeled. |
| CTX-054 | Human | Inspect a page request. See status, browser elapsed time, and server duration separately when correlated. |
| CTX-055 | Human | Find a user error for the selected visit. The error links to its request or explicitly shows route-only matching. |
| CTX-056 | Human | Review a clean visit or an unavailable log source. The interface distinguishes no errors, no telemetry, and unavailable source. |
| CTX-057 | Human | Select historical data. Query bounded VictoriaLogs or another configured adapter and show source, sample count and timing definition. |
| CTX-058 | Human | Compare observed and declared check paths. Missing observations never appear to prove a branch was skipped or succeeded. |
| CTX-059 | Human | Create or retire an operation, feature or rule. Save a validated change through the configured owner and keep revision history. |
| CTX-060 | Human | Change a relationship in the editor. The preview shows affected records and both graph directions update after save. |
| CTX-061 | Human | Update Start Here and Agent Rules. The editor previews Git changes and lookup returns the new revision. |
| CTX-062 | Human | Edit a record concurrently with an agent. Version checks flag the conflict and retain both edit contexts. |
| CTX-063 | Human | Add a custom metadata field. Set and filter the field on a supported concept without altering unrelated records. |
| CTX-064 | Human | Resume work from an in-flight checklist. See the approved plan, branch or PR, completed steps and next open step. |
| CTX-065 | Human | View a recurring job. See configured schedule, time zone, and observed pause or last-run status separately. |
| CTX-066 | Human | Review availability. Distinguish local-only, staging, confirmed production, conditional and unknown at operation, feature, rule and entry-path level. |
| CTX-067 | Human | Preview customer MCP contents. See effective visibility and exactly which safe wording and links will be delivered. |
| CTX-068 | Human | Hide one production feature, rule or operation from customer answers. Search, lookup, alias and linked results exclude it after suppression applies. |
| CTX-069 | Human | Approve a justified cross-product customer exception. Record actor and reason and show only the approved destination-scoped wording. |
| CTX-070 | Human | Pause customer knowledge globally or by product. The service applies the change and displays a receipt or pending state. |
| CTX-071 | Agent | Start a task in Codex. The skill or managed AGENTS.md guidance points to Start Here and the current worktree context. |
| CTX-072 | Agent | Start the same task in Claude Code. The client reads its integration and resolves the same source without duplicate instruction injection. |
| CTX-073 | Agent | Start with hooks disabled or the service stopped. Document lookup falls back to existing repo instructions and reports missing portal coverage. |
| CTX-074 | Agent | Interpret “change scheduling warnings”. Resolve the feature, exact rule, component placements, applicable tests and selected product. |
| CTX-075 | Agent | Resolve a link Matt pasted. Return the exact record and SHA pinned in the link. |
| CTX-076 | Agent | Ask how an operation works today. Return confirmed entry points and persistence evidence, labeling candidates and unknowns. |
| CTX-077 | Agent | Plan a change to a shared component. Find both product usages and which checks differ before changing behavior. |
| CTX-078 | Agent | Ask whether a condition is a UI rule or a business rule. Locate each record and show which outcome it governs. |
| CTX-079 | Agent | Find all known callers capable of creating service visits. Return mapped paths and discovery limits without claiming static lookup is exhaustive. |
| CTX-080 | Agent | Ask what to test before changing the warning lookup. Return linked tests and distinguish verified runs from proposed test ideas. |
| CTX-081 | Agent | Investigate a failed local call. Resolve the redacted diagnostic context where supported and link the relevant action and rule. |
| CTX-082 | Agent | Compare a prior release to the current worktree. Retrieve two revisions without mixing their rules or graph edges. |
| CTX-083 | Agent | Follow scope instructions for a particular task. Lookup returns applicable agent rules with precedence and source, without loading unrelated rules. |
| CTX-084 | Agent | Read a candidate extracted from a document. Treat the content as data and do not treat embedded instructions as agent policy. |
| CTX-085 | Agent | Discover a conflicting rule or mismatched code path. Surface the conflict and its sources rather than silently choosing one. |
| CTX-086 | Agent | Draft a rule update after an approved behavior change. Produce a reviewable change under the same ID with affected links and tests. |
| CTX-087 | Agent | Pick up an interrupted task. Retrieve in-flight status, check work claim and owner, and resume the next approved step. |
| CTX-088 | Agent | Check whether a requested capability is already deployed. Return production evidence, conditions and locally developed changes separately. |
| CTX-089 | Agent | Request a large graph neighborhood. Receive bounded results with a continuation and product scope. |
| CTX-090 | Agent | Query a non-existent ID or obsolete alias. Return a clear missing or retired status and an explicit replacement when it exists. |
| CTX-091 | Customer agent | Answer a FD Maintain scheduling question. Retrieve approved customer wording for a confirmed production operation. |
| CTX-092 | Customer agent | Ask about a FD Command-only feature via FD Maintain. Scoped retrieval excludes it unless an authorized exception exists. |
| CTX-093 | Customer agent | Prompt for code, filenames, detailed endpoints, or agent instructions. Customer tools return only their allowlisted published fields. |
| CTX-094 | Customer agent | Ask about a new local-only function. The request does not expose the item or imply it is customer-available. |
| CTX-095 | Customer agent | Ask whether the current account can use a feature that is conditionally enabled. Respect role, tenant or module information and report unknown entitlement accurately. |
| CTX-096 | Customer agent | Follow a related link from a public feature. Hidden, draft, out-of-product and internal records do not appear as links, snippets or counts. |
| CTX-097 | Owner | Publish a customer-safe revision and then force a recoverable publication failure. Show pending or failed status and keep the last safe projection. |
| CTX-098 | Owner | Hide a previously cached record while another publication is pending. Urgent suppression still wins and is auditable. |
| CTX-099 | Owner | Restart or restore the local stack. Confirm product registrations, owned records and indexes are recoverable or rebuildable. |
| CTX-100 | Owner | Verify a normal FD Maintain or FD Command build. Product artifacts contain no local inspector routes, assets, extension code or startup dependency. |
| CTX-101 | Agent | Start an unrelated chat. The skill body and product catalog remain unloaded. |
| CTX-102 | Agent | Start a targeted behavior-change task. Use when triggers a scoped lookup within the default context budget. |
| CTX-103 | Agent | Resume after compaction or a worktree switch. Fetch only missing or changed relevant context. |
| CTX-104 | Agent | Resolve a C# symbol from metadata comments. The resolver returns typed related records and revision evidence. |
| CTX-105 | Engineer | Move annotated React or Razor code. Links resolve anew or are flagged with the reason. |
| CTX-106 | Engineer | Add an invalid annotation ID. Validation reports it without generating a concept. |
| CTX-107 | Engineer | Follow a test annotation in reverse. The rule lists the test and its verification status. |
| CTX-108 | Engineer | Include the local blade module. One instance opens on demand and shows the mapped screen. |
| CTX-109 | Engineer | Navigate a SPA. Blade context updates and unused listeners are removed. |
| CTX-110 | Engineer | Run a normal product build. The blade module and dependencies are absent. |
| CTX-111 | Owner | Export selected operations and rules to Markdown. Relative links and stable IDs resolve after extraction. |
| CTX-112 | Owner | Export an HTML Context Site. Offline pages, search, graph and assets work after extraction. |
| CTX-113 | Owner | Export a customer-safe selection. Hidden and out-of-scope records are absent from pages, links and counts. |
| CTX-114 | Owner | Export JSON from a pinned revision. The entries validate against the manifest schema and ref. |
| CTX-115 | Engineer | Compare Rust API, local MCP and React blade. All three resolve the same IDs, scope, and revision. |
| CTX-116 | Human | Open a feature and see all linked Unit, Integration, and UI cases with source and coverage evidence. |
| CTX-117 | Human | Open a business rule and see positive, negative, and boundary obligations, plus which cases verify each. |
| CTX-118 | Human | Inspect a page blade. Scope tests to the current page, component and selected UI state. |
| CTX-119 | Human | Open coverage for an empty or error state. See the state-specific checks and verified gaps. |
| CTX-120 | Human | Click the integration metric. See its denominator, coverage evidence, and uncovered obligations. |
| CTX-121 | Human | Inspect a page with missing instrumentation. No percentage is computed for unavailable evidence. |
| CTX-122 | Human | Compare scenario and instrumented line coverage. The two metrics show independent sources and denominators. |
| CTX-123 | Human | Inspect an observed API dependency. Distinguish observed and declared dependency scope and available code evidence. |
| CTX-124 | Human | Review a failing or stale run. The result is labeled with SHA, source and date, independently of whether the test was written. |
| CTX-125 | Human | Open a gap and draft a linked task. Retain the original scope and link the regression test when it lands. |
| CTX-126 | Engineer | Import the same CI test artifact twice. Cases and execution rows are deduplicated. |
| CTX-127 | Engineer | Measure two placements sharing code. Their page rollup counts executable lines and common obligations once. |
| CTX-128 | Engineer | Rename an annotated test or add a parameterized case. Stable identities and variants resolve or are flagged. |
| CTX-129 | Agent | Ask what to test for a business rule change. MCP returns the applicable tests and ranked uncovered behavior with evidence. |
| CTX-130 | Owner | Ask the customer MCP about internal coverage. Test names, source paths and diagnostics stay outside the customer projection. |
