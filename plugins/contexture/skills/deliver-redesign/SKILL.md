---
name: deliver-redesign
description: Build or review a Contexture redesign phase.
---

# Deliver a Contexture redesign phase

1. Work from the trusted Contexture source root containing `AGENTS.md`, `contexture_redesign.md` and `design/atlas/`. Resolve the checkout from the request or workspace. If unavailable, identify the missing source and limit work to the supplied design. The installed package omits the archive. Do not apply Contexture, start Document product or edit a consuming product to implement the redesign.
2. Read the contributor instructions and the handoff's delivery ledger. Honor the requested phase and mode. For “next”, choose the first incomplete phase with satisfied dependencies. Check the actual implementation and prior evidence before trusting its status. A review request is read-only. Record any unmet dependency precisely and do the independent work in scope.
3. From that trusted source root, `node design/atlas/phase.mjs P01 --json` reads one phase with its latest handoff, dependencies, checks and screen paths. Substitute the selected ID. Read the phase’s linked specifications. If the helper is unavailable, read the phase and matching entries in `design/atlas/snapshot/inventory.json` directly. Inspect the PNGs and run the relevant offline flow when useful. Translate its interactions and failure states into tests with the phase's acceptance IDs. Synthetic IDs, actors, clock, approvals and run results belong in fixtures only.
4. Deliver the outcome across the real store, resolver, portal and applicable clients. Reuse existing contracts. Keep existing links and workspaces usable and test isolation, stale data, negative paths and recovery. Use disposable fixtures for writes. Follow repository rules for guide updates, plugin reload and verification.
5. Update the ledger and handoff with what actually works, commands and outcomes, evidence paths, decisions still pending and the next usable starting point. Leave any unproved criterion open. A working mock or passing snapshot test alone cannot complete a production phase.
