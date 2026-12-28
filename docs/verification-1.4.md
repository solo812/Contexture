# Contexture 1.4 verification on the real estate demo

The results below describe release 1.4. The current example uses the name **Oceanside Realty** and the repository key `oceanside-realty`. Use a fresh lab when repeating the walkthrough on 1.5.

**Observed on December 16, 2026.** The [browser journey](../tests/consumer-journey.test.mjs) passed against native Node and Python implementations of [Oceanside Realty](../examples/real-estate/README.md) and the built Contexture portal. The test used Node 22.14, Python 3.9 and Chrome 159 on macOS. It passed with Playwright Core 1.64 and again with the 1.56.1 version pinned by CI. It created fresh synthetic Git history and private review state in a temporary directory. It removed the directory when the test ended.

| Check | Observed result |
|---|---|
| Browse both implementations | Each showed 100 listings and 34 open houses. Classic stayed out of the menu and its direct route still worked. The reviewed price for H001 remained $567,000. |
| Inspect a showing | The inspector for each implementation linked to its own minimum notice rule. Submitting a request for 23 hours returned HTTP 422. Exactly 24 hours returned 200. |
| Ask the agent about tests | The MCP server returned a source explanation, expected HTTP result, failure meaning and limits. It distinguished a static observation from an authored test without a recorded run. |
| Resolve a question | An owner opened a high-priority request from the Node inspector. An agent replied through the plugin. The owner closed it. The edit remained blocked. |
| Review before editing | The generated Codex and Claude hooks returned the same scoped link. A reviewer revised and denied a proposed reduction to 12 hours. The rule stayed unchanged. A third revision clarified the existing 24-hour cutoff. The browser recorded the decision, reviewer name, timestamp and revision. |
| Check the scope | The approved Node path became editable. The Python path and direct rule edits stayed blocked. Updating the linked operation left the approval in place. |
| Verify implementation and audit | After a Node warning change, the 23-hour request showed the new warning and 24 hours still succeeded. The test reviewed matching evidence, refreshed the guide, and checked the staged snapshot. The portable audit accepted the reviewed commit and rejected an unreviewed follow-up, even across the full two-commit range. |

## Stakeholder walkthrough on December 17

The [75 questions and answers](oceanside-realty-stakeholder-review.md) cover product policy, buyer actions and review decisions. Both apps passed the same walkthrough. Each of the 50 full policy questions surfaced the governing record in the first four results. Opening it revealed the expected wording. The test starts in the market and enters the portal through **Guide ↗**. It uses the rendered interface for answers and calls the local hooks separately to confirm enforcement.

The temporary reviewer protected **Inclusive ceiling** and **Browser storage**, bringing the count from three to five in each test product. Both edit hooks still required permission after the mapping approval. Denying a removal kept the original protection and recorded both decisions. The running Compose project retained its own data.

## Check the rule page

The disposable workspace in `tests/json-workspace.test.mjs` exercises the owner’s **Lock** and **Unlock** controls, including reload and a pending decision. Open **History** to see each change. **Business rules → Change approvals needed** shows the outstanding count. Select one to open **Review** on the rule. The test checks that declining a request removes it from the count. Unlocking a pending rule closes the request. The owner can edit directly and relocking never reopens it. It separately verifies that an agent cannot set a lock and a manual edit to a locked record fails the staged check.

## Protection fixes on December 17

An independent review showed that a local program could approve a change by copying browser headers, that linked worktrees were not covered, that a caller could change a protected rule, and that agents could not run tests. The fixes sign each decision with a passcode, judge an edit by the checkout that owns the file, cover every implementing file, and check what a command did instead of refusing it.

A real Claude Code session then completed the whole change in a disposable Oceanside Realty lab. It proposed both products' rules, waited, edited both apps after two passcode approvals, passed 14 of 14 contracts on each, updated the linked records and committed. The release audit matched both signed approvals. Two rounds of adversarial review followed. No forged approval was accepted. The reviewers did find more than 30 defects, mostly in the new command check, including ways to hide a commit and cases that moved a person's own work aside. Those that could hide a change or lose work were fixed, and [command-gate.test.mjs](../tests/command-gate.test.mjs) and `signatures.test.mjs` covered them. Version 1.10 replaced the passcode and its signatures with a typed confirmation, checked by [decisions.test.mjs](../tests/decisions.test.mjs). Codex and Gemini were checked with their documented event formats only. Windows was not tested.

## Additional local checks

On December 17, the full rerun passed 236 Node and browser tests without skips and all 11 Rust tests. Chrome failed to launch once on the first run. The full rerun used two concurrent test files. Of 25 Python checks, 23 passed and two require a private workbook and a matching private checkout and were skipped. No production or customer system was used for the Oceanside Realty runs. The Docker Compose verifier passed all 14 HTTP contracts on each architecture. Chrome also checked shortlists, photos, filtering, tour boundaries and workspace links on both running sites. These are development results. The [Fieldwork replay](fieldwork-models.md#replay-compatibility) preserves the historical answers and accounts for its changed brief metadata separately.

## Repeat it

From the software root, use Git, the Rust toolchain from the [developer guide](../contexture-developer-guide.md), Node 22.14 or newer and Python 3. Set `CONTEXTURE_CHROMIUM` to the absolute path of a Chrome or Chromium executable. The commands install Playwright Core in an isolated build directory. No paid agent session or owner secret is needed.

```sh
cargo build --locked
npm ci --ignore-scripts --prefix web
npm run build --prefix web
npm install --prefix target/oceanside-realty-browser --ignore-scripts playwright-core@1.56.1
export CONTEXTURE_PLAYWRIGHT_MODULE="$PWD/target/oceanside-realty-browser/node_modules/playwright-core/index.mjs"
export CONTEXTURE_SCREENSHOT_DIR="$PWD/target/consumer-journey"
node --test tests/consumer-journey.test.mjs tests/real-estate.test.mjs
```

Both test files must pass with zero skips. Without the Playwright variable the browser checks skip. The optional screenshot directory contains the two markets, inspector views, request thread, relationship map, selected rule connections, proposal comparison, question search, file selection, protected list and denied removal. The temporary ports and links expire after the test.

## Limits

The test feeds client-shaped events into real hook commands. It does not run paid model sessions or establish that a particular client has hooks enabled. It opens the inspector shadow root only inside the isolated test browser. All approvals are synthetic, with a disposable passcode and owner credential. A local administrator can bypass local controls. Enforce an independent review in shared delivery workflows.

Source hashes locate evidence. Recheck quoted excerpts, callers and business meaning separately. This run covers local synthetic data only. It gives no assurance for production privacy, regulated data, load capacity or customer deployments.
