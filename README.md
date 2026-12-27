<p align="center">
  <img src="plugins/contexture/skills/setup/inspector/contexture-inspect.svg" width="64" height="64" alt="">
</p>
<h1 align="center">Contexture</h1>
<p align="center"><strong>A Better Way for Humans & AI to Share Context</strong></p>
<p align="center">
  Replace scattered context files with one living product guide in Git.<br>
  People read it in the running app, coding agents read it over MCP, and the rules that matter are protected from accidental change.<br>
  Business rules, features, screens, code and tests, linked together.
</p>
<p align="center">
  <a href="#get-started-in-three-steps"><img alt="Install Contexture" src="https://img.shields.io/badge/Install%20Contexture-285DCD?style=for-the-badge" height="30"></a>
  <a href="https://contexture.tools/"><img alt="Documentation" src="https://img.shields.io/badge/Documentation-285DCD?style=for-the-badge" height="30"></a>
  <a href="https://discord.gg/JH9fq9tNr"><img alt="Join Discord" src="https://img.shields.io/badge/Join%20Discord-5865F2?style=for-the-badge&amp;logo=discord&amp;logoColor=white" height="30"></a>
  <a href="#contributing"><img alt="PRs welcome" src="https://img.shields.io/badge/PRs-welcome-122D70?style=for-the-badge" height="30"></a>
</p>

<p align="center">
  <sub><strong>English</strong> · <a href="docs/readme/es.md">Español</a> · <a href="docs/readme/pt-BR.md">Português (Brasil)</a> · <a href="docs/readme/fr.md">Français</a> · <a href="docs/readme/de.md">Deutsch</a> · <a href="docs/readme/ja.md">日本語</a> · <a href="docs/readme/zh-CN.md">简体中文</a></sub>
</p>

<p align="center">
  <a href="assets/diagrams/before-after.svg"><img src="assets/diagrams/before-after.svg" width="820" alt="Before: rules are spread across seven Markdown files, coding agents act on whatever they read, and an unintended rule change hides in a 15,204-line pull request. After, with Contexture: a locked rule makes the agent ask first and a person approves or denies, while a change to an unlocked rule goes ahead and is shown for information."></a>
</p>

## The problem

As teams hand more of the work to AI agents, **what gets shipped is only as good as the context behind it**. Before anyone changes the software, a person or an agent has to know the business rules, the features, the UI flows and what changed recently.

Today that context lives in **dozens of Markdown and HTML files** scattered across the repository, plus a spreadsheet or two and whatever is in someone's head. It starts as a help and becomes a liability:

- **Nobody can read it.** Finding a passage and checking whether it is still true takes longer than making the change. Long files get skimmed, so exceptions get missed.
- **It gets forgotten.** People and agents stop updating the files. Copies of the same rule diverge, and missing documentation is invisible.
- **Stale context does damage.** The next agent reads an outdated file as the truth and builds the wrong behavior with confidence.
- **Agents load too much or too little.** They read whole files, spend tokens on unrelated detail, and a fresh session misses the exception a teammate overlooked yesterday.
- **Nothing connects.** A rule doesn't point to the screen it governs, the code that enforces it or the test that proves it. Nobody can say for certain what a button does.
- **Nothing is protected.** A critical rule is one more paragraph in a file. An agent can change the behavior behind it, and the reviewer has no easy way to tell.

## What Contexture gives you

Contexture generates and maintains **one shared product guide in Git**, made of structured, linked records instead of loose prose. Product owners write rules in plain language. Developers connect them to code and tests. AI agents retrieve exactly the records a task needs, in every session.

<p align="center">
  <a href="assets/diagrams/one-guide.svg"><img src="assets/diagrams/one-guide.svg" width="820" alt="Scattered, stale and duplicated context files are replaced by one Contexture product guide in Git. It links business operations, features and business rules to screens, code, tests and gaps. The running app, the portal and the coding agent read the same record."></a>
</p>

Together these give your team a cleaner way to understand the product today and keep that understanding as it changes:

| | What you get | How |
|---|---|---|
| **Organized** | One home for what the product does and why | Typed, linked records with stable IDs follow **business operation → feature → business rule**. Screens, calculations, code paths, tests, integrations, gaps and to-dos hang off that spine. |
| **Readable** | Anyone can find the answer without reading code | Hover a page, tab, card or button in the running app to see the rules behind it. Browse and search the whole guide in the portal. |
| **Current** | The guide keeps up with the code | Records are versioned with the code they describe. An optional refresh runs after each commit, agents update the records their diff touched, and disagreements go to a person. |
| **Agent-ready** | Agents start from the right facts | A read-only MCP server returns a short brief with the relevant rules, exceptions, gaps, code paths and the next test to run. |
| **Protected** | Critical rules don't change by accident | Lock a rule, and an agent's edit to it or to the code behind it stops for review. Only a person can approve. |
| **Reviewable** | AI work is quicker to check | A proposed change states what changes, why and who is affected. The exact wording, files and test evidence are one click away. |

