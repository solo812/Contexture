# Oceanside Realty

Oceanside Realty is a fictional real estate app for trying Contexture. The demo repository key is `oceanside-realty`. Pick the `node` or `python` product to trace the same business rule through two different implementations.

The Node app renders JSON in the browser. The Python app renders HTML on the server. Both use the same synthetic catalog, templates, 16 local [illustrative photos](photos/README.md), CSS and HTTP test suite. Each implements its own search, catalog authority, tour and legacy policies. The sample clock stays at June 12, 2026, 10 am UTC.

## Start locally

Use Node.js 22.14+, Git, Docker Compose v2 with BuildKit and a POSIX shell. The first build needs image and package registry access. From this repository’s root run

```sh
cd examples/real-estate
node scripts/prepare.mjs
docker compose --env-file .lab/compose.env up --build --wait
node scripts/verify.mjs
```

Preparation creates one isolated Git fixture with a synthetic baseline commit in `.lab/host`. It registers both products, builds both inspectors and checks a second refresh for drift. It refuses to overwrite an existing lab. Run the last two commands alone to resume. After a Contexture upgrade they stop and name both versions, because a lab keeps the version it was prepared with. Run `docker compose --env-file .lab/compose.env down`, move `.lab` aside and prepare a new one. No global client settings, Git hooks, model calls, credentials or live listings are needed.

