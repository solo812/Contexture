# Contexture issues

Every known gap, problem and to-do, most important first. Checked on 15 December 2026 on the local stack and in the code. Nothing here has been fixed yet. The target is in [vision.md](vision.md).

**How each was checked:** **Seen** means seen on a running screen or in a tool's answer. **Code** means confirmed by reading code or data. **Suspected** means likely, not reproduced.

## Why it only partly works

**The software is mostly built. The knowledge was never loaded into it, and nothing reports that.**

| What | Workbooks | Contexture | Share |
|---|---|---|---|
| Business rules, FD Maintain and shared core | 746 | 22 | 3% |
| Business rules, FD Command | 144 | 12 | 8% |
| Features with a real description and rules | Every feature listed in 01_INDEX | 1 of 149 | Under 1% |
| Architecture rules, agent rules, gaps, tags, notes, jobs | Hundreds of rows | 0 | 0% |
| Source areas traced | | 0 of 1,180 | 0% |

FD Command looks better than FD Maintain for one reason: its blade has page descriptions. FD Maintain's has none.

| Blade content | FD Command | FD Maintain |
|---|---|---|
| Mapped routes | 18 | 10, one of which cannot load the blade |
| Routes with a page overview | 18 | **0** |
| Screen and feature entries | 118 | **0** |
| Explained calculations | 35 | 0 |
| Rule entries | 95 | 93 |

## P1: what the owner sees is wrong or empty

### 1. Every FD Maintain page says "No page overview has been mapped yet"

- **Seen** on Customer Details, its Air Testing, Contacts and Email communications tabs, Customers, Work Queue and Air Testing reports.
- **Cause:** the page overview needs an entry with no placement. All 139 entries in `contexture/inspector/fd-maintain/inspector.json` are tied to a control. The product guide already has 26 FD Maintain screen records, Customer Details included. They were never put in the map.
- **Fixed when:** every mapped FD Maintain route opens with its purpose, features and rules, as FD Command's Checks page does.

### 2. The blade ignores the tab you are on

- **Seen:** `Customers/Details/604?view=air-testing` shows 0 rules. The workbook holds 17 rules for air testing alone.
- **Cause:** routes match on the path only. The `view` value is never read. Tab context appears only if a marked control happens to be visible, and the Air Testing tab has none.
- **Needs:** a way to map a view, tab or step to its own overview, features and rules.
- **Fixed when:** each Customer Details tab shows its own rules and not its neighbour's.

### 3. Features are placeholders

- **Seen:** the Customers feature reads "Source map for Customers. The feature behavior needs review." with 0 rules. So do 148 of 149 features across both products.
- **Cause:** a refresh creates one record per source folder and lists its files. Nothing writes the description or links the rules afterwards.
- **Fixed when:** a feature shows its plain summary, operations and rules, and placeholders are counted as undocumented instead of listed as features.

### 4. There is no way to load the rules that already exist

- **Code:** no command turns the workbook or the HTML rule pages into rule records. The workbook tool produces private drafts only. Bulk import refuses every new business rule ("create each new business rule through owner review") and refuses to replace any feature a refresh created.
- **Impact:** the owner would have to approve about 856 rules again, one by one, though they are already approved.
- **Needs an owner decision:** accept existing Live rules in one reviewed import that keeps their IDs, wording and reasons, or have Contexture read them from the rule pages without copying.
- **Fixed when:** all 890 rules are found by ID, with the same wording, under the right feature.

### 5. Feature names do not match the workbook

- **Code:** the workbook splits features by use case, for example `service-model-schedule-visits`. Contexture names them after folders, so there is one `service-model`, plus catch-alls such as `products` (817 files) and `core` (449 files).
- **Impact:** rules have no correct feature to attach to. 23 of the 25 FD Maintain operations point at the single `service-model` feature.
- **Fixed when:** Feature IDs match 01_INDEX in both products.

### 6. Twelve rules are marked as not matching the product, and nobody was told

- **Code:** 12 of the 34 rules say "The product differs from the rule page. The owner decides which is right." The Review inbox shows no reports.
- **Examples:** the resend rule says any sent or failed email can be resent, and the code was found to differ. The missed-visit rule says every booking screen asks, and the Air Testing booking does not.
- **Not checked again here.** These are the earlier tracing agent's findings. Confirm each one before treating it as a bug.
- **Which rules:** the ten FD Maintain rules are APPOINTMENT-CHANGED-EMAIL, APPOINTMENT-CONFIRMATION-COMBINED-LINK, APPOINTMENT-NOTICE-HISTORY, CONFIRMAPPOINTMENTS-BUSINESS-RULES-SM-010, RECORDED-EMAIL-PREVIEW, RESCHEDULESERVICE-BUSINESS-RULES-SM-017, RESEND-RECORDED-EMAIL, SCHEDULEVISITS-BUSINESS-RULES-SM-005, SERVICE-DATE-SAME-DAY-COMBINATION and SM-013-MISSED-APPOINTMENT. The two FD Command rules are CMD-ACCESS-009 and CMD-ACCESS-010. Each record's "Conditions checked" field names the file and line.
- **Fixed when:** a disagreement reaches the Review inbox by itself and shows first on the rule, the operation and the blade.

