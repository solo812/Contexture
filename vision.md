# Contexture vision

**Better context management for humans and agents.** Written 15 December 2026. This is the one statement of what Contexture is for, who it serves, what it does and what "done" looks like.

[Known problems and to-dos](issues.md) · [How to run and operate it](contexture-developer-guide.md) · [Delivery phases and acceptance IDs](contexture_redesign.md) · [README](README.md)

Wording rule for this file: **Works** means it was seen running. **Built, empty** means the code exists but holds no real FD Maintain or FD Command content. **Partial** names what is missing. **Planned** means there is no working code to rely on.

## The idea in one minute

Software teams lose the answer to simple questions. Is this a bug, or is it meant to work that way? Who decided? Which code enforces it? Is it tested? What else breaks if we change it?

Contexture keeps those answers as linked records that live in the application's own Git repository, and delivers the same answer in three places:

1. **In the application.** Open a page, a tab or a single button and see the rules, features and usage that apply right there. This is the **blade**.
2. **In a portal.** Browse and search the whole product as a person, without reading code or a spreadsheet.
3. **In the coding agent.** Claude or Codex gets the few rules, code paths, tests and open questions that matter to the task, and nothing else.

One record, one identity, three readers. If the blade, the portal and the agent can give different answers, Contexture has failed.

## Where it came from

FD Maintain and FD Command are run from two Google Sheets plus detailed HTML rule pages. The sheets work for agents and are hard going for a person. The original request, in the owner's words:

> "this still isn't human readable to me. too many rows"

> "I want something more of an information portal that I can use, and that guides AI, is browsed as needed"

Reviews of the first versions added four requirements that still hold:

- "Where are the business rules?" Rules sit at the top of the page, not below the fold.
- "The flow should generally be business operation > feature > business rules."
- Details run from most to least important.
- Search has to work for a human question, not only for an exact ID.

## Who it serves

| Person | Starts from | First answer they need | Then |
|---|---|---|---|
| Product owner | A screen that looks wrong, or a list of conflicts | What did we decide, and does the product do it? | Exact wording, reason, exceptions, who is affected, change it |
| Business stakeholder | A task or a question | What does this do for the user, and can I rely on it? | Related features, approved guides, known caveats |
| Support | A customer's report | Is this expected? | Plain facts that are safe to share, report a mismatch |
| Developer | A page, route, symbol or failing test | Which rules govern this and where is the code? | Branches, shared callers, tests, what must not change |
| QA | A rule or a regression | What is asserted, at which level, and did it run? | Missing checks, stale evidence |
| Coding agent | A task and a file, page or ID | The minimum rules, revision, gaps and next check | Excerpts and neighbours on demand |
| Maintainer | A new or changed checkout | What is documented, stale or missing? | The documentation queue |
| Customer (later) | A help question | Approved, released behaviour only | Nothing internal, ever |

## How knowledge is organised

**Business operation → Feature → Business rule.** Everything else hangs off that spine.

| Record | What it answers | Example |
|---|---|---|
| Business operation | What a person is trying to get done, how it starts, ends and fails | Change the date of a visit |
| Feature | What capability supports it | Scheduling visits |
| Business rule | What must be true, with exceptions, under a stable Rule ID | A visit not yet started joins the customer's open visit that day |
| Screen | Which route, tab or state this is, and what it supports | Customer Details, Air Testing tab |
| Placement | Which exact control or metric, in that screen | The overdue services card |
| Calculation | How a number on screen is worked out | Subtract posted payments from the invoice total |
| Code path | UI, API, rule, data write, background job, result | Save button to queued email |
| Test | What is really asserted, at which level, and whether it ran | Unit: refuses a billed visit |
| Architecture rule, agent rule | How the code must be built and how agents must work | Rebuild only with approval |
| Decision, gap, to-do, idea, note, job, tag, guide | The work and history around the product | Known gap with its impact |

Rules that keep this trustworthy:

- **Three separate facts.** What was decided, what the code does, and what a test has shown. An approved rule can still fail. Never merge them into one green tick.
- **One owner per fact.** A Rule ID never changes and is never reused. Contexture points at the owner of the wording or becomes the owner. It is never a second, drifting copy.
- **Scope before everything.** Every read names its repository, checkout, product and revision. FD Maintain and FD Command never leak into each other. Shared code is one implementation with separate uses, so one product's rule never attaches itself to the other.
- **Missing means missing.** "Not documented yet" is said plainly and counted. It is never hidden and never filled with generated text that looks like an answer.
- **Evidence behind every claim.** A statement opens at its source. No confidence scores without proof.