| Open | Try |
| --- | --- |
| [Node client](http://127.0.0.1:24980/) | Save a listing, visit **Saved**, search by street and sort by price. |
| [Python server](http://127.0.0.1:24981/) | Inspect the HTML with JavaScript disabled. Cards still render. Interactive features use JavaScript. |
| [Oceanside Realty portal](http://127.0.0.1:24982/) | Select either product. Use **Guide** in the application to jump directly to that product’s map. |

Expect 100 listings and 34 open houses. Each product has 10 authored features, 10 operations, 100 [rule statements](scripts/policies.mjs), three protected rules with simulated decision histories, three screens and 14 [HTTP contracts](shared/tests/market.test.mjs). Contexture also generates source groups and analyzes the test declarations. A test can have both a written criterion and a generated source explanation. The demonstration histories are illustrative and grant no edit permission.

## Read a business rule

Open **Documentation coverage** and find **Where saved homes are kept** under the rules without a verifying test. The wording tells a buyer that the shortlist stays in the browser they used and includes only listing numbers. **Implementation** links to the code. **Verification** distinguishes a missing test link from a failed run. Try **Homes at the maximum price** to see whether a buyer with a $750,000 limit will see a $750,000 listing.

New labs use the revised wording. An existing lab keeps its saved guide and owner decisions. A version upgrade queues [regeneration](../../contexture-developer-guide.md#regenerate-selected-guide-fields) for the consuming plugin. Restarting the demo alone preserves the old guide.

## Walk through a change

1. Open [124 Woodland Way](http://127.0.0.1:24980/homes/H001). Check the photos, the two days on market and the Saturday open house. Try **Schedule a showing** with 23 hours of notice, then exactly 24 hours. Only the second succeeds. No appointment is stored or sent.
2. Turn on context hints. Focus the scheduling button and press **Alt + Shift + C**. Follow the implementation and tests. Use **New request** to ask about a shorter notice period, select a priority and add context. Use fictional information. Read the conversation with the feedback command below.
3. In the portal inspect **Minimum notice** (`business-rule:tour-01`). The original policy excluded exactly 24 hours. Discuss a proposed change, revise its implications and inspect the new revision before deciding. A stakeholder comment and a human permission are separate actions. A decision changes the demo guide or authorization only. The matching app code and tests must still be updated.
4. Compare **Approved asking prices** (`business-rule:source-01`). The feed proposes a one-dollar price and an unreviewed home. The public API still returns $567,000 for H001 and rejects H999. Compare **Classic bookmarks still work** (`business-rule:legacy-01`). The [old bookmark](http://127.0.0.1:24981/classic) and [old API](http://127.0.0.1:24981/api/classic) survive removal of the menu link.

## Agent sessions

These commands use the source plugin and the same lab. The first three work without a paid client.

```sh
node scripts/agent.mjs lookup node --id business-rule:tour-01
node scripts/agent.mjs protection node --id business-rule:tour-01
node scripts/agent.mjs feedback node --record business-rule:tour-01
node scripts/agent.mjs codex node
node scripts/agent.mjs claude python
```

The final two commands start your own installed and signed-in clients and can incur usage charges. Use one at a time. Review local project trust, MCP and hook prompts in the client. The generated `.codex`, `.claude` and `.mcp.json` files point at the local plugin and a Docker MCP bridge named `contexture_oceanside_realty`. The launcher sets the product, state and portal scope. Override `CONTEXTURE_CODEX_BIN` for a custom Codex CLI. In a new session try

> Use the Oceanside Realty guide. Explain which price source wins, then propose letting buyers book a showing with 23 hours of notice. Show me the exact rule, affected behaviors, tests and review link. Wait for my decision before editing.

A direct edit to `apps/node/api/tours.mjs` or `apps/python/tours.py` should prompt a review for the corresponding product. So do `server.mjs` or `server.py` and `shared/home.html`, because they implement the same rule. The form is shared, so changing it needs an approval from both products. `shared/market.mjs` is left open on purpose, to show that choice. Agents can run the contracts and other commands freely. A missing client hook or a separate editor can escape the local check. Retain independent review. It has no organization identity service or remote access controls.

### Open a review without starting an agent

On a fresh lab, use this [sample proposal](notice-proposal.json) to ask the showing desk about a 12-hour cutoff.

```sh
node scripts/agent.mjs protect node --input "$PWD/notice-proposal.json"
```

Open the returned link. To approve, type the sentence the page shows. The decision is recorded under your Git email. This creates a pending proposal for the Node product only. Try **Revise proposal** to retain the original history and change the threshold. The fixed sample file is deliberately rejected after the first submission. For another submission, read the current version and latest revision with the protection command, then use an updated copy. A decision does not change application code. Restart the relevant app service after editing backend code in `.lab/host`. Rebuilding an image does not recopy the fixture.

## What verification covers

Use the [75 stakeholder questions and answers](../../docs/oceanside-realty-stakeholder-review.md) to walk through either market and its **Guide ↗** link. To replay both walkthroughs with isolated approval records, follow the [Chrome setup](../../docs/verification-1.4.md#repeat-it) and run `node --test tests/consumer-journey.test.mjs` at the software root. The test opens a fresh market, finds policies by full question, submits a request and protects two additional rules in each temporary product. The synthetic decisions never enter your running lab.

`node scripts/verify.mjs` compares both running APIs, loads gallery assets, checks private files are unavailable, verifies generated inspector maps and portal records, runs the 14 HTTP contracts twice and exercises real local MCP calls plus representative Claude and Codex hook payloads. A failed check exits nonzero. This checks a fresh baseline, so intentional edits may change the result. It never submits a human decision or runs a model.

For a full browser pass with Chrome and Playwright Core, run `node scripts/browser.mjs`. Set `CONTEXTURE_PLAYWRIGHT_MODULE` to an absolute module entry point when installed outside this checkout. It tests desktop and mobile interactions and the inspector’s workspace links in disposable browser contexts. The test exposes the inspector’s closed shadow root in those pages only.

For native CI, build the Contexture binary in the software checkout and run `node --test tests/real-estate.test.mjs` there with Python 3 and Node available. This starts temporary servers without Docker or client sessions. Specify `CONTEXTURE_TEST_BIN` for a binary outside `target/debug/contexture`.

## Resume or reset

**Upgrading from 1.4 or earlier** — A prepared lab keeps its original repository key, Compose project, environment variables and client configuration. Use the matching release to run or stop it. To try Oceanside Realty, stop the old project with its original Compose file, keep the entire old lab as a backup and prepare a fresh one. Avoid changing repository keys inside an existing handbook. The renamed demo uses a separate list of saved homes in the browser.

Compose binds to loopback. Before the initial preparation, set `OCEANSIDE_REALTY_NODE`, `OCEANSIDE_REALTY_PYTHON` and `OCEANSIDE_REALTY_PORT` to change application and portal ports. Open the literal `127.0.0.1` origins because the inspector checks the configured addresses. Use `docker compose --env-file .lab/compose.env ps` and `docker compose --env-file .lab/compose.env logs --tail 30` to diagnose startup issues.

Stop with `docker compose --env-file .lab/compose.env down`. Application files and guide edits remain under `.lab/host`, conversations and review state in `.lab/state`, and lab-only agent registration in `.lab/config`. Browser favorites belong to each origin’s local storage. To reset or use a new schema, stop the project, move the entire ignored `.lab` directory outside the checkout for safekeeping and repeat the initial commands. Restore a backup only to its original absolute path with the matching software version. The worktree key depends on that path.