### 7. Some screens can never show the blade

- **Seen:** Dispatch & Service Center has no Contexture control, although 17 entries are mapped to it.
- **Cause:** the loader is in the office layout and one product editor window. Dispatch uses the technician layout. `docs/ui.html` in the host leaves out technician, sign-in, customer, print and Global Administration pages on purpose.
- **Needs an owner decision:** include the technician workspace, Dispatch and Global Administration on the local stack, or remove the Dispatch mapping.

### 8. The portal was down, and nothing restarts it

- **Seen:** `127.0.0.1:4780` refused connections at the start of this review. Blade links led nowhere, and agent tools answered only "contact the local Contexture service". It was restarted by hand from the installed build.
- **Cause:** the service is a detached process. Nothing brings it back after a crash, logout or reboot. "Open Contexture" does not start it either.
- **Fixed when:** it starts at login, recovers by itself, and a failed lookup says how to start it.

## P2: coverage, search and trust

### 9. Most screens are not mapped, and nothing says so

- **Code:** 28 routes are mapped in total. The two products have about 195 and 181 page views, a rough count that includes shared pages.
- No check compares the application's real pages with the map, or requires a page overview. Issue 1 passed every existing check.
- **Fixed when:** a build reports mapped, unmapped and overview-less pages, and one coverage page shows the number.

### 10. Blade maps are written by hand

- **Code:** installation writes an empty map. No tool fills it from the screen, feature and rule records, so the same fact is typed twice and drifts.
- **Fixed when:** the map is generated from the records, and hand entries only add placement detail.

### 11. An unmapped page is a dead end

- **Seen:** it shows "Business rules · 0" and a link to the portal's front page. "0 rules" reads as "no rules apply", which is false.
- **Code:** two routes that match equally well show the same message, so a mapping mistake looks like a missing page.
- **Fixed when:** the blade says "not documented yet", offers the nearest feature, and reports a tie as an error.

### 12. Search fails the questions people ask

- **Seen:** these all returned nothing: "why is the air testing tab empty", `CUS-MERGE-001` and `TRACE-SETUP`. "opt out of Trace" returned unrelated scheduling records.
- **Cause:** mostly missing records. Full-sentence questions also fail by design, because every word must match. Command-line results all share the same rank and reason ("Handbook match").
- **Code:** the agents' own helper does find `CUS-MERGE-001`, because it reads the rule pages. The portal does not use that source.

### 13. Refreshing creates noise, not knowledge

- **Code:** any change to a file in a feature's folder adds a version and a "378 files to 378 files" history line. The `products` feature is at version 43, and FD Maintain features hold 284 such lines.
- The end-of-turn hook rewrites tracked files after ordinary coding. The last commit changed 21 generated files.
- 104 of the 149 features now say "Source inputs changed", so the warning means nothing.
- **Suspected:** switching between committed and uncommitted refreshes flips these versions back and forth.
- **Fixed when:** history records changes in meaning only, and file fingerprints live outside the feature record.

### 14. Nothing is traced

- **Seen:** Indexing shows "0 of 746 items traced" for FD Maintain. FD Command has 434 more.
- So every record shows "No execution path has been traced", Shared code is empty, and no record offers a code path or diagram.

### 15. Tests are not connected to rules

- **Seen:** rule pages say "No individual test is linked to this record", and Test cases shows 0 of 22 rules with mapped assertions. The workbook has test counts for every rule.
- The blade holds 172 written checks, shown only on single controls. The page view says "Test coverage · 0 written" even where its controls have some.

### 16. Agents get empty briefs

- **Seen:** a brief for Air Test Imports returned the placeholder text, no rules and no next check. `search_catalog` found nothing for "air test", because no catalog was ever published for the FD products.
- Agents still read the workbook for real answers, so Contexture adds about 850 tokens at session start and 250 per message on top.
- **Fixed when:** the tools read the same records as the portal, tools with no data are hidden, and one lookup answers "what governs this page or file".

### 17. Rule wording has already drifted

- **Code:** five of the 34 rule records say "The sheet has newer wording from another branch."
- **Needs an owner decision:** which of the workbook, the rule pages and Contexture owns the wording, for now and after cutover.

## P3: usability

### 18. Tracer notes are shown as product information

- **Seen** on "Change the date of a visit": "Customer notices that follow a date change belong to the appointment notice tracer." Other records say "sit in files not opened for this trace". An owner cannot act on that.
- **Fixed when:** notes between agents stay in the agent view, and a gap says what the user might experience.

### 19. Filters and labels are hard to read