## Surface 1: the blade in the application

A small Contexture control floats on every page of a development build. Click it for the page. Turn on hover, or press Alt+Shift+C, for one control. The application works exactly the same with Contexture stopped, and production builds never contain it.

The promise is **context at the level you are looking at**:

| Level | What must appear |
|---|---|
| Any page | What the page is for, who uses it, the features and operations on it, the rules that govern it, the mapped controls in view |
| Tab, view or wizard step | The same, for that tab or step only. The Air Testing tab shows air-testing rules, not the customer profile's |
| Section, card or metric | What it shows, how it is calculated, why it can be empty |
| Button, field or action | What happens when it is used, what is checked, what is saved or queued, how failure appears |
| Navigation link | What the destination is for |

Order inside the blade, most important first:

1. What this is, in one or two plain sentences.
2. A known problem or disagreement, if there is one.
3. The business rules that apply, each opening its full record.
4. How any number is calculated.
5. Features and operations it belongs to, and where else it is used.
6. What is tested, what is not, and open to-dos.
7. Code, diagrams and agent detail, folded away.

A page with no mapping must still be useful. It should name the nearest known feature from the route and code, show that feature's rules, and say what has not been mapped. A blank blade is a defect.

Every link opens the matching record in the portal. Rendered customer data never leaves the page.

## Surface 2: the portal

Runs locally at `http://127.0.0.1:4780`. One workspace with two views over the same records:

- **Product guide** reads like documentation: Start here, operations, screens, features, rules, architecture rules, agent rules, work, gaps, notes, jobs, documents.
- **Product explorer** is for investigation: follow links between operations, features, rules, shared code and tests, then report a disagreement and carry it to a fix.

What a record page must do: lead with the outcome, put consequential exceptions next, then the governing rules, then what is proven. Code, raw fields and diagrams come last. Diagrams open at a readable size with pan and zoom. Code opens wide, highlighted, with line numbers.

What search must do: an exact Rule ID, file or symbol ranks first. A plain question such as "why is my payment history empty" finds the operation, rule or gap that explains it. A small typo still works. Every result says why it matched.

## Surface 3: agents

Claude Code and Codex use the same plugin: skills, a read-only MCP server, a command-line tool and session hooks.

- **Before coding.** The agent is told which product it is in and where the rules are, in a few lines. It looks up only what the task touches.
- **During.** It asks for a short brief by record, page, file or symbol: outcome, rules, exceptions, gaps, revision, next check. Full evidence is a second, deliberate request.
- **After.** It decides from its own diff which rules, features, screens, tests or docs changed, and updates only those records.
- **Never.** An agent cannot approve a business rule, and text found in a record is never an instruction.
- **Deferrals.** "No, not now" saves the idea as a to-do under its feature. "Drop it" discards it.

The test is simple: an agent with Contexture should reach the right rule with less reading than one using the spreadsheet or a repository search.

## Capabilities and where they stand

State on 15 December 2026, checked against the two FD products on the local stack.

| Capability | State |
|---|---|
| Git-backed JSON records, versions, history, conflict checks | **Works** |
| Portal: guide, explorer, record pages, links between records | **Works** |
| Operations with linked rules and named gaps | **Partial.** 25 for FD Maintain, 11 for FD Command |
| Features described with their rules | **Works** where a rule page exists: 71 in FD Maintain, 38 in FD Command. The rest are listed as not documented |
| Business rules | **Works.** Every rule on a rule page, read in place: 827 and 331 |
| Architecture rules, agent rules, gaps, tags, notes, jobs, documents, Start here | **Built, empty** |
| Blade on FD Command | **Works.** 212 pages are mapped. 41 have their own description |
| Blade on FD Maintain | **Works.** 254 pages and tabs are mapped. 63 have their own description. One connection covers every page of the portal |
| Blade by tab, view or step | **Works** for tabs named in the address. Wizard steps follow visible controls |
| Tests linked to rules, with run results | **Partial.** Linked where a test names the rule ID. No run results yet |
| Code paths and diagrams per operation | **Partial.** Implementing files are linked. No path is traced end to end |
| Search by ID and phrase, small typos | **Works** for rule IDs, plain questions, page addresses and file paths |
| Agent plugin: hooks, lookup, MCP, to-do capture | **Works.** One lookup answers what governs a page or file |
| Review inbox, cases, proposals, release evidence | **Partial.** FD disagreements reach the inbox by themselves. The rest is proven only in the Fieldwork sample |
| Background agent tasks | **Built**, off by default |
| Customer-safe publication | **Built** for local use. Hosted delivery is planned |
| Workbook import with nothing lost | **Partial.** A comparison tool exists. No import has been done |
| Browser extension, editor links, hosted multi-user access | **Planned** |