### One record in three places

| Where | Who it's for | What happens |
|---|---|---|
| 🔍 **In your running app** | Everyone | Toggle context hints on, hover any page, tab, card or button, and read the rules, features and tests behind it. No digging through files. |
| 🗂️ **In the portal** | Product owners, support, QA, stakeholders | Browse, search and edit the whole product guide like documentation, then follow links from operations to rules to shared code and tests. |
| 🤖 **In your coding agent** | Codex, Claude Code, Gemini CLI | A built-in read-only MCP server returns a short brief: the relevant rules, exceptions, gaps, code paths and the next test to run. |

**One record, one identity, three readers.** A product owner, a developer and an agent starting from the same screen reach the same rule and the same known gap. Now everyone can point to the same action and use the same words to discuss it.

### Why it beats a folder of context files

| | Scattered Markdown and HTML | Contexture |
|---|---|---|
| **Structure** | Free-form prose, a different style per author | Typed, linked records with stable IDs |
| **Finding an answer** | Grep, skim and hope | Search by plain question, rule ID, page address or file path |
| **Readable by people** | Only if you know where to look | A portal plus hints right on the screen you already know |
| **Agent context** | Whole files, wasted tokens | A scoped brief, with full evidence on request |
| **Decided vs. built vs. tested** | Blurred into one paragraph | Three separate facts, so an approved rule can still show a failing test |
| **Missing knowledge** | Invisible | Shown plainly as "not documented yet" and never filled in with guesswork |
| **Keeping current** | Drifts silently | Optional refresh after each commit; disagreements go to a review inbox |
| **Stale information** | The next agent reads it as the truth | Evidence is rechecked when its source changes, and a person settles the difference |
| **Critical rules** | One more paragraph anyone can overwrite | Lockable, with a signed human approval before an agent changes them |
| **Reviewing AI work** | Read the diff and guess the intent | The proposal states what changes, why and who is affected |

## How it works

1. **Install** with one command in your app's repository. Contexture runs the portal and API locally in Docker and registers the plugin with your coding agent.
2. **Document.** Ask your agent to document an action, a screen or a whole area. It traces the UI to the backend, finds the tests and proposes records. You review them before anything is written.
3. **Commit.** Records are JSON under `contexture/` in your repository, so knowledge is reviewed, versioned and branched with the code it describes. No secrets or customer data go in.
4. **Use it everywhere.** Turn on hints in your development build, browse the portal, and let every agent session pull a scoped brief over MCP.
5. **Keep it alive.** As the product changes, agents update only the records their diff touched. Disagreements between the app and the guide go to review, and a person decides. **Agents cannot approve a protected rule. Each decision is signed with a passcode only a person knows.**

Contexture is **local-first** and works with **any stack**: the inspector is plain JavaScript over HTML, loads only in development builds and never ships to production. Your app works exactly the same with Contexture stopped.

## Get started in three steps

Contexture installs into **your application's Git repository**. You don't need to clone this repo.

**You need:** Node.js 22.14+, Docker (Compose v2), Git, and optionally Codex, Claude Code or Gemini CLI signed in for agent support.

**1. Install.** From the root of your app, with Docker running:

```bash
npx @solo812/contexture up
```

It asks nothing. When you see **Contexture is running at http://127.0.0.1:4780**, open the address it prints. Run the same command on any computer and in any project. Each checkout gets its own containers and a free port.

**2. Check it.**

```bash
npx @solo812/contexture doctor
```

**3. Document your first feature.** Reopen your coding agent in the app repository and ask:

```text
Use Contexture to document the Save booking action. Trace the button to the
backend and find the tests that cover it. Show me the proposed changes
before writing anything.
```

Review the records and commit `contexture/`. When a teammate with the plugin opens the project, their coding agent offers to set it up. Anyone else runs the same command.