- **Seen:** the Role filter lists sentences and code names, such as "Administrator (SchedulingQueueController)". A value containing a semicolon is split into nonsense choices.
- Products show as "Fd Maintain" and "Fd Command", with a long checkout code beneath.
- Rule titles keep codes, as in "MISSED-APPOINTMENT — Missed appointments come up when booking".

### 20. The blade repeats itself

- **Seen:** "Set whether a customer must confirm appointments" is listed three times on Customer Details, "Find equipment" twice on Equipment, and "Navigation group" on every FD Command page.
- "Applies to" lists of up to twelve controls push the next rule off the screen.
- A broad rule such as Station scope is the only rule on several pages, which hides that the page's own rules are missing.

### 21. Two views and twelve empty menus

- Product guide and Product explorer show the same records with different menus and layouts. A newcomer has no reason to pick one.
- Start here, Capture coverage, Architecture rules, Agent rules, Gaps, Tags, Notes, Design library, Jobs & triggers, Repository documents, Shared code and Documents are all empty. Each empty page suggests adding a record by hand.
- **Needs an owner decision:** keep both views or merge them.

## P4: smaller defects

| # | Problem | Checked |
|---|---|---|
| 22 | "Copy change request" always sends the first control's placement, even when another record is selected | Code |
| 23 | The documented `data-ctx-record` marker can never match, because it is looked up as a placement | Code |
| 24 | A bad allowed-address setting is reported as "1 must be a local (loopback) origin" | Code |
| 25 | `contexture refresh` and `watch` fail in a two-product repository unless `CONTEXTURE_PRODUCT` is set. The optional commit hook hides the failure | Code |
| 26 | The refresh script and the service use different locks, so a refresh can collide with a portal edit | Suspected |
| 27 | A blade built in a Git worktree links to a workspace the portal does not know | Suspected |
| 28 | To-dos vanish from the blade, with no message, when the checkout is reached through a symbolic link | Suspected |
| 29 | The blade served in both apps is 0.14.1 and the plugin is 0.14.2. The files are identical today, and nothing warns when they are not | Code |
| 30 | Two unused Postgres containers and volumes remain from before storage moved to Git JSON (`contexture-local`, `contexture-plan2-verification`). Their launch folder, `~/Code/Contexture`, no longer exists | Seen |
| 31 | `tools/context_site.py` (545 lines) has no user-facing entry point. The old catalog and proposal screens cannot be reached for either FD product | Code |
| 32 | The blade script is copied in six or more places, and the `tools/` copy is kept in step by hand | Code |
| 33 | Versions disagree: 0.14.2 in the plugin, 0.1.0 in Cargo and the portal, 0.15.0 planned for the first release | Code |

## To-dos carried over

**Deferred by the owner on 13 December 2026, from the former `todo.md`:**

- [ ] **Human usability study.** Five unfamiliar people in each of seven roles, using the [study worksheet](docs/fieldwork-study.md). Agree on success criteria first. Repeat high-risk tasks after fixes.
- [ ] **Claude and Codex cost accounting.** Compare the three context modes with documented usage costs, using the [CLI measurements](docs/fieldwork-models.md). Keep unreported Codex costs unknown.

Keep [P12.4](contexture_redesign.md#p12) partial until both are complete. Neither blocks the work above.

**Proven only in the Fieldwork sample, never on a real product:**

- [ ] Link rules to results from a real test runner.
- [ ] Have an owner approve a real business rule in Contexture, end to end.
- [ ] Take one real disagreement from report to release.
- [ ] Back up and restore the private state together with its Git revision.
- [ ] Reconcile both workbooks row by row, then cut over with a rollback.

**Documentation:**

- [ ] Phases P01 to P11 are marked "Verified", but only against fixtures or the sample. Add a separate status for real products, so "verified" stops hiding the gaps above.
- [ ] `contexture_redesign.md` still mixes the delivery log with the design contract. Split or trim it once P12 closes. Tests and the phase helper read its headings.
- [ ] The translated setup guides are shorter than the English one and have drifted.
- [ ] A comment at the top of `contexture-blade.js` names the retired `docs/host-embedding-plan.md`. Change it with the next blade update, because the file is copied into each host.

## Questions for the owner

1. **Rules (4, 17):** import approved rules in one batch, or read them in place from the rule pages? Recommended: read them in place until cutover, so nothing is copied and nothing drifts.
2. **Screens (7):** should Dispatch, the technician workspace and Global Administration show the blade on the local stack? Recommended: yes for Dispatch first.
3. **Portal (21):** one view or two? Recommended: one, with the investigation tools as tabs on a record.

## Suggested order

1. Show the existing rules and real feature names in Contexture (3, 4, 5).
2. Generate page and tab overviews from those records (1, 2, 10, 11).
3. Add the coverage check, so an empty page can never pass unnoticed again (9).
4. Keep the portal running (8), stop the refresh noise (13) and surface the twelve disagreements (6).
5. Fix search and agent briefs on top of real content (12, 16). Then tests and tracing (14, 15), then the usability items.