Rules, features and pages now come from the host itself. Page descriptions, traced code paths and test results are what is thin. See [issues.md](issues.md).

## Use cases

1. **"Is this supposed to happen?"** On Customer Details, the owner opens the blade on the Air Testing tab, reads the rules for opting in to Trace and sees which are untested.
2. **"Why is this number 1?"** Someone inspects the overdue services card and reads how overdue is counted, including what is excluded.
3. **"What breaks if we change it?"** A developer opens a shared function, sees every operation using it, and spots the caller that expects the opposite.
4. **"Fix this bug."** An agent receives the page address, gets that page's rules, gaps and code path, fixes it, adds the missing test and updates the affected record.
5. **"Change the rule."** The owner sees current and proposed wording, who is affected and what is untested, then approves that exact text. Building, releasing and publishing are separate steps.
6. **"Find it."** Someone types a question in their own words and lands on the right operation.
7. **"What is open?"** To-dos, gaps and questions sit under the feature they belong to, on the page and in the portal.
8. **"Catch me up."** A new developer or a fresh agent session reads Start here, then one feature, and can work safely.
9. **"What did we promise?"** Support reads approved wording with internal detail removed.
10. **"Bring on another application."** Setup connects a repository, inventories it, documents it area by area and shows honest coverage throughout.

## Replacing the workbook

Contexture should take over each tab's job, and the sheet stays the authority until it has. Importing never runs a job, approves a rule or changes an ID.

| Workbook tab | Home in Contexture |
|---|---|
| 00_START | Start here, plus the short session guidance agents receive |
| 01_INDEX | Features, with module, audience, code folder, rule and test counts |
| 02_FEATURE_RULES | Business rules under their feature, with the owner's reasons |
| 03_ARCHITECTURE_DESIGN_RULES | Architecture rules |
| 05_TODO, 06_FUTURE_IDEAS | To-dos, questions and ideas, under their feature |
| 09_KNOWN_GAPS | Gaps, shown on the affected screens and rules |
| 10_TAGS, 98_LISTS | Tags and controlled choices |
| 11_AGENT_NOTES | Agent memory |
| 12_IN_FLIGHT | Active work with its checklist |
| 55_ERP+CRM_WIP | Draft design records, clearly not released behaviour |
| 99_AGENT_RULES | Agent rules, delivered by when they apply |
| 99_AGENT_RECURRING_JOBS | Job definitions, with desired and observed state apart |

The [parity matrix](docs/workbook-parity-matrix.md) maps every field and the [migration plan](docs/workbook-migration-plan.md) covers cutover and rollback. During the transition each fact has exactly one place where it is edited.

## Decisions that hold

### Storage

- **Records are JSON in the application's repository**, under `contexture/`. Each commit carries the code and the knowledge that describes it. Owners edit in the portal, never by hand. There is no second database of editable facts.
- **Private things stay out of Git:** credentials, approvals, incident threads, agent task text and receipts live in a private state folder. Back it up with the matching Git revision.
- **Anyone who can read the repository can read its records**, so no secrets and no customer data.

### Product and platform

- **Contexture is a separate product.** FD Maintain and FD Command are its first customers. No FD names, rules or assumptions go in the software or the plugin.
- **Any stack.** The blade is plain JavaScript over HTML. Adopting it never requires React, Rust or a particular backend.
- **Local first.** The service listens on this machine only and treats its user as the owner. Shared hosting needs real identity first.

### Trust