[Full setup guide](docs/get-started/README.md) · [Install without npm](docs/manual-install.md) · [Start, stop and upgrade](docs/operations.md) · [Try the Fieldwork demo](examples/monorepo/README.md#run-the-whole-example) · [Developer guide](contexture-developer-guide.md)

## See what an action does

In the fictional Oceanside Realty app, a buyer wants to tour a home at 10 a.m. tomorrow. It's 10 a.m. today. **Why can't the agent book that time?**

Use the toggle to **turn context hints on or off**. Hover over the listings to see the rules for the whole group, or inspect **Schedule a showing** on a single card. The inspector names the **Minimum notice** rule, shows that the product and the rule disagree, and links to the code and tests.

<p align="center">
  <a href="assets/screenshots/oceanside-real-estate-inspector.png"><img src="assets/screenshots/oceanside-real-estate-inspector.png" width="720" alt="Illustration showing Contexture markers on navigation, search, the listings group and each of three homes. The inspector explains the 24-hour notice rule."></a>
</p>

<p align="center"><sub>This illustration shows all inspection points together. In the app, hover to reveal each icon. Select the image to enlarge it.</sub></p>

### What happens on the server?

The calendar in the illustration asks for *more than* 24 hours. The **Minimum notice** rule says *at least* 24 hours. Follow the rule into the booking code to see what the server would do if the request reached it.

<p align="center">
  <a href="https://contexture.tools/showcases/#a-showing-exactly-24-hours-away"><img src="assets/screenshots/oceanside-real-estate-backend.png" width="720" alt="The booking API rejects 23 hours of notice with HTTP 422 and accepts exactly 24 hours with HTTP 200."></a>
</p>

The booking API rejects 23 hours of notice with HTTP 422 and accepts exactly 24 with HTTP 200. A test at 25 hours alone would miss the calendar bug.

[Try all three times](https://contexture.tools/showcases/#a-showing-exactly-24-hours-away) · [Node code](examples/real-estate/apps/node/api/tours.mjs) · [Python code](examples/real-estate/apps/python/tours.py) · [Boundary test](tests/consumer-journey.test.mjs)

## Protect the rules that matter

Most rules should stay easy to change. A few must never change by accident. **Lock** those. An agent's edit to a locked rule, or to the files that implement it, is stopped, and the agent proposes the change instead. A person reads the proposal in business language and approves or denies it.

An unlocked rule keeps moving. The agent changes it as needed, the new wording is recorded as a rule revision, and you verify it later under **Review changes**, with the current and proposed wording side by side.

<p align="center">
  <a href="assets/diagrams/rule-protection.svg"><img src="assets/diagrams/rule-protection.svg" width="820" alt="An agent edits a rule or the code behind it. For a locked rule, the edit is stopped with a link to the rule's review, the agent proposes what changes, why and who is affected, a person approves or denies with a private passcode, and approved work continues for up to 24 hours. For an unlocked rule, the edit goes ahead, the new wording is recorded with its reason, and the owner compares current and proposed wording later in Review changes."></a>
</p>

**Only locked rules need approval.** Choose **Lock** to protect a rule from accidental changes. **Unlock** lets the rule evolve. Neither action requires a passcode.

In the Oceanside Realty demo, the showing desk needs to decide whether buyers can book with 12 hours of notice instead of 24. **Business rules → Change approvals needed** opens the list of outstanding decisions. Select a rule to see the proposal, who it affects and what to check. **History** keeps earlier decisions on the same page.

[![A locked Oceanside Realty business rule with the proposed notice period, business impact, and approval controls](assets/screenshots/oceanside-realty-review.png)](assets/screenshots/oceanside-realty-review.png)

[How rule approvals work](docs/change-approvals.md) · [Where approver names come from](docs/change-approvals.md#who-can-approve-a-change) · [Check the guide before deployment](docs/deployment.md)

The product map groups real connections by business area. From the development inspector, **New request** opens a private thread for a question, enhancement or required change. Agents can reply. Owners prioritize and close the work. Open **Tests** to see what each recognized case checks, where an assertion can fail and which results remain unverified.

| [Product map](assets/screenshots/oceanside-realty-map.png) | [Business rule](assets/screenshots/oceanside-realty-rule.png) |
| --- | --- |
| ![Oceanside Realty business areas and links](assets/screenshots/oceanside-realty-map.png) | ![Current wording, lock status and the pending request for a showing](assets/screenshots/oceanside-realty-rule.png) |
| [Inspector in a running app](assets/screenshots/oceanside-realty-blade.png) | [Test explanation](assets/screenshots/oceanside-realty-generated.png) |
| ![Live listing search with rule filter](assets/screenshots/oceanside-realty-blade.png) | ![Source checks and limits on a showing test](assets/screenshots/oceanside-realty-generated.png) |

**Where protection applies.** Enable the local agent integration and the client's hooks. Set an approval passcode before agents start, and commit `contexture/approvers.json`. List every file that implements a rule, including shared services. A separate editor, an unsupported tool or an unlisted caller can bypass a local hook. Use the [staged and release checks](contexture-developer-guide.md#verify-the-implementation-and-release) plus independent merge review. Never share the passcode with an agent.

## Inside the Contexture portal

The inspector answers questions while you use the app. In the portal, you write the rules, see where they apply and review proposed changes. Select any screenshot to enlarge it.

### Find the rule behind a workflow

In **Business Operations**, filter by functional area, role or screen to find **Book a visit**. Open **Minimum notice** in **Business rules** to see the approved wording and every operation it governs.

<p align="center">
  <a href="assets/screenshots/oceanside-real-estate-operations.png"><img src="assets/screenshots/oceanside-real-estate-operations.png" width="350" alt="Oceanside Real Estate · Business operations"></a>
  <a href="assets/screenshots/oceanside-real-estate-business-rules.png"><img src="assets/screenshots/oceanside-real-estate-business-rules.png" width="350" alt="Oceanside Real Estate · Business rules"></a><br>
  <sub>Business operations &nbsp; · &nbsp; Business rules</sub>
</p>

### See what else a change affects

**Screens and placements** connects **My listings** to the booking workflow. **Feature explorer** shows that scheduling and rescheduling share the same two rules. A change to the notice period needs tests for both.

<p align="center">
  <a href="assets/screenshots/oceanside-real-estate-screens.png"><img src="assets/screenshots/oceanside-real-estate-screens.png" width="350" alt="Oceanside Real Estate · Screens and placements"></a>
  <a href="assets/screenshots/oceanside-real-estate-features.png"><img src="assets/screenshots/oceanside-real-estate-features.png" width="350" alt="Oceanside Real Estate · Feature explorer"></a><br>
  <sub>Screens and placements &nbsp; · &nbsp; Feature explorer</sub>
</p>

### Ask an agent to review a change

In **Agent tasks**, draft a question about shortening the notice period and attach the **Minimum notice** record to include its evidence. With a provider configured, run the task once or whenever the record changes, then review the result.

<p align="center">
  <a href="assets/screenshots/oceanside-real-estate-tasks.png"><img src="assets/screenshots/oceanside-real-estate-tasks.png" width="460" alt="Oceanside Real Estate · Agent tasks"></a><br>
  <sub>Agent tasks</sub>
</p>

### Your agent, already briefed

[Connect Claude Code, Codex or Gemini CLI](docs/mcp/README.md) to Contexture’s read-only Model Context Protocol (MCP) server. Try asking your agent about a documented rule.

> *Which features use the minimum notice rule, and what tests cover them?*

It finds the relevant records, source excerpts and test evidence on its own, without you tracking down files or pasting them into a prompt. People manage records and review changes in the portal.

## Self-evolving documentation

Imagine the team changes the minimum notice from 24 hours to 12. A product owner updates **Minimum notice** once. Everyone who opens **Schedule a showing** or **Reschedule a showing** follows the link to the same decision. A developer checks both calendars, and a coding agent uses that rule to propose tests for the new cutoff.

With automatic refresh enabled, each commit updates the links between rules, code and tests. When the app and the guide disagree, anyone inspecting the feature can flag the difference for review. The team decides whether to change the behavior or the rule.

Run [Audit product](contexture-developer-guide.md#audit-the-product-guide) with `$contexture:audit-product` to check every registered product for omitted features, stale descriptions, broken links and outdated evidence. Ask it to repair verified gaps if you want edits. An owner can override documentation checks for a hotfix in **Coverage**. The report keeps the outstanding work visible.

## What's included

### For product owners, stakeholders and nontechnical teams

All of these are authored and managed right in the product. No code required.

| Feature | What you gain |
|---|---|
| **Functional areas and features** | Group related features and see where people use them. |
| **Business operations** | Describe each workflow, who performs it, how it starts, ends and fails. |
| **Business rules** | Write a rule once under a stable ID and link it to every feature it governs. |
| **Rule locks and approvals** | Lock a critical rule, then approve or deny each proposed change with a signed decision and a history. |
| **Third-party integrations** | Explain what data a service receives and what happens if it fails. |
| **Screens and calculations** | Know what each page and tab is for and how every number on it is worked out. |
| **In-app context hints** | Toggle hints to see the rules behind a screen, section or button. |
| **Review inbox** | Compare reported behavior with the agreed rule, and approve the exact wording of a change. |
| **Gaps, to-dos and ideas** | Keep open questions under the feature they belong to, not in a separate tracker nobody reads. |

### For developers and coding agents

| Feature | What you gain |
|---|---|
| **Approved rules as the starting point** | Agents start from approved rules and known exceptions instead of guessing from code. |
| **Built-in MCP server** | Agents search the current workspace by question, rule ID, page address or file path. |
| **Shared agent context** | Codex, Claude Code and Gemini CLI get the same decisions, source references and tests. |
| **Pre-edit protection** | A supported agent write to a locked rule's files stops and links to the review. A release audit catches what a local hook misses. |
| **Development inspector** | Trace a page, view, component or region to its rules, call path and tests while you use the app. |
| **Automatic documentation** | Enable the optional [post-commit hook](contexture-developer-guide.md#plugin-and-skills-index) to [refresh reference docs](contexture-developer-guide.md#what-every-refresh-generates) after each commit. |
| **Architecture and sequence diagrams** | Explore system structure and generate diagrams from documented steps and traced calls. |
| **Change impact** | See every feature that calls a shared function before you edit it. |
| **Test coverage** | See which rules have tests and where a regression could go unnoticed. |
| **Agent tasks** | With a provider configured, request analysis on demand or when a record changes. |

### From one developer to a large organization

| Who uses it | How shared context helps |
|---|---|
| **Solo developer** | Pick up where you left off, even in a brand-new AI session. Your decisions and tests stay with the code. |
| **Small team** | Give product, engineering and support one place to check expected behavior and settle conflicting reports. |
| **Large organization** | Keep each product's rules separate, trace shared code across features and onboard new teams through versioned guides in Git. |

## Run Oceanside Realty in Docker

[Oceanside Realty](examples/real-estate/README.md) ships the same fictional market as a Node client-rendered app and a Python server-rendered app. Each product includes 100 listings, 34 open houses, 10 authored features, 100 rules and three protected decisions with simulated histories. The development inspector, Codex and Claude launchers and MCP bridge point to a disposable Git workspace.

From the software checkout, use Node 22.14+, Git and Docker Compose v2. Run preparation once.

```sh
cd examples/real-estate
node scripts/prepare.mjs
docker compose --env-file .lab/compose.env up --build --wait
node scripts/verify.mjs
```

Open [Node](http://127.0.0.1:24980/), [Python](http://127.0.0.1:24981/) and the [portal](http://127.0.0.1:24982/). Try 23 and 24 hours of showing notice. Follow the [browser verification report](docs/verification-1.4.md) to reproduce the full review and see an unapproved follow-up commit fail. The [Fieldwork monorepo](examples/monorepo/README.md) exercises shared services across product boundaries. The [evaluation guide](docs/evaluation.md) covers source authority, retiring a route, privacy, backup, recovery and gradual adoption.

To open a demonstration review directly from the same directory, run `node scripts/agent.mjs protect node --input "$PWD/notice-proposal.json"` on a fresh lab. The resulting link opens a pending proposal for the Node product. The original rule stays in place until a human decides.

## Contexture is built with Contexture

Contexture's own development runs under its own Contexture instance. The product guide in [`contexture/`](contexture/products/contexture/) holds the rules, features, tests and decisions for this codebase, and coding agents working here look them up before they edit. A locked rule stops an edit to the code that implements it until the owner approves. Implementation decisions are recorded for the owner to review afterwards.

Try it in this checkout:

- `node tools/self.mjs lookup "human review"` finds the rule behind a topic.
- `node tools/self.mjs guard src/api/protection.rs` shows whether a locked rule holds a file.
- `node tools/self.mjs decisions` lists [implementation decisions for owner review](docs/decisions-1.4.md).
- `node tools/self.mjs check` verifies the guide against the source.

## Contributing

**PRs welcome!** If you have ever lost an afternoon to a stale context file, come help us build something better.

- 🐛 Found a bug? [Open an issue](https://github.com/solo812/Contexture/issues/new/choose) with a small reproduction using fictional data.
- 💡 Have an idea? Start a thread in [Discussions](https://github.com/solo812/Contexture/discussions) or say hello on [Discord](https://discord.gg/JH9fq9tNr).
- 🔧 Ready to code? Read [CONTRIBUTING.md](CONTRIBUTING.md), pick an issue, and open a pull request against `main`. Docs, translations, examples and new stack integrations are all great first contributions.

[Ask a question](https://github.com/solo812/Contexture/discussions) · [Report a security concern](SECURITY.md) · [Releases](https://github.com/solo812/Contexture/releases)

---

<p align="center"><sub>© 2026 solo812 · <a href="LICENSE">AGPL-3.0-only</a></sub></p>
<p align="center"><sub>For commercial licensing, partnerships or other business enquiries, email <a href="mailto:contexture812@gmail.com">contexture812@gmail.com</a>.</sub></p>
