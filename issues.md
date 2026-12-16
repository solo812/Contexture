# Contexture issues

What is still missing or wrong, most important first. Updated on 15 December 2026 after the plugin started generating product knowledge itself. The target is in [vision.md](vision.md).

## Where it stands

Each refresh now reads the host's rule pages, code, tests and page routes. Nobody types rules or routes into JSON.

| FD products on 15 December 2026 | Before | Now |
|---|---|---|
| Business rules, with exact wording and ID | 34 | 827 in FD Maintain, 331 in FD Command, shared core rules in both |
| Features with a real description | 1 of 149 | 71 in FD Maintain, 38 in FD Command |
| Pages and tabs on the blade | 28 routes | 254 and 212 |
| Rules linked to the code that implements them | By hand | 92% and 72% |
| Rules linked to tests | None | 56% and 44% |

Fixed: page overviews, tabs, real feature names, rules found by ID and by plain question, the Review inbox for disagreements, the coverage report, refresh noise, unmapped pages, repeated rules on the blade, empty menus, filters and labels, the portal's restart in Docker, and the smaller defects 22 to 29.

## Open

### 1. Most pages have no description of their own

- 191 of 254 FD Maintain pages and 171 of 212 FD Command pages show their feature's summary and "No page description yet". Few templates hold a sentence that says what the page is for.
- **Next:** run **Document product**. It now starts with undescribed pages and undocumented features.

### 2. Some code has no rule page

- 46 code areas in FD Maintain and 59 in FD Command are listed as "Not documented yet". The largest are the service app, core, CMS, reference data and the department preview.
- **Next:** write a rule page in the host, or describe the feature in the portal. Some are technical folders that need no page.

### 3. Twelve rules and the product disagree

- Ten FD Maintain rules and two FD Command rules are marked as differing from the product. They now show first in the Review inbox, on Coverage and on the blade. An earlier tracing pass found them, so confirm each before changing code.
- Two FD Maintain and five FD Command saved rules also differ in wording from their rule page.
- **Needs the owner:** decide each one.

### 4. No code path has been traced end to end

- Links come from rule IDs cited in code and tests. That shows where a rule lives, not every step from button to saved data, and not that a test passed.
- **Next:** trace the most used operations first. Link results from a real test runner.

### 5. Controls named at run time are not found in source

- [Usage coverage](docs/usage-coverage.md) now reports what real use touches and the crawler does not know. On seven FD pages the remaining unknowns are fields whose names come from stored form settings, and one panel named by a custom attribute.
- **Next:** read names from stored form definitions, and the attributes of custom tags. Until then these stay listed as crawler gaps.

### 6. Workbook content that is not in the repository

- Gaps, notes, ideas, jobs, tags and work in flight exist only in the Google Sheets. Contexture cannot read them, so those sections are empty and sit behind **Add more**.
- **Needs the owner:** import them once, or leave them in the sheets.

### 7. Two portal views

- The Product guide is the default and the Product explorer is one link away. They still show the same records in two layouts.
- **Needs the owner:** keep both or merge them. Recommended: merge, with the investigation tools as tabs on a record.

### 8. Smaller items

| Problem | Checked |
|---|---|
| Native hosting has no restart after a crash or reboot. Docker does | Code |
| Notes between agents are hidden from owners by their wording. Older records mix them into "Coverage gap", so a separate field is needed | Code |
| MCP tools with no data say what to use instead. They cannot be hidden per workspace, because the tool list is fixed at startup | Code |
| Tabs filled only by JavaScript, such as Audit History, have no files of their own | Seen |
| Files with "credential" in the path are skipped for safety, so one FD Command page is missing | Seen |
| One hand-written FD Command route, `/scan/view/department`, matches no page. The page picks its view in the browser | Seen |
| The portal has no dark mode | Seen |
| Every portal edit stores a full snapshot, generated records included, in private state | Code |
| Two unused Postgres containers and volumes remain from before storage moved to Git (`contexture-local`, `contexture-plan2-verification`) | Seen |
| `tools/context_site.py` has no user-facing entry point | Code |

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