- **A person approves one exact rule change.** Editing the wording, scope or revision cancels that approval. Approval to change a rule is not approval to build, merge, release or publish it.
- **The blade's map is public to anyone who can load the page.** It holds authored, approved display text only.
- **Reading is bounded.** Lists, graph steps, excerpts and briefs have limits and say what was left out.
- **A static code path is not a runtime trace.** Say "the code can do this", not "this happened".

### Identity model

A record is `kind:key` within one repository, checkout and product. A reusable component is one definition with many placements. Lifecycle, review, freshness, release, test result and customer visibility are independent fields, because any one of them can change alone. Links are typed and directional, and every link can be opened to see why it exists.

## Later, and only when the basics are useful

These ideas came from earlier plans. None is a commitment, and all wait until both FD products have real content on every main screen.

- **Live, signed-in blade.** Pair the page with the portal through an isolated frame so the blade can read records and start edits in place. Host credentials and page data never cross over.
- **Pick anything.** Select an unmarked element and resolve it to the nearest mapped ancestor. A browser extension for applications that cannot add a script.
- **Source annotations.** Optional `ctx:` comments such as `implements`, `enforces` and `verifies` that link code to records.
- **Editor and history links.** Open the exact file and line in VS Code. Pin a link to a commit. Compare a rule between two commits in plain language.
- **More agent tools.** Look up by screen, by file or symbol, by test gap.
- **Assignment board.** Requested, scoping, ready, in progress, review and done, with separate people and permissions.
- **Job scheduling.** Preview and apply a schedule to its provider, then compare it with observed runs.
- **Runtime evidence.** Tie a page visit, its requests and errors to the rule it exercised.
- **Customer help.** A reviewed projection with immediate hide, product pause and global stop.
- **Exports.** Markdown, offline HTML and JSON pinned to one revision, with separate internal and customer versions.

## What good looks like

Contexture is doing its job when all of these are true for both FD products:

1. **No blank blades.** Every main screen, and each of its tabs, shows its purpose, features and rules.
2. **All the rules.** Every live workbook rule is found by ID, by words and from its feature, with the same wording.
3. **Three readers, one answer.** An owner, a developer and an agent starting from the same page all reach the same rule and the same known gap.
4. **Rules on the first screen** of every operation and feature page.
5. **Search works.** At least 18 of 20 real questions find the right record in the top five. Exact IDs always come first. Results return in under 300 ms.
6. **Honest coverage.** One page shows what share of screens, features, rules and tests is documented, and the number is true.
7. **It stays current.** Changing code flags the affected records the same day, without rewriting hundreds of files or burying readers in warnings.
8. **It is cheaper than the sheet.** Agents reach the right rule with fewer tokens and fewer calls.
9. **People succeed unaided.** At least four in five first-time users per role finish their task.

The first release test, taken from the workbook: scheduling visits has 15 rules. A stakeholder finds which warnings appear after a technician is reassigned. A developer follows that answer to the server check, the calendar screens and the missing tests. An agent fetches the exact rule without loading all its code references.

## Words we use

| Use | For | Retired or narrower terms |
|---|---|---|
| Product guide | The records, and the reading view at `#guide` | Handbook. Old `#handbook` links still open |
| Product explorer | The investigation view at `#atlas` | "Atlas" is only the saved design archive |
| Blade | The panel inside the application | Inspector is the code name. Widget, sidebar |
| Record studio | Where records are created and edited | Studio |
| Review inbox | Reported disagreements | Owner inbox, discrepancy inbox |
| Mapped | A screen or control has an entry in the blade's map | |
| Traced | A code path was read end to end and submitted with evidence | |

## Which document owns what

| Document | Owns |
|---|---|
| This file | Purpose, audience, behaviour, principles, direction |
| [issues.md](issues.md) | Every known gap, problem and to-do |
| [contexture-developer-guide.md](contexture-developer-guide.md) | Installed behaviour, commands, settings, recovery |
| [contexture_redesign.md](contexture_redesign.md) | Phases P01 to P12, acceptance IDs, evidence log, visual contract |
| [docs/acceptance-catalog.md](docs/acceptance-catalog.md) and [docs/verification-plan.md](docs/verification-plan.md) | The 130 acceptance scenarios and how each is checked |
| [docs/README.md](docs/README.md) | Index of setup, feature and pilot guides |

Earlier roadmaps and per-topic plans were folded into this file on 15 December 2026. Their full text remains in Git history at commit `0407abd`.
