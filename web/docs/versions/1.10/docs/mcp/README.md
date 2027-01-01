# Connect your coding agent to Contexture

Use Contexture’s read-only Model Context Protocol (MCP) server to find the rules behind a file, see what a change would affect and check for test results. If you already installed Contexture with your coding agent on the machine, [check the connection](#check-the-connection) first.

## Connect Claude Code, Codex or Gemini CLI

Install and sign in to the clients you use. Check that their commands work in the terminal where you’ll install Contexture. The installer runs each client’s `--version` command and skips any that fail.

| Client | Check before installation | Check after installation |
| --- | --- | --- |
| [Claude Code](https://code.claude.com/docs/en/mcp) | `claude --version` | `claude plugin list --json` should show Contexture enabled at user scope. An earlier installation can show local scope. |
| [Codex](https://developers.openai.com/codex/mcp/) | `codex --version` | `codex plugin list -m contexture-release --json` should show Contexture installed and enabled for your user. |
| [Gemini CLI](https://geminicli.com/docs/tools/mcp-server/) | `gemini --version` | `gemini extensions list` should include the Contexture extension. |

For a new app, [check the prerequisites](../get-started/README.md#1-check-your-environment), start Docker and run both commands at **your application’s Git root**. If you added a client later, run `npx @solo812/contexture install` there when it’s safe to restart the services. It uses the team’s release pin when available.

```bash
npx @solo812/contexture up
npx @solo812/contexture doctor
```

The installer registers the plugins or extension for you. Keep Docker running. The client launches the MCP process over standard input and output (stdio). It needs no MCP URL or separate `mcp add` step. The URL printed by the installer opens the portal in your browser.

Use a client authorized for the project. It may send retrieved text to its model provider. Keep the owner portal on loopback. The MCP tools need no owner token.

For a downloaded archive, follow [manual agent setup](../manual-install.md#6-optional-agent-support) and use `contexture-local` in the Codex check. For a source build, follow [the developer guide](../../contexture-developer-guide.md#connect-an-mcp-client-to-a-source-build).

## Check the connection

Open a fresh session in the same Git checkout. Review any trust prompts. In Claude Code, Codex CLI or Gemini CLI, enter `/mcp` and look for Contexture. Then send this prompt in chat, even if the handbook is new.

```text
Use Contexture MCP to call list_documentation_workspaces.
Show the repository, worktree, product and portal link for each result.
If the call fails, report the error. Do not infer the answer from files.
```

Check the repository and product against `contexture/manifest.json`. Open the returned link to confirm the guide. If several products share the checkout, name the one you want in your next question.

A successful list proves the client can reach the service. A new handbook can still have no rules to search. [Document your first feature](../get-started/README.md#4-document-your-first-feature) to give it something to find.

## Ask about a change

Replace the example path with a file from your app. A page address, rule ID or plain question also works.

```text
Use Contexture MCP before editing src/bookings/confirm.ts. Find the
rules that govern this file and explain the exceptions. Cite record IDs
and source paths. Which tests have recorded results, and what still
needs checking? Report missing evidence and leave the files unchanged.
```

**Try the real estate demo** — [Oceanside Realty](../../examples/real-estate/README.md#start-locally) is a fictional real estate app. Its demo repository, `oceanside-realty`, has two products, `node` and `python`. They share the same booking rules but implement them in different files. In an [Oceanside Realty agent session](../../examples/real-estate/README.md#agent-sessions), try a question with a known answer.

```text
Use contexture_oceanside_realty MCP for the node product. Search for Minimum notice.
Can a buyer book a showing exactly 24 hours ahead? Cite the rule, the
implementation and the test. Tell me whether a passing run is recorded.
```

The sample rule `business-rule:tour-01` accepts exactly 24 hours. It points to `apps/node/api/tours.mjs`. The test in `shared/tests/market.test.mjs` expects HTTP 200. On the fresh demo, source analysis is `unverified` and the authored check is `not run`. Neither establishes a pass.

### See how the product fits together

Ask for the relationship view. In clients that support [MCP Apps](https://modelcontextprotocol.io/docs/extensions/apps), such as Claude, `explore_product_ontology` opens an interactive map, glossary and findings list in the chat. Other clients receive the same result as text and JSON.

```text
Use contexture_oceanside_realty MCP for the node product. Explore the
relationships around business-rule:tour-01. Which tests verify it, and
which words does the glossary ask us to avoid?
```

The rule governs the private showing feature and operation, a test verifies it and a decision explains it. The glossary prefers **Tour**, so *showing* in the linked operation is flagged. The rule itself uses *tour*. See [relationships, constraints and the glossary](../../contexture-developer-guide.md#relationships-constraints-and-the-glossary).

## Connect another local MCP client

For a client that can launch a stdio command, read the configuration from **your installed release**. Run this at the app’s Git root after verifying the installed version matches the team pin.

```bash
release=$(node -p "require('./contexture/config.json').version")
cat "contexture/$release/plugins/contexture/.mcp.json"
```

1. Add a project server named `contexture`. Copy `command` and the complete `args` array from `mcpServers.contexture`. Keep the script after `-e` as one argument.
2. Set its working directory to the app’s Git root. The client needs Node.js, Git and access to the same Docker engine as your app.
3. Reconnect and [list the workspaces](#check-the-connection). Repeat the configuration check after an upgrade.

This adds only the read tools. The plugin’s skills and edit hooks are separate.

## Troubleshoot the connection

| Symptom | What to check |
| --- | --- |
| The portal works but Contexture is missing in `/mcp` | Check the client commands above in the install shell. Verify the plugin or extension is enabled, then reopen the project. `doctor` checks the services and data, so it can pass even when the installer skipped a client. |
| `Start exactly one Contexture API for this checkout` | Confirm `git rev-parse --show-toplevel` points to the right checkout. For npm installations run `npx @solo812/contexture status` and use `npx @solo812/contexture start` if stopped. Resolve duplicate API containers for that worktree before retrying. |
| The agent reports the wrong product or no matches | List workspaces again. Use the exact returned scope and try a record ID visible in that product’s portal. Each worktree has its own identity. |
| The tool returns HTTP 401 | Reconnect after an upgrade. If the error persists, [check the selected service and credentials](../../contexture-developer-guide.md#running-troubleshooting-and-recovery) without pasting a token into chat. |

See the [MCP tool reference](../../contexture-developer-guide.md#read-product-context-over-mcp) for request examples and the remaining tools.
