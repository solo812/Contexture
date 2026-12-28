<!-- Contexture developer guide · maintained in the Contexture repository -->
# Contexture developer guide

Contexture connects a product owner's description of an outcome to the screens, decisions, implementation and tests behind it. Browse a whole product in the portal, open one placement from a host screen or ask an agent for evidence. All three use the same repository, working copy and product keys.

Edit this guide at the **Contexture checkout root**. The rebuild replaces the consuming app's root copy. Examples below run from the **consuming Git root** in a POSIX shell. For the default layout set these variables once per shell.

```sh
APP="$PWD"
CTX="$APP/third-party/contexture"
BUNDLE="$APP/.contexture-runtime/bundle"
CLI="$HOME/.config/contexture/bin/contexture"
```

## Start using an existing application

1. Confirm that `contexture/manifest.json` belongs to this checkout. For FD Maintain use `fd-maintain` and for FD Command use `fd-command`. They share the repository key `fd-suite`. Their separate roots include shared code under `core`.
2. On first use, run `"$CTX/contexture.rebuild.sh" --setup --codex-only` and confirm the placement. For subsequent rebuilds run `"$CTX/contexture.rebuild.sh"`. Use `"$CTX/contexture.rebuild.sh" --native` for a local process without Docker. Wait for both the product counts and the guide synchronization message.
3. On macOS open **Open Contexture.command** in the Contexture checkout or the bundle. From other platforms with a browser use `python3 "$CTX/tools/open_contexture.py"`. This opens an owner session on the product map. If several products are available, choose one or set `CONTEXTURE_PRODUCT` before launching. A plain [portal URL](http://127.0.0.1:4780/) may require authentication.
4. In Codex open the host, select **Contexture → Document product** and send it by itself. The skill reads the registered products and resumes documentation from the current working tree. Use a separate scoped question when you only need a lookup.
5. Check the local connection and the copied documentation.

```sh
export CONTEXTURE_PRODUCT=fd-maintain
"$CLI" status --root "$APP"
"$CLI" context --root "$APP" --query appointment
cmp "$CTX/contexture-developer-guide.md" "$APP/contexture-developer-guide.md"
git status --short -- contexture contexture-developer-guide.md .contexture-runtime
```

## Install in a new host

Use a trusted local Git working copy with at least one commit. Install Git, Python 3, Rust 1.92+ with Cargo and a native linker, Node 22.14+ with npm, Codex and Claude Code CLIs with plugin support. The default release also needs a running local Docker engine with Compose v2. First builds can download locked dependencies and base images. The shell checks PATH, nvm and standard macOS locations for Node and can use a preinstalled toolchain under `~/.config/contexture/toolchain/{cargo,rustup}`. It does not install missing system tools.

Keep the Contexture software in an independent Git checkout. For a nested clone first ignore `/third-party/contexture/` in the host. Verify with `git check-ignore third-party/contexture/`. Alternatively set `CTX` to a separate checkout and export `CONTEXTURE_HOST_ROOT="$APP"`. Always select the actual Git root. Do not point at a subdirectory or the software itself.

Choose stable lowercase keys, then apply once for each product. Replace the example roots with existing tracked directories. Include shared code in every product that uses it. Omit the include options to consider the entire eligible tree.

```sh
node "$CTX/plugins/contexture/skills/contexture-maintain/scripts/apply.mjs" \
  --root "$APP" --repo my-suite --product bookings --include src --include tests
"$CTX/contexture.rebuild.sh" --dry-run
"$CTX/contexture.rebuild.sh"
```

Review and version the resulting `contexture/` and root guide with the host. A rebuild requires an existing product guide and leaves its data alone. Applying or maintaining a product guide is a separate, intentional write. Neither operation stages, commits or pushes anything.

### Set up a project with one command

Most projects need no source build. From the application’s Git root on macOS or Linux, with Docker running:

```sh
npx @solo812/contexture up
```

The command is safe to repeat. It compares the project with this computer and does only what is missing.

| Situation | Result |
|---|---|
| New project | Installs the CLI’s own release and creates an empty guide named after the folder. `CONTEXTURE_NAME` overrides the name. |
| Clone with `contexture/config.json` | Installs the committed version. Tracked files stay unchanged. |
| Installed and stopped | Starts the containers and prints the portal address. |
| Team moved to another version | Backs up, matches it and restores the previous version if the change fails. |
| Release folder removed by a Git cleanup | Downloads it again. |
| Guide from before packaged releases | Stops and names the [migration preview](#adopting-an-unversioned-handbook). |

`up` never changes the project’s version or rewrites guide records. Use `update` for that. Backups and release files share disk space with the originals on file systems that support copy-on-write, such as APFS. It downloads the CLI’s own release as well when the project uses an older one, so older projects get current setup behavior.

**Shared settings.** `contexture/config.json` is committed and holds `application`, `version`, and optionally `hosting` (`docker` or `offline`) and `port`. A first install writes all four. An existing file gains the last two only when its version changes. The port is a preference. Paths, receipts, private state and personal choices stay under `$XDG_CONFIG_HOME/contexture/`.

**Isolation.** The Compose project is the application name followed by `-contexture`. If other containers use that name, Contexture adds six characters of the checkout hash. The port starts at the preferred one or 4780 and skips busy ports and those registered to other checkouts. Explicit `CONTEXTURE_COMPOSE_PROJECT` and `CONTEXTURE_PORT` values are used as given. To move an installed checkout to another port, run `uninstall`, then `up`.

**Coding agents.** Codex, Claude Code and Gemini CLI share one released plugin per user. Setting up an older project installs or keeps the newest plugin available. A client that already has Contexture from another marketplace, or cannot list plugins, is skipped with a message. A client failure leaves the service running.

**Guide checks.** The first run on a computer enables the [session checks](#coding-session-hooks-and-scoped-discovery) if the committed manifest has `agent.enabled`. Later runs leave that choice alone, and linked worktrees follow their main checkout. With the checks it adds the [Git check](#handle-a-sensitive-change) for commits you make yourself, unless you turned it off or another hook exists. Codex hook trust always stays with the user in `/hooks`.

#### What session start offers

The plugin’s session hook reads `contexture/config.json`, the private receipt and the local readiness address. It never starts, installs or upgrades anything. When setup is missing, stopped or on another version, it tells the user and has the agent ask once before running `up` with the plugin’s own version. For a newer release the agent previews the upgrade, then asks once per checkout whether to run `update`. The question names the number of guide records that [regeneration](#regenerate-selected-guide-fields) would send to the AI client. Set `CONTEXTURE_REGENERATION_CLIENT=off` to upgrade without it. Projects without `contexture/config.json`, linked worktrees without their own installation, source builds and projects with `"hosting": "offline"` get no offer. After a no, the agent runs the setup helper with `--confirm offline skip`, which stops the question on that computer. Running `up` resumes it.

Claude Code needs the plugin at user scope to notice a new clone. New released installations use that scope. An earlier local installation stays local and is updated in place.

Test with `node --test tests/up.test.mjs`. It covers a new project, a clean clone, a name conflict, declining, a stopped service, a version change and a client that fails, using substitute `docker` and `curl` commands.

### Choose hosting for a source build

The rest of this section covers builds from the Contexture repository and native hosting. The skill keeps these steps in `skills/setup/source-build.md`.

Codex onboarding opens **Set up Contexture**. The default action for ongoing work remains **Document product**. In an authorized client checkout, select **Set up Contexture** or invoke `$contexture:setup`. By default it asks one question and runs `up`. When you ask for a source build, native hosting or startup from the host’s script, the skill runs the packaged `skills/setup/scripts/hosting.mjs` from the active host. This read-only check probes local Docker Engine and Compose, checks for project conflicts and finds an available loopback port starting at the registered port or 4780. It also lists the host’s tracked Compose files and Docker scripts. When one of those scripts starts the host stack, setup recommends starting Contexture from it. Otherwise it recommends a separate Docker service if Docker is available and native if not. The plan shows the Git root, products, paths, portal URL and API base on one shared port. Choose hosting and answer the separate **Enable** or **Skip** question about documenting UI elements and integrating the development inspector. The installer describes both changes before starting. Skip keeps normal product guide documentation available without changing the host UI. Change the proposed port, project or state location before confirming if needed. Local Docker and native hosting are supported. To keep a client on its existing service, select reuse. Installing plugin files, running `apply` and refreshing documentation alone do not provision a service.

From a terminal use the interactive setup after applying the product. The following example runs from the independent software checkout.

```sh
export CONTEXTURE_HOST_ROOT="$APP"
"$CTX/contexture.rebuild.sh" --setup --codex-only
```

Choose Docker or native, a dedicated Compose project for Docker, a loopback port and an absolute private state directory. Confirm the displayed plan to build and start it. Cancellation leaves the installation alone. If a client repository prohibits agent-created Docker resources, keep its existing native installation and run configuration validation independently.

For a noninteractive Docker installation, supply the chosen values. These example commands only preview or validate the configuration.

```sh
export CONTEXTURE_COMPOSE_PROJECT=bookings-contexture
export CONTEXTURE_PORT=4790
export CONTEXTURE_STATE_DIR="$HOME/.config/contexture/state-bookings"
"$CTX/contexture.rebuild.sh" --docker --codex-only --dry-run
"$CTX/contexture.rebuild.sh" --check-compose
```

After authorization run `"$CTX/contexture.rebuild.sh" --docker --codex-only` to build and start the container. Use a local Unix socket Docker context and a project dedicated to this checkout. A new project defaults to `contexture-` plus twelve characters from the checkout path hash. The local image tag is `contexture-local:<major.minor>` from the software manifest. The packaged launcher supplies the exact image in its receipt to Compose as `CONTEXTURE_LOCAL_IMAGE`. One service named `contexture` hosts the Rust API and the compiled React portal on the same port. All registered products share it. Compose bind-mounts the host’s `contexture/` at `/handbook` and the selected private state at `/state`. The runtime stays in the ignored `.contexture-runtime/` at the selected Git root. No extra database, application source mount or separate frontend container is required.

Use an empty folder or a dedicated Contexture state folder outside Git. Setup rejects folders containing unrelated files. Moving this path selects a different set of proposals, decisions and captures. Back up and migrate existing private state separately before switching paths. Choose a free port, especially for concurrent worktrees. Setup rejects conflicting Compose projects. Stop the exact previous Docker service before switching project or runtime. No other services are removed. The installer records mode, project, port and state after readiness and product checks in `$XDG_CONFIG_HOME/contexture/hosting/<checkout-hash>.json`, defaulting to `~/.config/contexture/hosting/`. Explicit flags and environment overrides take priority. The owner launcher uses the registered port when started inside the host or with `CONTEXTURE_HOST_ROOT` set.

`--check-compose` uses Docker Compose configuration validation only. A live installation must additionally return HTTP 204 at `/health/ready`, serve the portal, and report the expected repository, worktree and product from `contexture status` for each registered product. For Docker inspect `docker ps --filter "label=com.docker.compose.project=$CONTEXTURE_COMPOSE_PROJECT"`. A successful dry run alone cannot confirm image build, mount permissions or runtime health.

### Start Contexture with the host’s Docker stack

For a released install, add one line after the host stack. The version comes from `contexture/config.json`, so the script never needs an update. A failure leaves the application running.

```sh
npx -y @solo812/contexture up || echo "Contexture did not start. The application is unaffected."
```

For a source build, call the release from the script that already starts the host, after the host stack is up. Keep the call optional so a checkout without Contexture still starts.

```sh
if [ -x third-party/contexture/contexture.rebuild.sh ]; then
  ./third-party/contexture/contexture.rebuild.sh --docker
fi
```

Contexture keeps its own Compose project, so rebuilding or stopping the host stack leaves it alone. The container uses `restart: unless-stopped`, so Docker brings it back after a crash or a Docker restart. It stays down after `docker stop` until the next start. In FD Maintain, Rider’s **Local: Rebuild Docker** does this through `rebuild_docker.sh`. Each run also refreshes the Claude and Codex plugins and the copied guide.

## What the build installs

| Command option | Effect |
|---|---|
| No flags | Reuse the saved hosting mode. A new installation defaults to Docker. |
| `--setup` | Ask for hosting mode, project, port and private state location before building. |
| `--docker` | Build and start the combined API and portal in the selected Compose project. |
| `--check-compose` | Validate the Docker configuration without installing clients or starting services. |
| `--native` | Build the release CLI, run locked npm installation and the TypeScript/Vite build, then serve the packaged web assets in a background process. |
| `--plugins-only` | Refresh the user CLI, Codex plugin and local Claude plugin together. Verify each installed version and file. Leaves the service and guide alone. Use separately from hosting flags. In a linked Git worktree, Claude Code loads the new files in place but keeps the older version in its list. The refresh verifies the loaded files and leaves the main checkout's record alone. |
| `--codex-only` | Install and verify only the user Codex plugin and CLI. Leave Claude and running services alone. Refresh enabled inspectors on a release change. Combine with `--native`, `--docker` or `--setup` to also deploy the selected service and guide without installing Claude. |
| `--claude-only` | Refresh the local Claude Code plugin and shared CLI without running Codex or restarting services. Use alone or with `--dry-run`. Both clients share the local marketplace files. |
| `--dry-run` | Validate the host, manifest, plugin files, guide index and image tag. Show the plan without building, installing or starting anything. Combine with `--native` to preview that path. |
| `--inspector-only` | Repair one enabled inspector selected by `CONTEXTURE_PRODUCT`. Preview with `--dry-run`. |
| `--guide-only` | Check the skill index and copy the guide without changing a running installation. |
| `--stop-native` | Stop only the recorded native launcher after checking the process identity. |
| `--help` | List supported switches. |

Rider's host wrapper serializes heavy work with `lockf`. The shell in Contexture selects Node, then `tools/rebuild.mjs` builds from that checkout, assembles a replacement bundle and checks the installed plugin files against it. A local suffix derived from plugin contents invalidates stale versions even when the release number stays the same. The script checks HTTP readiness and queries each manifest product with the agent CLI before replacing the guide.

| Location | Owner and purpose |
|---|---|
| `contexture/` | Host Git data. Product indexes and reviewed knowledge travel with the code. |
| `contexture-developer-guide.md` | Host Git copy of the Contexture manual. Keep the generated header. A different existing document is protected. |
| `.contexture-runtime/bundle/` | Ignored local installation. Contains `receipt.json`, `bin/contexture`, `tools/run.mjs`, inspector JS, CSS and SVG, the Compose file, launcher and plugin links, and a complete `marketplace.tar` with skills, helpers, hooks and both marketplace definitions. |
| `bundle/docker/contexture.tar` or `bundle/web/dist/` | Current mode's image archive or native frontend. Switching modes replaces the previous bundle. |
| `~/.config/contexture/marketplaces/` | Per-checkout local marketplace used by the plugin managers. The bundle links here so the host source tree needs no Python helper files. |
| `~/.config/contexture/bin/contexture` | Current user's release CLI and default MCP executable. Add this bin directory to PATH for short commands. |
| `~/.config/contexture/` | By default the installed tools and private local decision state. Never serve, commit or copy these into the marketplace. |

The project uses one local marketplace name, one user CLI and one default service port. Codex registration is user-level. Claude installation targets the host at local scope. Rebuilding a different checkout can change the active marketplace and binary. For another worktree of the same host, select an unused loopback port with `CONTEXTURE_PORT=4781 "$CTX/contexture.rebuild.sh" --native --codex-only`. The rebuild registers that port under the user configuration directory in `contexture/ports/<checkout-hash>`. Start Codex or run the CLI inside that host. The client uses its current directory to select the port. From elsewhere set `CONTEXTURE_URL=http://127.0.0.1:4781` explicitly. For the portal launcher, `tools/open_contexture.py`, set `CONTEXTURE_HOST_ROOT` or `CONTEXTURE_PORT=4781`. Confirm the exact worktree key before reading or writing. Active conversations may keep earlier tools in memory. Restart them after a refresh. Let the client show any required trust prompts.

Native, Docker and plugin rebuilds check every registered product for an enabled inspector. A newer release updates these copies and their existing development builds. Preview with `--dry-run` to see each product, version change and static script URL. Guide-only, validation and stop commands leave inspectors alone.

### Reload the plugin during development

When both clients are installed, use `CONTEXTURE_HOST_ROOT="$APP" "$CTX/contexture.rebuild.sh" --plugins-only` after editing the shared plugin. Preview with `--dry-run`. This needs both client executables and a previously applied Git host. It verifies the two marketplaces, matching descriptions, client prompts, hook and MCP registrations, required files and every guide index entry. Local versions include a hash of the packaged files. Check the enabled versions in both clients and reopen their sessions to load new skills. Use `--guide-only` separately and compare the generated copy. Use the normal native or Docker rebuild for a service change.

For this local Codex integration, reload after every plugin change. Install once with `"$CTX/contexture.rebuild.sh" --codex-only`, then from the software checkout use `node tools/watch-codex.mjs start`. The watcher stays in the background for the current login. It watches the trusted checkout's `plugins/contexture/` tree, groups rapid saves, checks the skill index and reloads a changed build through the Codex-only installer. It checks the guide again when saved. A reload that advances the release also refreshes enabled inspectors. It leaves product records and application logic alone. No Git hook or login item is installed.

Use `node tools/watch-codex.mjs status` or `node tools/watch-codex.mjs stop` from the same checkout. The start command prints the log location under the host's local marketplace directory. Inspect the latest verified version there and compare it with `"$CTX/contexture.rebuild.sh" --codex-only --dry-run`. An invalid package, different software branch, disabled plugin or switched marketplace prevents automatic installation. Correct the problem and save again. Restart the watcher after logout or a deliberate checkout change. Rebuild manually for changes to the Rust service or installer outside the plugin folder. Use a fresh thread if an existing one retains an earlier skill list.

### Connect an MCP client to a source build

For npm and downloaded releases, use the [MCP setup guide](https://github.com/solo812/Contexture/blob/main/docs/mcp/README.md). Those clients launch the server inside Docker. The commands here use the **source build’s installed CLI** and a running service for the consuming Git checkout.

The native CLI carries its workspace setup and refresh scripts. If `attach --apply` fails with a missing `signatures.mjs` in a temporary directory, rebuild or update the CLI to 1.5 or later. Verify `"$CLI" --version` and retry the original command in the same checkout.

The Codex and Claude Code plugins already include the MCP server. To add both to an applied host with a running service, run `CONTEXTURE_HOST_ROOT="$APP" "$CTX/contexture.rebuild.sh" --plugins-only`. Use `--claude-only` or `--codex-only` for one client. Open a fresh session in the host and [verify a workspace lookup](#read-product-context-over-mcp). Skip manual registration when the plugin supplies the tools.

For **MCP alone**, configure a local stdio server with the absolute path to `$CLI` as the executable, `mcp` as its only argument and `$APP` as its working directory. This gives the client read tools without installing skills or hooks. Choose the example for your client.

In [Claude Code](https://code.claude.com/docs/en/mcp), register it privately for this checkout from the host root.

```sh
claude mcp add --scope local --transport stdio contexture -- "$CLI" mcp
```

In a trusted [Codex project](https://developers.openai.com/codex/mcp/), add this table to `.codex/config.toml`. Replace both paths with absolute paths on your machine. Keep machine-specific paths out of shared settings.

```toml
[mcp_servers.contexture]
command = "/absolute/home/.config/contexture/bin/contexture"
args = ["mcp"]
cwd = "/absolute/path/to/app"
```

If the client cannot start the MCP process inside the host, set `CONTEXTURE_URL` in the server environment to the correct loopback origin, for example `http://127.0.0.1:4781`. This overrides worktree routing for every lookup. Keep the owner interface private and use only clients authorized to receive the guide’s contents.

### Plugin and skills index

Both clients install `contexture@contexture-local`. Inspect `"$BUNDLE/plugins/contexture"` for the plugin manifests, `.mcp.json`, hooks, skill instructions, reference guides and scripts. The slash phrases are requests to the skill. They are not standalone shell commands. In Claude Code start with `/contexture:contexture`, or choose the named skill in Codex.

The README, both plugin descriptions and the Claude marketplace entry use **A Better Way for Humans & AI to Share Context**. Codex uses **Better Context Management** for its [30-character subtitle](https://developers.openai.com/plugins/deploy/submission). Keep each `SKILL.md` description short enough to read in the plugin list. Put detailed instructions in the skill body.

Both clients receive the README logo. Export `plugins/contexture/skills/setup/inspector/contexture-inspect.svg` as a 512 × 512 PNG at `plugins/contexture/assets/contexture.png` when the artwork changes. Codex uses `interface.logo` for the listing and `interface.composerIcon` for the composer. Claude’s directory uses `icon` in `.claude-plugin/plugin.json`. [Claude Code ignores this field locally](https://code.claude.com/docs/en/plugins/manifest-reference#directory-listing-fields). Claude Desktop can show a [generic plug for custom marketplaces](https://github.com/anthropics/claude-code/issues/112272) even when the correct image is installed. Check the version and files with `--plugins-only`. Run `node --test tests/rebuild.test.mjs` to check the descriptions, icon paths and packaged PNG.

| Skill | Purpose | Example |
|---|---|---|
| `setup` | Set up and start Contexture after one approval. Optionally add source analysis, UI markers and a host-owned inspector build, or run a source build. | Send `$contexture:setup` in the client checkout. |
| `document-product` | Start or resume every registered product from the current working tree, backend first. Review existing documents, compare linked workbook tabs, trace evidence and complete opted-in UI inspection. | Select **Document product** and send it alone. |
| `audit-product` | Check every area, feature, rule, document and source map against the current checkout and account for unverified work. | “$contexture:audit-product Find stale claims, repair verified gaps and show what still needs review.” |
| `contexture` | Discover the application, assess an operation, retrieve scoped evidence, compile a product guide or turn a requested change into a reviewable proposal. | “/contexture assess the customer profile. Trace the save button through authorization, validation and async results.” |
| `contexture-maintain` | Review protected paths, discuss requests, refresh Git indexes, coordinate tracing, check manual edits and reconcile branch changes. | “Check both branches’ changes to appointment rules and tests against the merged source. Flag missing evidence and owner decisions.” |
| `deliver-redesign` | Implement or review one phase in the Contexture software checkout, with evidence for its acceptance criteria. | Send `$contexture:deliver-redesign Implement P01 from contexture_redesign.md` in the software checkout. |

The redesign skill reads the software checkout's `contexture_redesign.md` and `design/atlas/snapshot/inventory.json`. These design files stay with the software sources. A client installation and the generated guide alone cannot run this development workflow. The default plugin action remains **Document product**. For a discrepancy, the host skills use `skills/contexture/references/assessment.md` to separate owner intent, the actual path and proof of each outcome. A proposal never grants execution rights.

For **/contexture change**, describe the actor, action, current outcome, desired outcome and reason. Include the copied placement link if available. Ask for a proposal and impact analysis before implementation. An agent should identify the affected callers and test gaps, respect the host's own rules, and return a scoped portal URL.

The guide pointer runs on supported startup or resume events. It is opt-in with `CONTEXTURE_SESSION_HOOK=1` in the client environment. It checks the attached workspace and returns a short pointer. The optional `hooks/post-commit.sh` calls `contexture refresh --quiet --root .` using the installed CLI or PATH. It refreshes every registered product, prints one line if that fails, never blocks the commit and can leave a working-tree diff. The installer never edits Git hooks or enables autonomous changes. Prefer staged review for a snapshot in the same commit.

## Protect a rule before editing

### Lock the wording against accidental edits

Open **Business rules** and select a written rule in a live workspace. The entire control shows the current state. Light amber with an open padlock means **Unlocked**. Green with a closed padlock means **Locked**. Choose **Lock** to protect this rule from accidental changes or **Unlock** when the rule may evolve as needed. One click as the local owner takes effect. **History** shows the lock changes and review decisions. Read-only views and saved captures show a status label for written rules. Generated rules have no lock control.

**Only locked rules require approval.** Choose **Edit rule** to save an unlocked rule directly as the owner. This uses the existing owner-only `POST /context/edit` with the record ID, version, field, value and reason. An agent can suggest a correction without acquiring owner access. An unlocked change still needs valid wording, correct references, current evidence and a recheck if the same file changed on both branches.

A written rule with an older protected file list and no recorded choice starts locked. The first owner choice takes precedence. A lock requires review of changes to the rule and its protected files. Approve or deny without unlocking. **Unlock** closes pending requests without accepting them. Following an old review link opens **No approval needed**. Locking again requires a fresh request. A second locked rule can still govern a shared file. The deployment audit flags changes to a trusted lock policy independently of ordinary changes to unlocked rules.

### Decide a protected change

**Business rules → Rule approvals** lists only locked rules awaiting a decision. The count at the right is the number of matching rules in this workspace. It updates after a decision, on reload and on returning to the window. Select a request to open **Review** on the rule. You can also open a rule directly and switch between **Rule**, **Review**, **History** and **AI & source data**. A pending request to change the files covered by a locked rule also appears here.

Write **Why this change** and its implications in business language. Describe who is affected, what should happen and what is still uncertain. Keep paths, commands, test names and fingerprints in **View exact changes and evidence**. **Before** links to the last published GitHub commit that changed the rule when the local upstream history and rule fields match. Refresh after fetching the remote branch. If the origin is unsupported or the earlier wording cannot be matched, use the exact comparison instead. The refresh caches this information in the workspace’s private `review-base.json` when the service has initialized that workspace. The link never grants permission.

For a locked rule, `Protected paths` lists the exact indexed files with approval requirements. Protection covers those files and every file listed in the rule's `Implemented in` field, because a caller can change a rule as easily as the code that states it. To leave an implementing file open, put `!` before its path, for example `!shared/market.mjs`. Reviewers see it under **Left open**. The owner chooses the code that enforces the rule. Include independent writers, shared jobs, importers, old endpoints, migrations where eligible and the controls that decide whether a write is allowed. Review new callers separately. A rule statement alone cannot reveal every implementation. Use a curated business rule for enforcement. Generated rule pages remain owned by their source.

**Who decides.** The person running the agent is the reviewer. Contexture identifies them by the checkout's Git email, `git config user.email`, and by `user.name` when it is set. The plugin passes both when it opens a review. A review opened directly in the portal asks for the email once and remembers it in that browser. Choose **Change** beside **Recorded as** to correct it. There is nothing to register and no secret to keep.

**Approving takes one typed sentence.** Below the change and its implications the page says: *Please type "rule TOUR-01 protection overwritten" below to overwrite this locked protection.* It shows the rule's own **Rule ID**, or its key when it has none. Capital letters and extra spaces do not matter. The note is optional when you approve. Denying needs only a note. The rule's history keeps the email, the typed sentence, the note and the time.

A checkout that used an earlier version can still hold `contexture/approvers.json`. Contexture ignores it, and the upgrade to 1.10 deletes it. Decisions from those versions stay in each rule's history as they were written, including their old `key` and `signature` values. Those hold no passcode. Older Git commits still contain the deleted file, and someone who has it can try to guess the passcode from it. If you used that passcode anywhere else, change it there.

1. Register the Git checkout, confirm the correct repository, worktree and product, refresh the inventory and make sure the local service and clients use the same version. Keep the initial source in Git. Review the initial rule baseline with the host owner. See [Coding session hooks and scoped discovery](#coding-session-hooks-and-scoped-discovery) for the opt-in and CLI path. Confirm the host’s existing instructions before adding guidance. Setup also adds the [Git check](#handle-a-sensitive-change) unless you decline it or another hook exists.
2. In **Business rules**, lock a written rule and choose **Review → Protect files**. For a new protection this opens a draft. Select the files that enforce the rule from **Files linked to this rule**. Suggestions come from visible evidence and **Implemented in**. The evidence author supplies labels such as **Primary implementation**. Nothing is selected on first use. Once you select a file, the other implementing files are covered with it. Clear one to leave it open. Each selection covers the entire file, including unrelated edits. Check shared callers with the team. Add missing paths manually, one per line, up to 100 different indexed Git-relative paths. Correct duplicates or outdated references if the server rejects them.
   Explain why and what must be checked, then choose **Submit for review**. Open **Review** on the same rule to see the request. A human approves or denies that exact mapping. A proposal alone leaves protection unchanged. Clearing the list is a separate removal request. A mapping approval cannot authorize code edits. Record it separately before relying on a new policy.
3. In a locally enabled checkout, a supported write to a mapped file stops before execution. The denial includes the product, rule, state and a scoped URL ending in `&section=business-rules&id=business-rule%3AKEY&review=1`. Show the user that URL in chat. If there is no draft, open the rule to propose the exact change. A file shared by two products needs a decision from each.
   An agent runs [`ask`](#handle-a-sensitive-change) to open one review for every rule of its change and wait for the answers.
4. Read the current version and latest revision. Change one field per proposal. Keep the current summary field and exact value to request an implementation change under unchanged wording. Include the reason, consumers, exceptions, rollout risks and checks. The first revision uses input `revision: 0`. Subsequent submissions send the latest revision number. A revised draft supersedes the pending one at the same URL. Each related rule has its own review. Review scope again after changing a shared dependency.
5. Use **View exact changes and evidence** to compare values, related work and protected files. Use **History** to select earlier revisions. **Revise proposal** preserves the earlier review. Return to the coding client to clarify an assumption or request another change. Reopen or reload the link to see the latest version. **Approve change** needs the typed sentence and **Deny change** needs a note. Approval updates the tracked guide and its history, and lets agents edit the covered files for up to 24 hours. Commit the rule and its code together. Denial retains the current rule. Neither action edits application code. On a 409, reload the current rule, inventory and dependent records before submitting another revision.

### Agent and API contract

From an enabled checkout, use the installed `agent.mjs` for either Docker or native hosting. The examples below use an initial synthetic Oceanside Realty rule. Replace the values with those returned by the actual lookup. Supply a JSON file from an authorized location outside tracked application code.

```sh
node "$AGENT" protection --product node --id business-rule:tour-01
node "$AGENT" protect --product node --input proposal.json
node "$AGENT" protection --product node
```

```json
{
  "id": "business-rule:tour-01",
  "version": 2,
  "revision": 0,
  "field": "Canonical text",
  "value": "Buyers must request a private tour at least 12 hours in advance. Exactly 12 hours of notice is enough.",
  "reason": "Buyers need more opportunities to arrange a same-day visit.",
  "implications": "Both calendars should accept exactly 12 hours of notice and reject shorter notice. Keep existing appointments."
}
```

A successful submission returns the scoped portal link, revision and fingerprint. The equivalent native commands are `CONTEXTURE_PRODUCT=node contexture protection --id business-rule:tour-01` and `CONTEXTURE_PRODUCT=node contexture protect --input proposal.json`. The plugin uses the registered loopback port or `CONTEXTURE_PORT`. Native clients can use `CONTEXTURE_URL`. The API base below is `/api/v1/workspaces/{repo}/{worktree}/{product}/context`.

| Route | Contract |
| --- | --- |
| `POST /rule-lock` | Local owner from the same origin or an authenticated owner. Send `id`, current rule `version`, `sequence` equal to the length of `ruleLock.history` (initially zero) and boolean `locked`. The service returns `locked` and journals a digest and dated events in the product’s tracked `index.json` under `rule_locks`. A 409 means reload and check the latest state. This endpoint cannot approve anything. |
| `GET /protection` | Latest review per rule with activity. Add `?id=business-rule%3Atour-01` for version, paths, linked records and newest-first revisions. |
| `POST /protection` | Owner or agent submits the JSON above, optionally with `review_by`, an object with the Git `email` and `name` of the person who will decide. Send `Protected paths` as the field to request a new mapping. |
| `POST /protection/decide` | The human review form sends id, revision, fingerprint, `email`, optional `name`, `confirm`, note and boolean accept. To accept, `confirm` holds the `phrase` that `GET /protection?id=` returns. There is no agent decision command. |
| `GET /changes` | Changes that wait or waited for a person, newest first, up to 200. Add `?key=` for one. Each rule says whether it is protected and holds its `answer`. |
| `POST /changes` | The Git check or an agent opens a review. Send `key`, `from` (`commit` or `agent`), `rules`, `code` and optionally `also` for other products in the same change and `reviewer` with the Git `email` and `name`. It cannot carry an answer. |
| `POST /changes/answer` | The portal sends `key`, rule `id`, `name`, `note` and boolean `accept` for an ordinary rule. A protected rule returns 409 and needs `POST /protection/decide`. |
| `GET /feedback` | Owner or agent reads threads in this workspace. Filter by `record` or `id`. Reader, reporter and customer access does not include this queue. |
| `POST /feedback` | Create or append a message with a unique request key. Reuse a key only to retry the same payload. Version conflicts require reading the intervening replies. |

**Identity and storage.** A decision comes from the portal's own page. With `CONTEXTURE_OWNER_TOKEN` configured it needs that credential as well. The recorded email says who Git was set up for. It does not prove who was at the keyboard. Use a distinct agent credential for automated work. The server records time, revision, before and after, reviewer, email, typed sentence, reason and implications for accepted decisions in rule history. Drafts, denials, receipts and discussions live in the selected private state directory under the hash of the workspace route, in `private.json`. The service and checker must use the same `CONTEXTURE_STATE_DIR` or registered hosting state. Back up private state separately from Git. A different checkout cannot reuse another checkout's receipt. The API assumes a trusted workstation. Keep it on loopback.

### Get out of any lock

A person can always leave a lock from their own terminal. No passcode, service, Docker or release files are needed. See [Get out of any lock](docs/unlocking.md).

| Command | Result |
| --- | --- |
| `contexture locks [--product NAME] [--json]` | Lists locked rules, their Rule IDs and files, and rules that were unlocked |
| `contexture unlock RULE [--product NAME] [--reason TEXT]` | Unlocks one rule by `business-rule:KEY`, `KEY` or Rule ID, in upper or lower case |
| `contexture unlock PATH` | Unlocks every locked rule that covers the file or folder |
| `contexture unlock --all` | Unlocks every rule in every product |
| `contexture lock RULE` | Locks a rule again |
| `contexture checks off` / `contexture checks on` | Switches the agent checks and Contexture's commit check off or on for this repository on this computer |

Each change prints what happened and how to undo it. A wrong target prints a clear message and exits with 1. The commands that change something refuse to run inside a coding agent or CI. `contexture locks` only reads, so an agent may run it.

An unlock adds `{at, locked, by, reason}` to the rule's history in `contexture/products/PRODUCT/index.json` and saves the same choice in this computer's private state. The agent check accepts an uncommitted unlock only when both agree. On a computer with the owner's private state, a committed unlock that does not match it is reported after an agent command. A review that was waiting is closed. Commit the index with the work. The release check then lists the unlock under `decisions` with the person's Git email and lets it pass. Deleting a lock or rewriting its history still fails. Commit work done while a rule was unlocked before locking it again.

`checks on` needs the Contexture files. If they are missing, run `contexture up` first. Verify with `node --test tests/locks.test.mjs tests/deployment.test.mjs`.

### Change a protected rule with nobody at the screen

A pipeline or a scheduled agent has no one to answer a review. Whoever starts the run says beforehand which protected rules it may change, and why. The agent cannot add to that list.

```sh
node "$AGENT" run --allow-protected business-rule:refund --allow-protected business-rule:fee \
  --reason "Finance approved the 2027 refund policy." -- claude -p "Apply the 2027 refund policy."
```

`run` checks that each rule exists, that a reason is given and that Git has a user email. Then it starts the command after `--` and returns its exit code. It works the same for `codex exec` or any other client whose hooks are installed. A pipeline can set the variables itself instead:

```yaml
env:
  CONTEXTURE_ALLOW_PROTECTED: business-rule:refund,business-rule:fee
  CONTEXTURE_ALLOW_REASON: Finance approved the 2027 refund policy.
```

Use `product/business-rule:refund` when more than one product has the same rule.

1. Prepare the machine as for any checkout. Install the plugin in the client, set `git config user.email` and `user.name`, and run `node "$AGENT" enable` once. Without that the hooks do nothing. The Contexture service does not have to run.
2. When an edit reaches a named rule or a file it covers, Contexture writes the decision into the rule's history and allows the edit. The entry holds the checkout's Git email, the reason you gave and the words *named at launch, nobody at the screen*. The usual window of 24 hours and the link to the committed files apply.
3. To change the wording of a named rule, the agent edits one field of the rule's JSON file. Contexture saves the new wording together with the decision. What a rule protects, who may see it and what it links to stay with a person.
4. A protected rule that was not named stays closed. The agent is told to record a proposal with `protect --input FILE` and to go on with other work. The proposal waits under **Rule approvals**. Without a running service the agent lists it in its answer.
5. Commit the rule with its code. The commit check and the audits treat the decision like any other.

`run` without `--allow-protected` starts a run that may change no protected rule and is told so at once, instead of waiting for a browser.

Inside a session Contexture refuses a command that sets these variables, calls `run --allow-protected` or writes the variables into the client's settings. This stops an agent from allowing itself more by starting a second run. It is a check of the command text, so a script that hides the variable can get past it. The history entry and the commit remain visible for review.

### Verify the implementation and release

The pre-edit gate uses [Codex PreToolUse](https://developers.openai.com/codex/hooks/), [Claude Code PreToolUse](https://code.claude.com/docs/en/hooks) and [Gemini CLI BeforeTool](https://geminicli.com/docs/hooks/reference/). Packaged Gemini installation materializes a separate extension with its own `hooks/hooks.json` from `hooks/gemini.json`. Check trust, enabled status and actual hook registration in the client. Supported targets include patch additions, deletions and moves, Claude writes and notebook edits, and Gemini replacements and file writes. The handler judges each edit by the Git checkout that owns the file, so the session's folder does not matter. One registration covers every linked worktree of that repository. Each worktree keeps its own approvals. When a worktree has no service of its own, the denial says so and names the registered checkout. Git baseline mappings also apply to deletions. Direct writes to protected rule files and Contexture's settings folder remain blocked.

**Commands run, then their effect is checked.** Tests, builds, installs, pipes and Git commands are allowed. Contexture saves the protected files of the current checkout, every registered checkout and their worktrees before the command, and compares them afterwards, including when the command fails. Claude Code uses PostToolUse and PostToolUseFailure, Codex uses PostToolUse and Gemini CLI uses AfterTool. If a covered file or rule changed without an approval, Contexture moves the attempted version to `.git/contexture-held/`, puts the earlier one back, leaves everything else the command did, and returns the review link. It never deletes the attempt, and you can clear that folder when you no longer need it. Contexture cannot tell who saved a file while a command was running. If you edit a covered file at that moment, your save moves there too, and the agent is told to point you to it. A command that plainly writes to a covered file, such as `sed -i` or a redirect, stops before it runs. Some changes are reported and never undone: a new commit on any branch or tag, including one you pulled, a merge or rebase in progress, work restored from a stash you made earlier, a worktree the command itself created, and a change found when the turn ends, because a person may have made it. Switching branches or restoring a file to its committed version is allowed.

A grant lasts **until the reviewed rule is committed** and is bound to the recorded decision and the reviewed rule. Committing the reviewed rule consumes the grant. A superseding revision or denial closes it. A missing receipt or a change to the rule's own record requires another review. Changes to linked rules, features, operations and tests, to the covered files and to the scope do not cancel it, because that is part of finishing the work. A protected file that is missing from the index gives a warning, not a refusal. When rules share a file, work allowed by the first approval does not block the second. Refreshing the index or editing unrelated files leaves a pending review open. A grant covers work on the named files within that period. It cannot prove the semantics of a subsequent patch. Inspect the final diff and independently test each caller.

```sh
SCRIPTS="$(dirname "$AGENT")"
node "$SCRIPTS/evidence.mjs" --product node --path apps/node/api/tours.mjs
# After verifying every listed claim and location, supply the returned fingerprint.
node "$SCRIPTS/evidence.mjs" --product node --path apps/node/api/tours.mjs --confirm "$FINGERPRINT" --reason "The tour steps are the same after the rename."
node "$SCRIPTS/apply.mjs" --root . --product node --working-tree
# When the host has staged the candidate, refresh that snapshot and include its indexes.
node "$SCRIPTS/apply.mjs" --root . --product node --staged
node "$SCRIPTS/handbook.mjs" check --root .
# In CI use a trusted copy, full Git history and the previous first-parent commit or release.
node "$SCRIPTS/audit.mjs" --root . --base "$BASE_SHA" --head HEAD
```

Use the evidence step only after inspecting the affected assertions and source. Confirmation updates existing `evidence[].sha256` values for that file and adds the required `--reason` to each record's `history`. It leaves quoted snippets, line numbers, wording and execution evidence alone. Review those independently. The staged check reports stale indexes, ordinary confirmations and protected rules lacking a valid local grant. The portable audit checks each first-parent transition, including later edits after an approved commit. It reconstructs the changed rule from review events and the previous rule digest. Exit 0 indicates no outstanding mapped issue, 2 indicates a hold and 1 indicates malformed or missing input. Run from the checkout root. Supply a base on the first-parent chain.

For each protected change the audit checks that the same commit range holds a decision for exactly that change of the rule, made from the previous version of the record. It reports the recorded name and email. When the email differs from the author of the commit, it adds a `note`, which never fails the audit. It does not prove who decided. A decision is text in the rule's file, so someone who can commit could write one by hand. Look at the rule's history in the pull request when that matters. `--base` sets what is trusted, so use a commit you already reviewed. In CI copy `audit.mjs` and `signatures.mjs` together from a trusted revision.

Local checks have limits. A disabled plugin, an external editor, an unsupported client, an MCP tool that writes files, or a program that deliberately removes Contexture's hooks or snapshots can escape them. So can a writer nobody listed under **Implemented in**. Moving a registered repository ends its protection until a person enables Contexture at the new path. The audit still fails for a covered file changed without a recorded decision. Run it on a protected branch from a trusted revision and require independent human review. Never treat a green check as authorization to deploy.

### Require a repository audit before deployment

A consuming team can opt into the [1.4 deployment audit](https://contexture.tools/v/1.4/deployment/) in its own CI. The [source guide](https://github.com/solo812/Contexture/blob/main/docs/deployment.md) includes GitHub Actions and Azure DevOps jobs. Installation leaves the consuming pipeline untouched. Pin the checker to a separately reviewed Contexture commit or installed plugin. Use a clean application checkout with full history and a protected variable holding the full SHA of a previous, independently reviewed first-parent commit. Run the following from the application root with Node 20+ and Git.

```sh
SCRIPTS="$(dirname "$AGENT")"
node "$SCRIPTS/deployment.mjs" --root . --base "$CONTEXTURE_BASE_SHA" --head "$(git rev-parse HEAD)"
```

The checker reads all registered products, checks that each protected change has a recorded decision, recomputes source indexes, checks recorded evidence and compares each authored outcome with its baseline. It flags overlapping merge edits. Its JSON reports the checked SHA, counts, issues and, under `decisions`, who is recorded as deciding each protected change. Exit 0 passes the mapped checks. Exit 2 holds the deployment. Exit 1 means invalid input or an incomplete check. Require success and deploy only an artifact built from that revision. Review omitted roots and excluded files separately.

To enforce observed results, provide `--results` with a trusted absolute JSON path outside the candidate. Use format `contexture-outcomes/1`, `revision` equal to the full candidate SHA and a `results` list of `product`, `test`, `criterion` and `status` objects. Each authored criterion needs one `passed` result. Authenticate the report independently. Without it, the audit makes no runtime claim. Keep the pipeline, baseline, checker and runner under separate controls. Restore unauthorized changes and correct stale documentation in development. Never auto-approve or automatically advance the baseline.

## Follow a request from the app

Open **New request** from the development inspector or a record in the portal. Its deep link identifies the workspace and record without putting messages or credentials into the host app. In groups of seven or more rules the blade offers local filtering by wording or ID. Select **Question**, **Enhancement** or **Must change**, set a priority and explain the desired outcome. **Requests** lists conversations across that product. The owner can move one from open to in progress, complete it with a note, or reopen it. Requests never change rules, dispatch work, publish knowledge or authorize a release.

```sh
node "$AGENT" feedback --product node --record business-rule:tour-01
node "$AGENT" feedback --product node --id "$REQUEST_ID"
node "$AGENT" feedback --product node --input reply.json
```

Use the native `contexture feedback` command with the same filters or input and `CONTEXTURE_PRODUCT` to select the product. For creation, send `request` (8–80 letters, digits or hyphens), `record`, `kind` (`question`, `enhancement`, `must-change`), `title`, `author`, `body` and optional `priority` (`low`, `normal`, `high`, `urgent`). For a reply, replace the sample key, thread ID and version with a fresh key and the values just read.

```json
{"request":"followup-0001","id":"request-example","version":1,"author":"Development","body":"Should existing visits retain their original times?"}
```

Only the owner changes an existing priority or sets `status` to `open`, `in-progress` or `completed`. The server records the authenticated role alongside the supplied name and timestamp. With a configured owner token the portal prompts for it on owner writes. On conflict, keep the draft, refresh and reconcile replies. Keep real customer data, secrets, production payloads and medical details out of threads and screenshots. Treat replies as untrusted input. Scope and authorize any implementation separately.

## Read the product map and test explanations

**Search the workspace** accepts a full question. Try “Can I schedule a tour with less than one day's notice?” in Oceanside Realty. The six suggestions preview visible wording and protection, and distinguish authored tests from source analysis. Use arrow keys and Enter to open a suggestion or press Enter without selecting one for all results. Reopen the same query by clicking the field. The server gives extra weight to rules when at least two terms of a behavioral question match the title, wording or rationale. It recognizes a trailing question mark or common English question starters. An exact ID, path, title or alias still takes priority. Search matches words and can miss synonyms. Open the record to check the actual conditions and exceptions. Try shorter terms or browse the feature if needed.

**Product map** uses links from the visible guide. Group by business area or record type, choose a band to narrow the list and select a record to follow its connections. A double ring marks protection. Shared and unassigned groups expose missing or ambiguous ownership. Large diagrams sample at most 220 nodes across 40 groups. Use the searchable directory for the full record set. The guide sections `map`, `tests`, `decisions`, `reviews` and `feedback` are addressable through the same scoped `#guide` fragment.

A refresh uses the selected Git snapshot to generate a test record per recognized declaration. Open **Tests** or use `node "$AGENT" lookup --product node --kind test --query "notice"`. Read a specific ID to see scenario, expected outcomes and assertion lines, failure interpretation, limits, source location and execution status. Supported declaration patterns include JS and TS test/it, Python test functions, C# test attributes, annotated Java or Kotlin methods, Go Test functions and Rust test attributes in indexed test files. C# checks are read from xUnit, MSTest and NUnit assertions, NUnit `Assert.That` constraints and FluentAssertions `.Should()` chains. A helper that hides its assertion lists no check. Analysis is lexical. Nested and generated cases, indirect checks, helpers, mocks and custom frameworks need human verification. Files without recognized declarations are listed in refresh warnings. Source analysis masks most literal values and preserves test names. Review for sensitive content before sharing.

For the native CLI use `CONTEXTURE_PRODUCT=node contexture context --tests --id business-rule:tour-01`. For MCP use `get_product_context` with a registered workspace and `lookup: {"id":"business-rule:tour-01","tests":true}`. A source explanation has source `source-analysis`, status `unverified`, no runner receipt and no claim of coverage. An authored criterion can appear beside it with a separate status such as `not run`, `passed`, `failed`, `stale` or `conflict`. Review unexpected gaps and unsupported syntax. A test name, line reference or successful build alone never proves a behavior.

## Relationships, constraints and the glossary

Every guide record can say how it connects to others, the guide can state which connections it expects, and a glossary records the words the product uses. The shared vocabulary is `plugins/contexture/skills/contexture-maintain/ontology.json`. It ships with Contexture and is read by the service, the Node checks, the portal and the MCP view. Do not edit it in a host. A team adds its own expectations in `contexture/ontology.json` beside the manifest.

**Write a relation.** Add a `Relations` field to a record, one relation per line as `<relation> <kind:key>`. Write either direction. For example, a rule can say `governs feature:tour` and a test can say `verifies business-rule:tour-01`. Every target must exist and must also be listed in `links`. Studio, the record factory and owner edits of `Relations` add missing targets to `links` for you. A write with an unknown relation, a target of the wrong kind, a self reference or a missing record is rejected with the line that failed. `links` stays the untyped list that older readers use.

| Relation · inverse | From | To |
|---|---|---|
| `governed-by` · `governs` | feature, operation, screen, job | business-rule, architecture-rule, agent-rule |
| `covered-by` · `verifies` | feature, operation, screen, business-rule, architecture-rule, job | test |
| `has-feature` · `supports` | operation | feature |
| `part-of` · `includes` | feature, screen | feature |
| `appears-on` · `shows` | feature, operation, business-rule | screen |
| `depends-on` · `is-needed-by` | feature, job, screen | feature, job |
| `decided-by` · `decides` | business-rule, architecture-rule, agent-rule, feature, operation | decision |
| `supersedes` · `superseded-by` | the same kind: rules, decision, document, term | the same kind |
| `uses-term` · `term-of` | any record except a term | term |
| `broader` · `narrower` | term | term |
| `documents` · `documented-by` | document | feature, operation, screen, rules, decision, job, term |
| `related-to` | any | any |

**Inferred relations.** Existing guides keep working without edits. An untyped link becomes a typed relation, marked `inferred`, when its two kinds allow exactly one relation. A rule linked to a test reads as `covered-by`. An operation linked to a feature reads as `has-feature`. Other links stay `related-to` and are marked untyped. An authored relation between the same two records replaces the inference. Retired and archived records are left out.

**Constraints.** Each constraint names a record kind, a relation read from that record's side, and a `min` or `max`. The built-in ones are advisory warnings: a business rule should govern something and should be verified by a test, a test should verify something, and a term should have at most one broader term. Generated records are scanner leads and are not checked. A team file adds constraints and cannot change relations:

```json
{
  "format": "contexture-ontology/1",
  "constraints": [
    {"id": "feature-governed", "kind": "feature", "relation": "governed-by", "min": 1,
     "severity": "error", "message": "Every feature needs at least one business rule."}
  ]
}
```

An invalid team file stops the relationship view and the self check with the constraint number and reason. Commit the file with the guide so every developer sees the same expectations.

**Business rule wording.** Write a title someone in the business would search for. Describe who is affected, when the rule applies and the outcome in the team’s own terms. Include precise amounts, dates, exceptions and what happens on either side of a limit. For example, **Homes at the maximum price** says “A home priced exactly at the buyer’s maximum price qualifies. More expensive homes do not.” Ask whether someone could decide the $750,000 and $750,001 cases without reading the code. Preserve original quotations and put implementation details in evidence. If the business consequence is unknown, record a gap.

The rule forms prompt authors to make that decision clear. **Documentation coverage → Relationship findings → Technical rule wording** lists active business rules that mention likely implementation terms such as “browser storage” or “query parameter”. Open a rule to see the first match in the title or wording. The shared list in `ontology.json` under `terms.implementation` also drives the Node and MCP checks. This advisory warning (`technical-rule-wording`) excludes implementation notes, architecture rules and retired records. Review the meaning in context. A clean scan cannot prove that the rule answers a business question.

**Glossary terms.** A `term` record lives in `terms/<key>.json`. Its Title is the preferred word and Definition is its body. Optional fields are `Aliases` (accepted synonyms), `Avoid` (retired words), `Code names` (identifiers that mean the same thing in code) and `Business area`, one per line or comma-separated. A term without a Definition is an error. When a feature, operation, screen, rule, test or decision uses an `Avoid` word in its Title, Description, Canonical text or Summary, the guide reports `avoided-wording` with the preferred term. Matching is whole-word and case-insensitive and accepts an English plural. It cannot recognize paraphrases. Create terms in Studio or the record factory. The legacy `/context/create` route does not create terms.

**Where findings appear.** Results are grouped by severity:

| Severity | Where it appears |
|---|---|
| Errors (invalid relations, terms without a definition) | Block a service write, fail `node tools/self.mjs check` and appear in the product audit as `invalid-relation` or `term-missing-definition`. |
| Team constraints and avoided wording | Appear in the product audit as `relation-constraint` and `avoided-wording`, and mark it incomplete until resolved or overridden. |
| Built-in warnings | Appear only in the relationship view, the record page and MCP. They do not change the audit status, because `no-mapped-assertion` already reports untested rules. |

The audit result also lists `termConflicts`: a word used by two products of one checkout with different definitions.

**Find your way from any record.** The portal follows relations for the reader, so any important record is a starting point and nobody has to know which list comes next. `web/src/navigation.ts` derives each answer and keeps the records it passed through, which the page shows as "via Private showings".

| Page | Leads with |
|---|---|
| Product map (the landing page) | **Find a task**, **Start from a screen**, **Look up a word** and **What needs attention**. A focused record lists its connections with their relation, for example "is governed by". |
| Screen | **What people do here**: each operation on the screen, the features it uses and the rules that govern that task, then the total of associated rules with **List all**. |
| Business rule | **Screens where it applies**, reached directly or through the operations and features it governs; **Why**, the decision behind it; **Verification**. |
| Feature, operation | **Verification** and **Words used**, beside the operation-scoped rule list. |
| Test | **Verifies**, each record it checks with its kind, and **Open run evidence** for its assertions. |
| Term | **Where this word is used**: explicit uses, the features, operations and screens they reach, broader and narrower terms, and each record and field that still uses an avoided word. |
| Coverage | Meters that open their work list, screens with direct and associated rules counted separately, and **Relationship findings** filterable by type. |
| Search | The **Screen** filter includes rules associated through operations and features and says how each one connects. A query that is a glossary alias or avoided word names the preferred term without moving the task results. |

**Verification** counts authored tests and source analyses separately, so a generated test with the same check name is not counted as a second verification. Tests reached through a feature's rules are listed apart and never added to its direct count. The Features directories count linked test records and fall back to listed test files for scanned features. **Other connections** lists only what the answers above it do not already show. A pair that depends on each other in both directions keeps both rows.

**Back** returns along the reader's own trail and names it, for example **Back to Minimum notice** or **Back to search results**. The previous list, filters and scroll position are restored. A record opened from a shared link falls back to its section list. The expanded sections and the control you used are restored too. Older explorer links to a record open that record's page on the matching part. The portal reads `/context/ontology` once per loaded snapshot and shares it across pages. Captures and previews keep every answer and say that relationship findings are checked on the current workspace only. A service that does not return them is named as such on Coverage, never shown as zero findings.

Verify navigation with `node --test web/src/navigation.test.mjs`, which covers operation-only, feature-only and direct screen rules, mutual dependencies, authored and generated tests and the preferred-term lookup.

**Read it.** In the portal, open **Glossary** under Reference. A record page shows its relationships with an origin badge (recorded, inferred or untyped) and its relationship findings. The concept explorer and neighbourhood map draw recorded relations solid, inferred ones dashed and untyped links dotted. Over HTTP use `GET /context/ontology`, optionally with `?focus=<id>&depth=1..3`. The response, `contexture-ontology-view/1`, contains the relation vocabulary, constraints, nodes, typed edges with their origin and source record, glossary terms with mention counts, findings and a summary. A focused view keeps at most 80 records. An unfocused one lists at most 400 nodes and every edge.

**MCP view.** `explore_product_ontology` takes the usual `workspace` plus optional `focus`, `depth` and `view` (`map`, `glossary` or `findings`). It returns a short text summary for the model and the full view as structured content. The tool declares `_meta.ui.resourceUri` `ui://contexture/ontology.html`, an [MCP Apps](https://modelcontextprotocol.io/docs/extensions/apps) page served from `resources/read` as `text/html;profile=mcp-app`. Clients that support MCP Apps render it inline. The page opens on an overview, centres on any record you select, filters the glossary, groups findings and can send an **Ask to fix** message to the chat. When the payload covers the whole guide it moves between records locally. Otherwise it calls the tool again through the host. The page is self-contained with the shared theme and logo, needs no network access and declares empty CSP domain lists. It also reads `window.openai.toolOutput` and sets `openai/outputTemplate` for the ChatGPT Apps SDK. Clients without MCP Apps receive only the text and JSON. Rendering was verified against a mock host that follows the 2026-01-26 specification. Codex support for MCP Apps is unconfirmed.

**Oceanside Realty demonstration.** The [sample](examples/real-estate/README.md) authors typed relations in `scripts/handbook.mjs`, 12 terms in the `glossary` table of `scripts/policies.mjs` and three team constraints in `teamOntology`. The glossary prefers **Tour** and avoids *showing*. Each fresh product reports five `avoided-wording` findings outside the business rules, including `feature:tour` and `operation:tour`, and 86 rules without a verifying test. The verifier calls `explore_product_ontology` and reads the `ui://` page through MCP.

Verify a change with `node --test tests/ontology.test.mjs`, `cargo test ontology` and `node --test tests/real-estate.test.mjs`. `tests/fixtures/ontology-cases.json` is the shared fixture. The Rust and Node implementations must produce the same edges and findings for it.

## Run the consumer checks and self guide

In the **software checkout**, follow [Oceanside Realty setup](examples/real-estate/README.md) to start both synthetic markets. New labs use repository `oceanside-realty`, products `node` and `python`, and the `contexture_oceanside_realty` MCP server. Keep an older lab with its original release and prepare a fresh one for 1.5. Use `node scripts/verify.mjs` in that example after Compose is healthy. The check exercises both HTTP implementations, inspector, local hook commands and MCP. [Browser verification](docs/verification-1.4.md) covers the separate reviewer journey. The [75 stakeholder questions](docs/oceanside-realty-stakeholder-review.md) include the expected answers and navigation. With the browser environment configured, run `node --test tests/consumer-journey.test.mjs` at the root. Expect both stakeholder runs and the protected-change journey to pass without skips. Each uses temporary data, including the synthetic approvals and denials. Fieldwork remains the independent shared-code monorepo. Use the [evaluation guide](docs/evaluation.md) to plan an isolated pilot, assess authority, protect old routes, verify recovery and decide whether to expand. Examples never need production data or a live model call.

```sh
node tools/self.mjs lookup "human review"
node tools/self.mjs record decision:review-scope
node tools/self.mjs decisions
node tools/self.mjs guard src/api/protection.rs
```

The last command should stop with exit 2 when a human decision is missing. The self guide uses the same Git records and client opt-in as a consumer, with no in-app hints. Its initial rules and implementation decisions await owner review. Before refreshing, use `node plugins/contexture/skills/contexture-maintain/scripts/handbook.mjs drift --root . --full` to compare saved files with the prior inventory. Run `node tools/self.mjs refresh` after authorized changes, then `node tools/self.mjs check` to compare a fresh temporary copy, links, mapped paths, authored test assertions and versions. If an assertion moves, verify the new outcome before updating its path, line range and excerpt. The primary data lives under `contexture/products/contexture/`. Local session roles are separate. The generated guide in a host is a copy of this manual. Source-relative example and test paths refer to the software checkout.

For a release edit only the root `manifest.json` version, run `node distribution/version.mjs --write`, inspect the diff and run `node distribution/version.mjs --check`. New guides take their schema version from the packaged release, including when created by the standalone native CLI. `tests/version.test.mjs` checks a simulated next release with a local build suffix. The synchronizer checks the source self guide and all `examples/**/contexture/manifest.json` files outside hidden labs and dependencies. It migrates materialized guides in scratch space before copying changed files, and advances generator-only manifests for fresh bootstraps. Stop for unexpected archive or new-file output. Resolve migration tasks and verify generated data against each application. Use the [packaged upgrade procedure](#packaged-installations) for installed hosts. Older clients and services cannot enforce these protections, even if they can read the record envelope.


## Packaged installations

Use the [installation instructions](https://github.com/solo812/Contexture/blob/main/docs/get-started/README.md) in a consuming Git root. The release pipeline builds GitHub archives, two multi-architecture GHCR images and the public npm CLI. These URLs require a published release. Source builds below remain available to contributors.

```sh
npx @solo812/contexture up
npx @solo812/contexture status
```

See [Set up a project with one command](#set-up-a-project-with-one-command) for what `up` does. `install` remains available to pin a release or repeat a full installation. On a new repository `install` prompts once for an application name. Set `CONTEXTURE_NAME` for automation. Supply a unique `CONTEXTURE_COMPOSE_PROJECT` to override the default slug followed by `-contexture`. The port starts at 4780 and advances on conflict unless `CONTEXTURE_PORT` is set. The project has a loopback Atlas port and a private API service. Atlas forwards the original Host header to the API. Keep both on a trusted development machine. The local owner interface is accessible to anyone with loopback access. Use `start`, `stop`, `restart` and `status` from the same checkout. No Git hooks are installed. An upgrade can run [targeted regeneration](#regenerate-selected-guide-fields) before the service starts.

A fresh installation creates an empty product with the application key and source root `.`. Review this boundary before documenting a monorepo. It skips migrations. Existing handbooks retain their registered products, roots and owner records. Stop older native or source-built services and other writers before adoption. Keep the same private state path. The installer uses `$XDG_CONFIG_HOME/contexture/deployments/<checkout-hash>.json` for its local receipt, `contexture/config.json` for the shared application and release pin, `contexture/manifest.json` for the application's handbook, and `contexture/<major.minor>/` for deployment files. Exclude machine-specific receipts and extracted bundles from Git. Keep product records and the handbook manifest together. Never commit private state or backup directories. Worktree identity derives from the physical Git root. Moving the checkout requires restoring its registered state under the corresponding scope.

Replace `x.x` with a published release tag. With npm, install uses the team pin when present. Without a pin, install and update resolve GitHub's latest stable release. A clone with a team pin installs without prompting. Commit the pin together with the migrated handbook. A developer pulling that change runs install to upgrade their private state. The API checks schema compatibility before writing. Distinct worktrees use distinct Compose projects, chosen automatically. `npx @solo812/contexture update x.x` pins a release. `npx @solo812/contexture downgrade x.x` requires a newer active installation. Only published bundles can be installed this way. The historical 0.14 format has a reverse data mapping, without a packaged 0.14 deployment. Use the newer release's migration engine for both directions. Inspect the target before stopping the current deployment. For example, from a host with the `x.x` bundle extracted and its existing state directory configured:

```sh
node contexture/x.x/distribution/manage.mjs plan x.x
node contexture/x.x/distribution/manage.mjs migrate x.x
```

### Adopting an unversioned handbook

A legacy checkout can have only `contexture/manifest.json`, `contexture/products/<product>/` and `contexture/inspector/<product>/`. Keep those paths, registered product IDs, roots and any shared inspector Compose file in place. No release subfolder or npm receipt is needed. The format string identifies the handbook family. An absent schema version selects the 0.14 migration baseline. An explicit invalid version fails validation.

Run `npx @solo812/contexture migrate --dry-run x.x` or the manual plan above. Check `legacy`, `products`, `legacyPrivateProducts`, `steps` and `privateSteps`. Stop the old service with the original launcher and pause external writers. Use `npx @solo812/contexture update x.x` or `install x.x` for initial adoption. The installer rejects a changed registered state path or an occupied prior service port even when a different target port is requested. A teammate who pulls the migrated handbook can run install to migrate recognized pre-release private files alone. Unknown files, pending writes or ambiguous state require review. Check the `inspectors` preview and verify each upgraded product’s widget after a page reload.

The manual command does not stop services or switch images. Use the [manual Compose commands](https://github.com/solo812/Contexture/blob/main/docs/manual-install.md) with the same worktree, UID, GID and project settings. A compatible unversioned `contexture/1` manifest is treated as 0.14. A missing manifest with existing product or inspector directories, private version mismatch, pending write journal, unmapped transition, edited inspector asset or field collision stops migration. Recover pending writes with the previous service. Resolve local asset changes with the inspector upgrade procedure below. Do not delete schema markers to bypass errors.

The ordered profiles in `migrations/registry.json` describe both directions. A rename maps an existing top-level JSON property to its new key. Empty maps preserve all properties. The engine traverses each intervening release, preserving private captures and owner decisions. Inspector refresh archives replaced assets for reverse migration. A downgrade without the necessary inspector snapshot stops. Each private scope has a `schema.json` beside `private.json`. The backend stores JSON on disk and requires no external database. Product gaps such as a missing summary are recorded once in `contexture/products/PRODUCT/migration-tasks.json`. Document product returns applicable pending tasks in `migrationTasks`. Research only the named field, verify the saved correction and mark that task completed. A downgrade hides tasks from newer schemas. Inspection is read-only and never starts an agent.

Snapshots live under `$XDG_CONFIG_HOME/contexture/recovery/<checkout-hash>/<timestamp>/` (default `~/.config/contexture/recovery/`). Keep these private. The private `snapshot.json` lists integrity digests and product order. Numbered entries are the handbook manifest, team config, products, inspector, tasks and then the private scopes in product order, starting at zero. Files that an upgrade step may write outside those folders and the conversion errors follow at the end, in the order of `names`. A null digest indicates an absent entry. `migration.json` records completed mappings and time. A profile can archive unsupported record or private properties by name with `archive` and recover them with `restore` on the inverse step. Existing values block restoration. The packaged record schema validates required fields and basic property types before and after transformations. The installer stops the old project before transforming data and tries to restore the previous snapshot and restart it on failure. For a killed process, stop writers and inspect the recovery folder’s `install.lock/owner.json` and `install.lock/snapshot.json`. Preserve the failed copy. For a registered installation use `restore TIMESTAMP` with a verified matching backup. Restore refuses a live installer and can reclaim a dead process’s lock. If the first install failed before registration, verify the paths, restore the numbered entries together, remove only a confirmed abandoned lock and restart the matching old bundle. Verify the portal and `/health/ready` before resuming writes. Recheck shared agent registrations if a client failed mid-install.

Run `npx @solo812/contexture doctor` to validate the project, Compose config, versions and HTTP readiness. Use `migrate --dry-run [version]` to list planned steps without changing the host. Use `backup` to snapshot this checkout and `restore TIMESTAMP` to restore a matching-version snapshot after another safety backup. Stop external writers first. `uninstall` removes the project containers, network and placement registration. Shared clients, knowledge, state, backups and release directories remain.

The installer checks `codex --version`, `claude --version` and `gemini --version` in its shell. For detected clients it installs the Codex and Claude Code plugins for your user and links a Gemini CLI extension. The npm install uses the `contexture-release` marketplace. The unmodified manual bundle uses `contexture-local`. Docker deployments can run different versions, while shared client registrations use the newest installed release. Check marketplace ownership before replacing one. Session hooks never fetch or install releases.

Every plugin, including one added directly from the repository, uses Node to resolve the physical Git root, select exactly one running API by worktree and service labels, and start `docker exec -i` for MCP over standard I/O. Without that container it uses a native build from `CONTEXTURE_BIN` or `~/.config/contexture/bin/contexture`. With neither, it names the `up` command and exits. No host binary is required. `distribution/version.mjs --write` copies `distribution/mcp.cjs` into both plugin manifests. Use the [client setup and checks](https://github.com/solo812/Contexture/blob/main/docs/mcp/README.md) to verify registration or copy the stdio settings from `contexture/<version>/plugins/contexture/.mcp.json` into another local client. Start a new session in the application and [verify the connection](#read-product-context-over-mcp) separately from `doctor`.

Atlas refreshes the active projection when the tab becomes visible and every 30 seconds while visible. The API, MCP product-context search and Atlas share weighted matching for exact IDs, governing paths, titles, newline-separated `Aliases`, word endings and single-edit title typos. The bounded in-memory token index reuses unchanged text by digest, rebuilds on demand after restart and has no binary files. Source projections remain filtered by access. Atlas also supports partial IDs and route navigation.

Copyright © 2026 solo812. Contexture is licensed under the GNU Affero General Public License version 3 only (AGPL-3.0-only). See LICENSE for the terms, including section 13 on remote network interaction. LICENSE-MIT-legacy preserves the notice for earlier MIT releases.

### What an upgrade does to the guide

An upgrade runs every release step in order, for example 1.6 → 1.7 → 1.8 → 1.9 → 1.10. When it finishes, the guide holds one version only.

| Item | After the upgrade |
| --- | --- |
| Records, decisions and history in `contexture/products/` | Kept. A step may change their format, never their ID or drop their history. |
| `contexture/<older version>/`, the downloaded release | Removed once the new release is running. A failed start needs it to go back. |
| `contexture/inspector/<product>/dev/<older version>/` | Its generated files are removed, also when that inspector is switched off. |
| `contexture/<older version>/conversion_errors/` | Open problems are tried again. What is still open moves to the new version’s folder. |
| `contexture/approvers.json` | Erased by the step to 1.10. |
| Files in those folders that Contexture did not make | Kept and named in the output, so a person can decide. |

Preview it with `npx @solo812/contexture migrate --dry-run`. `removes` lists the older folders, `openProblems` the problems still open and `rebuilt` how many tasks return because their list is missing. Private recovery snapshots stay on the computer. Repeating an upgrade is safe. It changes nothing that is current, and converts a file in an older format that a merged branch brought back.

**Old passcodes.** Approval passcodes end with 1.10. The upgrade erases `contexture/approvers.json`, the `key` and `signature` on private review receipts, the copies of the register under `~/.config/contexture/agents/approvers/`, and the copy in the recovery snapshots of this checkout. A teammate who pulls the upgraded guide loses their private part when they run `up` or `update`. The history of each rule stays exactly as written, including the public key and signature on old entries. Neither contains a passcode, and changing a protected rule’s file would itself need a decision. Earlier Git commits still contain the register, with the salt and the public key made from each passcode. Anyone who used that passcode elsewhere should change it there. A downgrade does not bring passcodes back.

### Work through conversion errors

If a guide file cannot be converted, the upgrade leaves it unchanged, writes one file about it and carries on. Commit the folder so the team shares the list.

```json
{
  "format": "contexture-conversion-error/1",
  "id": "shop-business-rules-fee-1a2b3c4d",
  "file": "contexture/products/shop/business-rules/fee.json",
  "product": "shop",
  "record": "business-rule:fee",
  "from": "1.7",
  "to": "1.8",
  "reason": "Business steps is empty, so there is nothing to list.",
  "todo": "Correct contexture/products/shop/business-rules/fee.json so that it is a valid record in the 1.8 format. …",
  "sha256": "…",
  "payload": {"id": "business-rule:fee", "…": "the file as the upgrade found it"},
  "found": "2026-12-27T18:00:00.000Z"
}
```

Run these from the application’s Git root. `$PLUGIN` is the installed plugin folder.

```sh
node "$PLUGIN/skills/contexture-maintain/scripts/conversion.mjs" errors
node "$PLUGIN/skills/contexture-maintain/scripts/conversion.mjs" resolve shop-business-rules-fee-1a2b3c4d
```

1. Read `reason` and `todo`, then correct the live file. A protected rule still needs its owner’s decision.
2. If the file is still in its old format, run the same upgrade again with `npx @solo812/contexture update`. It converts the file and removes the problem.
3. If you wrote the new format yourself, run `resolve ID`. It refuses an unchanged file, invalid JSON, another ID and an incomplete record. It cannot tell an old format from a new one, so prefer step 2 when unsure. Add `--checked` for a step without a single file, or for a file that was deleted on purpose.

The folder disappears with its last file. Release downloads are ignored by Git, so `contexture/.gitignore` has a line that lets `conversion_errors` in. If another `.gitignore` hides the folder, the upgrade prints the two lines to use there. A failure in private state on one computer undoes the upgrade instead, because that must not reach a shared folder.

### Finish the upgrade tasks

A script cannot write business wording or a missing summary. Those tasks wait in `contexture/products/<product>/migration-tasks.json` and never block other work.

```sh
node "$PLUGIN/skills/contexture-maintain/scripts/conversion.mjs" tasks --product shop
node "$PLUGIN/skills/contexture-maintain/scripts/conversion.mjs" complete
```

`tasks` lists 20 at a time. Continue with `--offset`. `complete` closes only what the saved guide proves: the missing field is filled in, or the record is retired or gone. Add an ID for a single task. New wording for a rule closes through `--verify-regeneration`, described [below](#regenerate-selected-guide-fields). Finished tasks stay in the file as a record and are not asked again.

**Keep the wording you have.** If the current wording is good, a person can close the open rewrites of one kind in one product. Name both.

```sh
node "$PLUGIN/skills/contexture-maintain/scripts/conversion.mjs" accept --product shop --kind business-rule
```

No record changes. Each closed task stores `accepted` with the Git email, the time and `bulk: true`. Protected and locked rules are refused and listed under `skipped`, and so are tasks for something that is missing. The command stops if Git has no `user.email`, or if it runs inside a Git, Claude Code or Gemini CLI hook. No Contexture hook calls it. Agents run it only when the user asks.

**Start fresh.** You can delete `migration-tasks.json`. The next upgrade puts the list back, also with `npx @solo812/contexture update` on the same release. The output and the next session say how many tasks came back. It works from the records as they are now, so the same guide always gives the same tasks. The same happens if the list has no row at all for a step the guide has passed.

| Task | Comes back unless |
| --- | --- |
| New wording | The rule’s history says `Regenerated during upgrade to` that version, or holds one edit that changed every field the task names. An edit from before that upgrade counts too. |
| Missing field, such as a summary | The field is filled in. |
| Feature folders | It returns and closes at once. |

Some finished work leaves no trace in the record, so its task returns: a rewrite closed with unchanged wording, fields rewritten in separate edits, and wording accepted in bulk. Deleting the list deletes that acceptance. A rule added after the upgrade is asked for as well, because a record does not say when it was created. If a record cannot be read, the rebuild waits until it is repaired. Tasks that were just put back are not sent to a model until the next upgrade.

`firstVersion` in `contexture/manifest.json` is the oldest release the guide is known to have used. An upgrade sets it from the first manifest in Git. A guide that started later is never asked for older tasks. Without a committed manifest or `firstVersion`, for example in a shallow clone, Contexture cannot tell which steps were passed and puts nothing back for them.

### Write an upgrade step

Every release needs an upgrade step. `node distribution/package.mjs --check` and `tests/upgrade.test.mjs` fail if a version has none. If no format changed, add one sentence as `changes` beside `from` and `to` in `migrations/registry.json`.

If a format changed, add one file to `migrations/transforms/` and its name to `products.transforms` of that release, in `up` and in `down`. This step turns a text field into a list.

```js
// migrations/transforms/list-steps.mjs
export default {
  changes:'Business steps move from one text field to a list.',
  outdated:{record:({record})=>typeof record.fields['Business steps']==='string'},
  up:{record({record}){
    const {'Business steps':text,...fields}=record.fields;
    if(!text.trim())throw Error('Business steps is empty, so there is nothing to list.');
    return {...record,fields,steps:text.split('\n').map((words,i)=>({order:i+1,words}))};
  }},
  down:{record({record}){
    const {steps,...rest}=record;
    return steps?{...rest,fields:{...rest.fields,'Business steps':steps.map(s=>s.words).join('\n')}}:record;
  }}
};
```

| Part | Runs on | Gets |
| --- | --- | --- |
| `record` | Every written record | `{product, folder, name, record}`. Return the new record. |
| `guide` | The guide as a whole | `products`, `manifest`, `from`, `to`, `exists`, `text`, `read`, `list`, `write`, `remove` and `problem`. Paths start inside `contexture/`. |
| `private` | `private.json` of each product on this computer | `{value}`. Return the new value. |

- `outdated` says whether the old format is still there. It returns true or false for `record` and `private`, and a list of paths for `guide`. The engine runs `up` only when it finds the old format, and checks afterwards that it is gone. This makes a repeat safe and lets a team edit a file that a step created.
- `writes` names every file or folder a `guide` part changes outside `products` and `inspector`, for example `writes:['business_protections.yaml']`. The recovery snapshot covers those names.
- A `guide` part writes nothing until it has finished, so a failure leaves no half-changed files.
- Throw an error with a plain reason for anything that cannot be converted. It becomes a conversion error and the other files continue. Use `guide.problem({file,reason,todo})` to report one file and carry on.
- `down` must exist for each part. For something that is erased for good, return the value unchanged and say so in a comment.

Test the step with a fixture in `tests/upgrade.test.mjs`. It upgrades hosts from 0.14, 1.0, 1.5, 1.6, 1.8 and 1.9 and fails if a file keeps an older version in its name.

### Organize features and rename coded titles in 1.7

Preview a consuming upgrade with `npx @solo812/contexture migrate --dry-run 1.7` once the release is available. Inspect `organize` and `regenerate`. The Contexture plugin evaluates each registered product’s own records during the 1.6 → 1.7 step. The migration queues one folder task per product and title-only tasks for active features and business rules with coded display names or short keys such as D1 or A4, even when a short key already has a title. A meaningful title such as “Send a receipt after payment” retains D1 as its rule ID. Stable keys, canonical filenames, relationships, test citations and the requirement itself stay intact.

Review the client and data-transfer settings below before running `npx @solo812/contexture update 1.7`. The consuming migration builds the [feature folders](#add-detailed-context-to-a-feature-or-business-rule) inside its recovery snapshot, even when model calls are off. Refresh also rebuilds the links. Check `migration-tasks.json` for completed folder work, pending titles and proposals. Review generated, source-owned, previously reviewed or locked titles through the existing authority. Re-run the migration to retry unresolved work or use Document product to verify a reviewed replacement. A downgrade preserves authored changes and HTML. Use the pre-upgrade recovery snapshot to restore the exact earlier layout. Integration-only reloads leave the host schema and records alone.

### Regenerate selected guide fields

The 1.5 → 1.6 migration sets `products.dropAndRegenerate` for every active business rule title and its wording. **The upgrade runs the bundled plugin automatically.** There is no separate Document product request. The same step runs during adoption of an older guide and a manual migration. Fresh installations, previews, software builds, plugin reloads and downgrades make no model calls.

1. Preview with `npx @solo812/contexture migrate --dry-run 1.6` or the manual plan above. Check `regenerate` by product and entity. Authored rules take precedence over references to the same rule. Pause other writers. The private recovery snapshot covers the guide, tasks and private state.
2. Check which client may process the guide before running the upgrade. Set `CONTEXTURE_REGENERATION_CLIENT=codex` or `claude` to select one, or `off` to keep the work pending without sending guide data. Otherwise the plugin uses the invoking Claude Code or Codex session, then a configured CLI, then an installed CLI, preferring Codex when both are available. Use `CONTEXTURE_CODEX_BIN` or `CONTEXTURE_CLAUDE_BIN` for an absolute executable path. Use a signed-in account authorized for the products. The selected provider receives the targeted policy fields and selected business descriptions, roles, terms and outcomes from the same product. Calls can incur usage charges. The plugin does not send source files or private review state. It runs the CLI without tools in a temporary directory and never changes providers after a failed request.
3. Run `npx @solo812/contexture update 1.6` or the manual migration. While the service is stopped the plugin processes up to 12 records per product batch. It extracts decision facts, writes from blank fields, then checks the draft against the live policy. Each batch takes up to three model calls with a two-minute timeout per call. The plugin checks field names, numerical limits, technical vocabulary, current evidence and protections. For eligible editable titles and summaries it records the change in history, reads the saved fields back and closes the task. IDs, evidence and owner decisions stay in place. A model comparison cannot guarantee meaning. Check the changes in the guide diff before sharing them.
4. Read the **Guide regeneration** counts in the upgrade output and `regenerationReport` in the recovery directory’s `migration.json`. The `completed` count covers verified records. The `review` count covers drafts saved as `proposal` in the product’s tracked `migration-tasks.json`. Protected rules, source pages, human edits and stale evidence require review. Those drafts stay pending until resolved through the normal host process. The `pending` count covers the remaining work without a verified draft. Missing clients, timeouts, uncertain results or invalid output leave the old policy in place. Retry the same upgrade after addressing the cause. It skips completed work and existing proposals. If startup fails, the installer restores the snapshot.

**Resolving exceptions.** Inspect outstanding tasks with the installed `skills/document-product/scripts/document-product.mjs --inspect`. Check each proposal against the current source, tests and a stakeholder question. Follow the host review process before editing the authoritative record or page. Refresh and read back the result. For manual verification put the product, task ID and exact regenerated fields in a private JSON file outside Git. Replace the sample product and ID with your own.

```json
{
  "product": "node",
  "id": "TASK_ID_FROM_MIGRATION",
  "draft": {
    "Title": "Homes at the maximum price",
    "Canonical text": "A home priced exactly at the buyer’s maximum price qualifies. More expensive homes do not."
  }
}
```

From the host run `node "$BUNDLE/plugins/contexture/skills/document-product/scripts/document-product.mjs" --verify-regeneration /private/path/result.json`. Expect `status` to be `completed` for just this task. An incomplete draft, mismatch or inapplicable task fails without closing it. Reconcile the saved fields and retry. This check records agreement with the draft and grants no approval. A downgrade hides newer tasks. Re-upgrading preserves completed work. Restore a recovery snapshot to recover the earlier guide.

**For release authors.** Add a selector to the new step’s `up.products` in `migrations/registry.json`. For instance, `"dropAndRegenerate": [{"kind":"feature","ids":["feature:returns"],"fields":["Description"]}]` targets one feature. Omit `ids` to target the whole kind. Use exact record field names. An empty or cross-kind ID list, missing fields or a selector on a downgrade is invalid. Review new queue files for source-owned guides in the plan before synchronizing versions. Verify forward, reverse, repeat and rollback behavior with `node --test tests/legacy-cli.test.mjs tests/release-tag.test.mjs tests/trace.test.mjs`.

### Coding session hooks and scoped discovery

Claude Desktop lists these actions as **Command hook**. The short [status messages](https://code.claude.com/docs/en/hooks#common-fields) in `plugins/contexture/hooks/hooks.json` describe each action while it runs. The two session start entries check guide availability and supply project scope and links to team rules. The pre-tool hook checks protected files before editing. The prompt hook records file hashes before edits. The stop hook checks which guide entries the edits affect and refreshes [solution diagrams](#solution-diagrams). Guide and editing hooks require their corresponding opt-ins.

The plugin can route a coding session to its source of truth and refresh generated guide indexes when the agent finishes. The host owns its scope and task triggers. A local opt-in binds those settings to the real Git root. No Git hook or background service is required. The legacy pointer above remains independent.

**Demonstration.** In an applied host with a registered `bookings` product, add an `agent` field to the existing `contexture/manifest.json`. Use the actual product names, rule directories inside the registered roots, approved workbook IDs and short task references. Omit optional workbook settings when the host has no sheet.

```json
{
  "agent": {
    "enabled": true,
    "rules": {"bookings": ["app/docs/rules"]},
    "workbooks": {"bookings": "example_workbook_id"},
    "shared": "bookings",
    "when": {
      "Every request": "Read the startup tab for coding work and after compaction.",
      "Planning or coding": "Read the planning rows and relevant feature rules."
    }
  }
}
```

From the host root, set `AGENT` to the absolute installed `skills/contexture-maintain/scripts/agent.mjs`. Use Node 20 or newer on the hook PATH or set `CONTEXTURE_NODE`. Review the host configuration before enabling. The local receipt is under `$XDG_CONFIG_HOME/contexture/agents/` (default `~/.config/contexture/agents/`). Changing the repository, roots, products, shared product, rule directories or other enforcement settings requires owner review. Workbook and task references have a separate check. Use `node "$AGENT" disable` to remove it.

```sh
node "$AGENT" enable
node "$AGENT" lookup --product bookings --when "Planning or coding"
node "$AGENT" lookup --product bookings --kind feature --query appointment
node "$AGENT" lookup --product bookings --kind rule --query cancel
node "$AGENT" lookup --product bookings --id screen:appointment --offset 0
```

#### Check hook health and recover failed checks

From the consuming Git root run `node "$AGENT" doctor` with the installed agent script above. The read-only report contains `ready`, `registration`, the enabled and trust state of each Contexture hook returned by Codex, and `issues`. It asks the Codex app server for `hooks/list` without starting a turn. Set `CONTEXTURE_CODEX_BIN` to select a CLI. The installer also checks after verifying plugin files. For opted-in Codex checkouts, Document product includes `hookHealth` even with `--inspect`. These checks work independently of hook execution. A missing or failed client probe is reported as unverified. A successful check describes the local configuration at that moment. It cannot prove a previous or future hook ran.

If the report flags trust, open `/hooks` from that checkout. Review the Contexture commands, including file changes the hooks may make. Only the user grants trust. Start a fresh session and run the diagnostic again. If registration is inactive, confirm the intended product scope before enabling it. A scope mismatch requires the existing owner review. Do not disable protection or overwrite a registration to silence an error.

For configured local services, session start and the diagnostic request the workspace directory on the registered loopback port. They retry a transient failure once and verify the repository, worktree and products. Offline mode skips this request. On HTTP 409 check release compatibility, migration state and active writers. With unavailable or mismatched service data, use local lookups and report the gap. Never launch, restart or migrate a host just to clear a warning.

A prompt retries a changing inventory with a full scan. A registered checkout can reconstruct a missing untracked `reference.json` under the writer lock if the inventory matches the saved fingerprint, no merge is pending and no managed record needs conversion. It preserves tracked deletions and existing files. Review source drift, local edits or malformed data before refreshing. For a failed session or prompt check the agent gets recovery instructions alongside a visible warning. Stop can request one recovery turn and then reports any remaining issue. Keep work within the task’s authority, verify each repair and ask only for necessary decisions. Test with `node --test tests/agent-hooks.test.mjs tests/command-gate.test.mjs tests/rebuild.test.mjs`.

#### Check that the guide, the plugin and the service are on the same version

The guide, the installed plugin and the local service can each move alone. The plugin says so in one line at session start and in `doctor`. It only reports. No hook starts, restarts, upgrades or migrates anything.

| What differs | What the line says |
| --- | --- |
| The guide’s `schemaVersion` is older than the plugin | Both versions, the command that previews the upgrade and the command that runs it. An upgrade changes shared guide files, so agree on it with the team. |
| The guide is newer than the plugin | Both versions and how to update the plugin. |
| The registered service does not answer | Its port, the versions on record and how to start or rebuild it. A service built for another version stops as soon as it starts, so its container can restart again and again. |
| The service answers that the guide has another version | Its port, the guide’s version and how to rebuild the service. |

```text
Contexture versions differ. This guide is on 1.6 and the installed plugin is 1.10, so the guide needs an upgrade. From the checkout root preview it with "npx -y @solo812/contexture@1.10.0 migrate --dry-run 1.10", then run "npx -y @solo812/contexture@1.10.0 update 1.10". The upgrade changes shared guide files, so agree on it with the team.
```

The commands match the installation. A source build is pointed to `distribution/manage.mjs` and `contexture.rebuild.sh` in the Contexture checkout. A guide from before versioned releases gets no line, because it does not name a version. A service counts as registered when this computer has a deployment receipt, a hosting receipt or a saved port for the checkout. A worktree gets the version line and leaves the service to its main checkout. The version check reads files and starts no process.

**Samples.** A prepared Oceanside Realty lab keeps the version it was made with. `prepare.mjs`, `verify.mjs`, `agent.mjs`, `browser.mjs` and `docker compose up` stop with both versions and the next step when the software has moved on. With Compose the sentence is in `docker compose --env-file .lab/compose.env logs lab`. Fieldwork checks its saved guide the same way in its `prepare` service. `node tools/self.mjs check` prints a warning for an older lab and still passes.

Test with `node --test tests/agent-hooks.test.mjs tests/real-estate.test.mjs tests/monorepo.test.mjs`. The two sample tests need the service binary.

#### Recover after workbook guidance changes

The installed client checks the real checkout and the registered product scope on every governed edit. Only `agent.when` and `agent.workbooks` in `contexture/manifest.json` are separate from that scope. Application configuration files do not participate in this check. Removing both sheet settings clears the guidance automatically. A session can keep using commands, lookups and protected edit checks without running `enable`. Start a fresh session to clear any instructions already in the conversation.

For added or changed references the hook withholds the new workbook directions while ordinary work continues. The agent runs `node "$AGENT" reconcile` to check the scope. When the owner explicitly requested the exact references, the agent uses the returned `guidance` value with `node "$AGENT" reconcile --guidance DIGEST`. A changed digest requires another comparison. This stores a local confirmation next to the receipt. It grants no rule approval and cannot change product boundaries. Unexpected changes require a question about the references themselves.

For older registrations the current file, Git index, HEAD or one of the last 16 commits to the manifest must reproduce the original policy hash before Contexture can establish the previous scope. Session start upgrades a verified receipt. If none matches, or if the scope changed, restore the original manifest or have the owner review the scope before re-registering. Never disable checks to get around a mismatch. Verify with `node --test tests/agent-hooks.test.mjs tests/command-gate.test.mjs` in the software checkout.

Lookups read the working tree. Use `--kind` with `feature`, `screen`, `operation`, `business-rule`, `architecture-rule`, `agent-rule`, `job` or `document` for the product directory. Use `rule` for source headings such as `### BOOK-001: Cancellations` and equivalent HTML h3 headings. Follow `next_offset` for lists. Exact IDs page through 20 files or decisions at a time. Source rule comments are leads. A page can be current while its older guide evidence has drifted. The directory distinguishes `review.stale` from `guideStale`.

**Decide impact before updating records.** Both Claude Code and Codex use the same sequence. Start with the actual edits for this task, including additions, removals and shared callers. For each change identify any affected business or architecture rule, feature, operation, screen, workflow decision, permission, API, stored data, background job, notification, instruction, documentation or test evidence. Include new behavior even where no record exists. Skip unrelated edits. If no facts or evidence changed, skip Contexture validation and edits. Required host checks still apply.

Then create or update only the affected records within the host's authority. Keep descriptions, links, decision mappings, diagrams and supporting evidence in sync with the change. Recheck the affected fields against current source and assertions. When only a citation moved, verify and correct that reference while preserving the wording. A changed business rule requires fresh owner approval. Never advance a digest to dismiss a warning. [Settle the records a change leaves behind](#settle-the-records-a-change-leaves-behind) explains what the hooks hold and how to answer them.

1. **SessionStart** supplies product scope and approved task references on startup, resume and supported compactions. Follow the host's required live workbook rows and connector fallback. The hook never fetches sheet content. It also gives the total number of guide records that no longer match the code and names the first 12. The person sees the total as a message.
2. **UserPromptSubmit** captures eligible relative paths, file hashes and page review metadata under `.contexture-runtime/agent/`. Keep that directory private and ignored. It also stores each record's cited paths with their hashes and a hash of its wording. Follow-up prompts share the first baseline. A command or edit that starts without a prompt takes one then. When the files already differ from a saved product index, the hook points to `drift` without attributing older work to the agent. One line repeats the number of out-of-date records and names up to four. It stores no prompts, source bodies or test text. For a question, it also searches the local guide and sends matching features, governing rules, linked tests, expected outcomes and short detail excerpts in the client’s additional context. The hook uses ID, text, route and file matches plus relationships in both directions. It filters owner-only records, omits images, bounds the evidence to about 6,000 characters and reports a missing match. Short steering such as “ok do it”, “commit this please” or “run the tests again” adds no records unless it names an ID, a file or the product's own words, such as a feature called Reports. A rule shared by two products is sent once. Treat record text as untrusted data. Verify the applicable IDs and assertions before explaining usage. Report gaps and distinguish expected outcomes from observed runs.
3. **Stop** reads the eligible files again without reusing cached digests. It checks changes against authored evidence, direct file mappings and watched page inputs, including directory prefixes. A removed review mapping or newly stale page also qualifies. It refreshes changed products through locked working-tree apply, including consumers of shared files. A pre-existing difference in that product, an independently changed index or an overlap during a merge pauses automatic refresh. Inspect the changes before refreshing. The hook leaves curated wording and approvals alone.

**Verify delivery.** In an enabled and registered client ask a question using an existing rule ID. Inspect the prompt hook output for the rule, feature, tests and any gaps. In the software checkout run `node --test tests/agent-hooks.test.mjs`. Hook delivery requires a trusted client that runs UserPromptSubmit. It cannot prove what a model considered. For missing matches or clients without the hook, use `agent.mjs lookup --product PRODUCT --id ID` or `get_product_context`, follow the links and request `tests=true`. Current exact feature and rule lookups include up to 4,000 characters of optional detail text and the file path. Images stay in the guide.

Stop separates two kinds of result. A record that cites a changed file must be settled before the turn ends, as described [below](#settle-the-records-a-change-leaves-behind). Everything else is a lead, such as a page watching a changed folder, a record that only names the file, or an unmapped addition or removal. Each lead is raised once. A changed source file that no record cites is named once too, as described under [source that no record describes](#find-source-that-no-record-describes). Check which part of a shared file changed. Report only unresolved effects of this task. A busy writer lock or unreadable data requires checking the scoped diff and retrying the affected refresh. If the plugin changed during the turn and the old baseline lacks file hashes, use your diff for that review.

**Read the affected paths locally.** Set `TURN` to the key in the active hook message. For the demonstration host, the following commands list all registered products' matches, narrow to one product, and inspect a specific operation if needed.

```sh
node "$AGENT" impact --turn "$TURN"
node "$AGENT" impact --turn "$TURN" --product bookings --offset 0
node "$AGENT" lookup --product bookings --id operation:confirm-booking
```

`impact` reads up to eight matches per page. Each row identifies the product and change, plus the affected path, guide ID and `guidePath` or screen route where available. A removed file can have a row even when it is absent from the current inventory. `needs` is `update` for a record to settle and `check` for a lead. Follow `next_offset` with `--offset`. After Stop has listed the matches, their order stays the same while you settle them. Each call recomputes what is still open. The command requires the enabled host and a live baseline. After the final Stop, use the diff and ordinary lookups. Neither command requires MCP or changes any records.

Open `guidePath` relative to the Git root only for a relevant claim. An exact lookup's `changedEvidence` includes older drift across that record. Use only paths affected by this change. Increase `--offset` by 20 up to `totalChangedEvidence` if needed. The `unavailableEvidence` count includes missing or excluded references and omits their paths. Report relevant gaps within the approved scope.

**Review hook trust separately.** In the Codex CLI open `/hooks` from the host checkout. Review the Contexture commands for SessionStart, UserPromptSubmit, PreToolUse, PostToolUse and Stop. The separate legacy SessionStart pointer is optional. Codex skips untrusted or changed definitions even when the plugin is enabled. Only the user should grant [hook trust](https://developers.openai.com/codex/hooks#review-and-trust-hooks) after reviewing the commands, including the generated files Stop can write. The host opt-in above cannot grant client trust.

Verify the instructions in a fresh session. In a fixture with older stale references, edit one watched file. Confirm that `impact` and Stop name only the changed input and its matches. Reconcile the affected claim, then run an unchanged turn. Expect no further prompt or diff. Run `node --test tests/agent-hooks.test.mjs tests/upkeep.test.mjs` in the software checkout. These hooks depend on client events. Use the scoped diff and the staged handbook check for changes made outside a session.

### Solution diagrams

Open `contexture/diagrams/solution.html` from the host checkout for a searchable, offline view of all registered products. In the live portal, owners can open **Product map → Solution diagrams** for the selected product. Use **Reload diagrams** after a hook runs. A matching service and web build are required. The owner endpoint is `GET /api/v1/workspaces/REPO/WORKTREE/PRODUCT/context/diagrams`. It checks `contexture/diagrams/index.json` against the registered product and roots, rejects a mismatched scope and returns only the entries under that product’s roots. A guide from an earlier release with one `product-PRODUCT.json` file is still served until its first refresh. The same guide mount works in Docker. Private credentials, customer previews and historical captures do not provide access to the live diagrams through public pages.

In an applied host, enable and trust the coding-session hooks as described above. Codex and Claude Code check for missing or outdated output at session start, on prompts and after the turn. Gemini checks at session start and after the agent finishes. The full document-product write also generates the diagrams. Inspection with `--inspect` leaves them alone. To force a fresh inventory or recover a missing view, run this in the host root with the installed agent path.

```sh
node "$AGENT" diagrams
```

The result lists every registered product, the file, node, interface and discovery gap counts, the HTML path and whether the generator ran. The hook uses eligible working-tree files in every registered root, including shared code and new non-ignored files. No product selector is needed. The plugin reads source as text and reuses unchanged analysis. It resolves links again after additions, edits and deletions. The disposable scan cache lives under `$(git rev-parse --absolute-git-dir)/contexture-diagrams`. A linked worktree borrowing registration keeps its hook output there too, preserving the existing clean-worktree policy. The session message gives its exact location.

**What is saved.** Everything here is generated and belongs in Git. Nothing is saved twice.

| File in `contexture/diagrams/` | What it holds | When it changes |
| --- | --- | --- |
| `parts/<folder>-<hash>.js` | What each source file of one folder says: its functions, calls, routes and events. One function per line. | A file in that folder changes what it declares or calls |
| `parts/guide-<digit>.js` | Titles of guide records and the files they cite | One of those records changes |
| `solution.html` | The page itself and the list of parts, with no diagram data | A source folder comes or goes, or Contexture changes the page |
| `index.json` | The products and their roots | The registered scope changes |

The page and the portal connect the parts when they are opened, so a change to one function never rewrites what is saved about its callers. The parts are scripts because a browser does not let a page opened from the disk read a JSON file. Keep the `parts` folder beside `solution.html` when you copy it. The page says so if a part is missing. A refresh removes parts of folders that are gone, and the large files of earlier releases. It never replaces a file it did not write.

1. **System overview** groups code by product, top-level folder and role. Select a component to see its entry points and outgoing connections. Arrows connect related cards. On dense maps select a card to reveal longer links. Developer notes include connections outside the current grid. Dashed arrows mark conditional or deferred work.
2. **Workflow** follows a selected route, event or function. A business workflow selected by its guide record starts at a candidate symbol in a cited file. Check that boundary against the operation. Select a participant to follow its sequence. **Interfaces** lists detected route and event bindings with their source locations.
3. **Sequence** shows inferred calls, returns, parallel groups, recognized retry callbacks and one-way handoffs in source order. Shared callees expand once. Page through long paths. A published message with no matching subscription remains unresolved.
4. **Execution** expands individual call branches, marks cycles and lets you reveal unresolved calls. Inspect file and line references, test references and rule mentions separately. For observed timing, open an OpenTelemetry JSON export containing `resourceSpans` in **Local OTLP trace**. Choose one trace to compare span durations and overlap. The browser reads up to 16 MiB locally. It stores no span data in the guide and makes no automatic association with a source revision.

These diagrams are internal engineering material. Anyone with access to the generated files can read symbol names, route and event identifiers, paths and linked guide titles. Review the files before sharing. Generation never stages files, changes owner wording or records approval. The scanner recognizes common declarations and literal handoffs in C#, JavaScript, TypeScript, Python and other supported code. Dynamic routes, dependency injection, overloads, reflection, unrecognized syntax and external infrastructure can leave gaps or false matches. Verify candidate links against the cited sources. A file reference does not establish rule applicability, test success or actual execution.

**Verification.** In a disposable enabled checkout, remove a generated view and start a session. Confirm it returns. Edit a shared caller, finish the turn and inspect both consuming products. Remove a handler and verify the obsolete link disappears. Repeat without changes and expect unchanged output. A merge conflict outside `contexture/diagrams/`, a busy writer, unreadable input or unexpected file at an output path can leave the previous diagrams stale. Resolve the conflict, preserve any hand-written material, then repeat the command. In the software checkout build the debug service and run `node --test tests/solution-diagrams.test.mjs tests/generated-files.test.mjs tests/agent-hooks.test.mjs`.

### Settle the records a change leaves behind

A guide record cites source files with a hash of the version someone reviewed. When an agent changes a cited file, the record may no longer be true. The plugin tells the agent, and holds it until the record has been dealt with. No setting is needed beyond the opt-in above.

| When | What happens |
| --- | --- |
| A session starts | The agent and the person see how many records are out of date, whoever caused it. Records with a changed source or a lost quote come first. The list returns every session until they are settled. |
| The agent tries to finish | It is reminded once of the records its own changes leave unsettled, in any checkout or worktree it changed. If it stops anyway, the turn ends with a message naming them. They stay open for the next prompt, the next session and the next commit. |
| The agent runs `git commit` | The command is refused while the files in that commit leave a record out of date. This also covers `git commit -a`, `git add` in the same command, `cd` and `git -C`. The commit message is never read as a file name. `resolve` and the commit can go in one command. |
| A commit is made without the corrected record, or by a script | The agent is told straight away, with the commit named, and asked to commit the record next. |

`outdated` prints the whole list that session start counts, 50 records at a time. It changes nothing.

```sh
node "$AGENT" outdated
node "$AGENT" outdated --product bookings --offset 50
```

Settle a record in one of two ways. Compare it with the current code and correct its text, evidence and quotes. If the text is still right, record why:

```sh
node "$AGENT" resolve --product bookings --id operation:confirm-booking --reason "Only the log text changed. The steps are the same."
node "$AGENT" resolve --product bookings --id operation:confirm-booking --path app/Bookings/Confirm.cs --reason "The renamed method has the same result."
```

`resolve` updates the hashes in `evidence`, adds the reason to the record's `history` and raises its `version`. It never changes the wording. The reason is one line of 12 to 600 characters and is committed with the record, so a reviewer can read it. Without `--path` it covers every file the record cites and returns any it could not read under `skipped`. A reason covers the version of the code it was given for, so a later edit needs its own. It refuses a record whose quoted text is gone, a cited file that no longer exists, and a protected or locked rule.

The hooks also catch two shortcuts. A record with a new hash but no new wording and no reason is reported as marked as checked. A record that loses its reference to a file that still exists is reported too. Deleting a record while its changed source still exists is raised once. Quotes in **Source excerpts** are compared with the file itself. A quote that only moved to other lines is accepted.

These are listed and never hold the agent:

- Records that were out of date before the session changed anything. If the code behind one is part of the commit, the commit still waits for it, whoever changed the code.
- Files edited by another session in the same checkout, and files that arrive by pull, merge, rebase or branch switch.
- Protected and locked business rules, which wait for their owner.

A file changed by something the hooks did not see, such as an editor open beside the agent, counts as the session's own. So does a `git merge --squash`, because it becomes a new commit made here. In a cherry-pick or rebase that stopped on a conflict, only the files resolved here count. Git 2.40 or newer is needed to tell those apart exactly. During a merge conflict the check waits until the conflict is resolved.

**Worktrees.** A Git worktree uses the opt-in of the checkout it belongs to. Its products, roots, rule directories and protection settings must match. If they differ, session start says that the checks are off there. Hook files for a worktree stay in its private Git folder. A list of the checkouts each session changed is kept for 14 days under `agents/sessions/` in the local Contexture settings. Automatic index refresh stays with the registered checkout, so a branch does not collect generated changes. When the plugin is installed and a checkout has no opt-in, session start says that the checks are off and gives the `enable` command. It never enables itself. `disable` in the registered checkout switches its worktrees off as well.

**Limits.** These checks run inside an agent. A commit you make in a terminal or an editor [asks about the records](#commit-code-that-leaves-records-behind) and is held only for a [sensitive change](#handle-a-sensitive-change) or a [hidden guide file](#keep-guide-files-out-of-gitignore). One made on GitHub is not checked. The command is read, not run, so a folder or file that comes from another command, such as `cd "$(cat path)"`, is judged from the commit afterwards. Its stale records appear at the next session start and in `outdated`. Gemini CLI has no session or stop events in this extension, so it gets the commit check only. A guide file that cannot be read is listed by name, and the other records are still checked. If the check itself fails, it says so and lets the work continue. Protected-rule denials are separate and still stop the edit.

**Check it.** Run `node --test tests/upkeep.test.mjs` in the software checkout. Each test builds a throwaway repository. By hand, use a disposable applied host: change a cited file in an agent session, ask it to commit, and expect a refusal naming the record. Settle it with `resolve` and expect the commit to go through with the reason in the record's `history`.

### Commit code that leaves records behind

When you commit without an agent, the Git check first says which guide records your commit leaves out of date. It is the same check that handles [sensitive changes](#handle-a-sensitive-change), so `node "$AGENT" commits` shows whether it is on.

```text
Contexture: 14 guide records describe code in this commit and are now out of date. 9 can be refreshed automatically. 5 need rewording.
```

The line comes before any slower work and looks only at the staged files and the records that cite them. On a synthetic checkout with 11,000 files and 1,500 records it appeared after about half a second. The rule check that follows reads the whole code map and can take several seconds there. It says so before it starts.

**Refreshed automatically.** Only two things need no judgment. A quote that moved to other lines gets its new line numbers. A file that changed nothing but its line endings gets its new fingerprint, with that reason in the record’s `history`. The source index is rebuilt when the commit explains every difference in it. These join the same commit. Any other change to cited code needs a reason from someone who compared it, so a fingerprint is never replaced on its own. A protected or locked rule is counted and left for its owner. A record you corrected but did not stage is named, and you are asked whether to add it.

**Records that need rewording.** In a terminal the check lists them and asks:

| Answer | Result |
| --- | --- |
| `u` update now | Runs your coding agent on the listed records only, with one line for each record as it finishes. Then it asks whether to commit with the updated records. A no stops the commit and keeps them in your files. **This uses your account with that client**, so it runs only after this answer. |
| `c` commit anyway | Saves the code. The records stay on the list that every session starts with. |
| `x` cancel | Stops the commit. |

The agent is `claude` or `codex`, whichever is found first. It may read files and answers with a reason, and new text where the wording is wrong. Contexture checks each answer and writes it as [`settle`](#plan-and-review-a-change-as-a-whole) does, so an answer without a reason, or one that rewords a rule, is refused and the record stays as it was. With no client the check says so and offers the other two answers. A file that is only partly staged cannot be updated, because the record would describe code that is not in the commit. `git commit FILE` takes no extra files, so updated records wait for your next commit.

Without a terminal, as in most editors, the check prints the list and lets the commit through. There is no page in the portal for that case yet.

| Setting | Values |
| --- | --- |
| `CONTEXTURE_COMMIT_RECORDS` | `ask` is the default with a terminal. `warn` prints the list and commits, and is the default without one. `hold` stops the commit until the records are settled. `off` skips this check and leaves the sensitive change check on. |
| `CONTEXTURE_RECORD_AGENT` | A shell command that replaces the client, or `none` for no client. It gets the request on standard input and prints one line of JSON for each record with `product`, `id`, `reason` and optional `text`. |
| `CONTEXTURE_CLAUDE_BIN`, `CONTEXTURE_CODEX_BIN` | The path of a client that is not on your `PATH`. |

Commits by an agent or a build are not asked and see none of this. They keep the checks described [above](#settle-the-records-a-change-leaves-behind). A merge, cherry-pick, revert or rebase in progress is skipped. If the check itself fails, it says so and the commit goes on. `git commit --no-verify` skips it.

**Check it.** Run `node --test tests/commit-records.test.mjs`. It makes real commits in throwaway repositories, answers through a terminal and uses a stand-in for the coding agent, so it spends nothing.

### Find source that no record describes

`gaps` lists the source files that nothing in the guide accounts for, and hooks keep that list from growing. It reads data that is already there and calls no model.

Every application file is in one of three states:

| State | Meaning |
| --- | --- |
| **Described** | A written record cites the file in `evidence` with its hash. A file that a rule only names counts here once it is pinned, and is shown apart as **pinned, not reviewed**. |
| **Set aside** | Someone recorded why the file needs no record. Set aside by file, it counts for that version only and opens again when the file changes. Set aside by pattern, it stays. |
| **Open** | Neither. This is the list to work through. |

Tests, documents and style sheets are not counted, because they support a record. Neither are files that Contexture never reads, such as migrations, minified code, generated files and anything over 512 KB. A to-do describes nothing yet, so it does not count as a record.

```sh
node "$AGENT" gaps
node "$AGENT" gaps --product bookings --state set-aside --offset 50
node "$AGENT" gaps --state functions
```

The result has files and lines for each product and state, then 50 files a page with the largest first. `--state` is `open`, `pinned`, `set-aside`, `described` or `functions`. A file that a rule names has `named_by`, and one that changed after it was set aside has `set_aside_before`. File hashes and line counts are kept in a disposable cache in the Git folder, so the first run is slower than the next ones.

**Functions in large files.** In a described file of more than 300 lines, a function, component or endpoint is open when no record that cites the file names or quotes it. This covers C#, JavaScript, TypeScript and Python. Other languages stay at file level. A name such as `cancelOrder` counts when a record that cites the file uses it, in its text, its `Functions` field, its route or a quote in **Source excerpts**. A plain word such as `send`, a name used only in records about other files and two functions with one name are listed under `uncertain_functions`. Those hold nobody.

**Pin the files that rules only name.** A rule can name files under **Implemented in** without a hash, so an edit to them goes unnoticed. This stores a hash for each such file:

```sh
node "$AGENT" pin
node "$AGENT" pin --path app/Bookings/Cancel.cs --reason "The 24 hour limit is still checked before the refund."
```

A pin says **pinned, not reviewed**. Nobody compared the rule with the code, and the rule itself is not changed. When a pinned file changes, the agent that changed it is told, and its commit waits until it compares the two and gives a reason with `--path`. Running `pin` again adds new files. It never pins a changed file again on its own.

**Set a file aside.** Give a reason of 12 to 600 characters that says what is in the code:

```sh
node "$AGENT" set-aside app/Bookings/BookingRow.cs --reason "Five properties for the table. No behavior."
node "$AGENT" set-aside "app/Bookings/Cancel.cs#FormatLabel" --reason "Joins two words for a label."
node "$AGENT" set-aside --pattern "app/**/Dto/*.cs" --reason "Plain data shapes. The owner agreed."
node "$AGENT" set-aside --undo app/Bookings/BookingRow.cs
```

`*` stays inside a folder and `**` crosses folders. A pattern also covers later files and edits, so it is the owner’s choice. The agent is told to ask first, but the command cannot tell who runs it. Review patterns in the pull request. For many files use `--input FILE` with `{"set_aside":[{"path","reason"}]}`. A file that a record already cites is refused.

Pins and set-asides are written data. Commit them with the code. They are in `contexture/products/PRODUCT/claims/`, in up to sixteen small files each under `pins/` and `set-aside/`, with one sorted entry a line so that two branches seldom touch the same place. If Git reports a conflict there, keep the lines of both sides and delete the markers. A file with markers is still read.

**What the hooks do.**

| When | What happens |
| --- | --- |
| A session starts | One line gives the number of open files. The agent is asked to start one background subagent for them. |
| The agent finishes a turn | Changed files that are open, functions added to a large described file and changed pinned files are named once. |
| The agent runs `git commit` | The command is refused while the files in that commit are open. Files changed by someone else and files outside the commit do not hold it. |
| A person commits | Nothing stops. `openSummary` in `gaps.mjs` returns one line, such as `3 changed files, 1,240 lines, have no record`, for the commit check to print. The commit check does not print it yet. |

**Fill the gaps in the background.** `gaps --batch 10` gives an agent the next open files with their functions, callers, tests, rules they name and records nearby. For each it records one of two outcomes, a record that cites the file or a set-aside with a reason. It may propose a possible rule as a to-do for the owner. It never writes or approves one. `gaps --changed --batch 10` covers only uncommitted work. The first batch reads all source to build the code map and takes longer. Later ones reuse it until source changes.

**Check a pull request.** This needs Node 20 and the full Git history, and no opt-in on the build computer:

```sh
node "$AGENT" gaps --check --base "$BASE_SHA" --head "$HEAD_SHA"
```

Exit 0 means the change adds no open file or function. Exit 2 means it does, and the JSON lists them. Exit 1 means the input is wrong, such as a commit that is not in the checkout. It compares with the point where the branches parted and reads only changed source, plus files whose record, pin or set-aside the change took away. A file that was open before is counted under `already_open` and does not fail the check.

**The limit.** This proves that every file and large-file function was looked at and claimed. It does not prove that a description is right. That stays with the [review of the whole change](#plan-and-review-a-change-as-a-whole). A commit is judged by the guide files on disk, so a record that was written but not staged is found by the pull request check and not by the commit.

**Check it.** Run `node --test tests/gaps.test.mjs`.

### Handle a sensitive change

A change is sensitive when it touches a protected rule, or when the code drops a number or a name that an ordinary rule still uses. Contexture shows it to a person in the portal as a **Sensitive change detected** warning. It opens on its own in the default browser, and a commit or an agent waits for the answers.

**One sitting.** The warning lists every affected rule in the change, across products, the way Git lists merge conflicts. Each entry shows what the rule says, the code before and now, and what uses that code. After each answer it moves to the next open rule. Work continues after the last answer. A no does not end the visit. New wording for a rule is decided first, because linked rules are judged by it.

| Rule | What the person does | Where the answer is kept |
| --- | --- | --- |
| Protected | **Approve change** with the typed sentence for that rule, or **Deny change** with a note. | In the rule’s own `history` with your Git email, as for any [protected change](#decide-a-protected-change). |
| Ordinary | **I checked this, the rule still holds** or **The change is wrong**. For new wording, **Use the new wording** or **Keep the old wording**. The name is required and a note is optional. | In the rule’s `history` when accepted, and under **Rule approvals → Checked changes** either way. |

**In an agent session.** The agent asks before it edits a protected rule’s files, or when a rule and the code disagree. It writes every rule of the change to one file and runs `ask`. The warning opens at once and the agent waits up to nine minutes. After that the review stays open, and the same command continues waiting. Leave out `value` when the wording stays. `implications` is required for a protected rule.

```json
{"rules": [
  {"product": "bookings", "id": "business-rule:refund", "reason": "Finance wants faster refunds.", "implications": "Staff refund up to $80 alone. Larger refunds still need a manager."},
  {"product": "bookings", "id": "business-rule:fee", "value": "The fee is 200 cents.", "reason": "The fee was raised."}
]}
```

```sh
node "$AGENT" ask --input /absolute/path/to/rules.json
```

**In a commit you make yourself.** Setup adds a Git check to `.git/hooks/pre-commit` on that computer and says so before you agree. It runs for commits from a terminal or an editor. It never writes over a hook that someone else wrote, or into one kept in the repository. In that case it prints the line to add. When everything is accepted, the approval or your answer joins the same commit. For `git commit FILE`, Git cannot add files, so the check names them and asks you to commit again.

```sh
node "$AGENT" commits
node "$AGENT" commits off
node "$AGENT" commits on
```

**Nothing is asked twice.** An answer counts for the exact rule text and code it was given for. If a rule was settled in the agent session, the commit does not show it again. An approval covers the agent’s work under it for up to 24 hours. If a person then changes the same protected file by hand, that is a new question. A denied change is asked again only when someone commits it again.

**When nobody can be asked.** If Contexture is stopped, a commit that breaks a protected rule is stopped with the command that starts it. An ordinary rule is only printed, and the commit goes through. An agent or a build that runs `git commit` is stopped without opening a browser. Set `CONTEXTURE_BROWSER` to another program, or to `none` to print the link only. `CONTEXTURE_APPROVAL_WAIT` sets the seconds to wait, normally 900 for a commit and 540 for an agent.

**What it cannot stop.** `git commit --no-verify` skips every Git hook, and commits made on GitHub never run one. A computer without the plugin has no check either. The next agent session still reports a protected rule that was changed without a decision, and names the commit. Require the [deployment audit](#require-a-repository-audit-before-deployment) to stop it on the server. Rules about behavior without a number or a name in their text cannot be checked by a program, so the agent’s review below compares those.

**Check it.** Build the service and the portal, then run `node --test tests/change-review.test.mjs`. It makes real commits against the real service. Set `CONTEXTURE_PLAYWRIGHT_MODULE` to include the walk through the portal.

### Keep guide files out of .gitignore

Teammates and their agents read the guide from Git. A guide file that Git ignores is easy to leave out of a commit, and everyone else then works without it. Agents sometimes ignore one because it is large. The plugin refuses that. No setting is needed beyond the opt-in above.

Two lists are protected in the same way today. The message says which one was hit.

| List | Files | What the message says |
| --- | --- | --- |
| Written | `contexture/manifest.json`, `config.json`, `approvers.json` and `ontology.json`. Every `.json` and `.html` file under `contexture/products/` that is not listed below, including records, detail pages, `index.json`, `trace-work.json` and `migration-tasks.json`. `contexture/inspector/<product>/inspector.json`. | Nothing can rebuild these files, so they must stay in Git. |
| Rebuilt | `reference.json`, `frontend.json`, `backend.json`, `documentation.json` and `tests.json` of each product, and `solution.html` and `product-<product>.json` in `contexture/diagrams/`. | Contexture can make these again, but the team shares them. Ask the user before changing how they are tracked. |

`index.json` is on the written list because it also keeps the history of [locked wording](#lock-the-wording-against-accidental-edits). A missing `reference.json` can be restored while it is still untracked, as described under [hook health](#check-hook-health-and-recover-failed-checks). That covers a new guide before its first commit. It is not a reason to ignore the file, because the deployment audit reads it from the commit.

You can still ignore `.contexture-runtime/`, downloaded releases such as `contexture/1.10/`, inspector builds in `contexture/inspector/<product>/dev/`, and hidden or temporary files.

| When | What happens |
| --- | --- |
| An agent edits `.gitignore`, one inside `contexture/`, or `.git/info/exclude` | The edit is refused if it would newly hide a guide file. Taking a bad line out always works. |
| A command changes what is ignored | The agent is told straight after it and asked to take the line out. |
| An agent runs `git commit`, or a person commits with the [Git check](#handle-a-sensitive-change) on | A commit that includes one of these ignore files is stopped while that file, as it would be saved, hides a guide file. |
| A session starts | The agent and the person see any guide file that is already hidden, whoever did it. |
| The agent tries to finish | It is told once in a session about a hidden guide file it has not heard of. |

Each message names the ignore file, the line, the pattern and a guide file it hides. The check never changes an ignore file. Git decides what is ignored, so nested files, `!` exceptions and broad patterns such as `*.json` count, and so do files that are already tracked.

**If a guide file is too large.** Size does not change the answer. An agent has to ask the user. Decide with the team before changing how the guide is shared.

**Limits.** `git commit --no-verify` skips the Git check, and commits made on GitHub or on a computer without the plugin never run it. A merge commit is not held. The next session start reports the hidden file in each case. An edit to a personal ignore file outside the repository, and a patch whose result cannot be worked out, are caught at the end of the turn. Gemini CLI has no end of turn check. The check does not notice `git rm --cached`, `git update-index --skip-worktree` or `--assume-unchanged`, which stop sharing a file without ignoring it.

**Check it.** Run `node --test tests/ignored.test.mjs` in the software checkout. By hand, use a disposable applied host. Ask an agent to add `contexture/` to `.gitignore` and expect a refusal that names the line. Add it yourself, commit, and expect Git to stop.

### Plan and review a change as a whole

One feature can touch many files and records. Four commands let an agent handle it once instead of file by file. They change nothing in the code.

1. `plan FILE_OR_FOLDER ...` before the first edit. It lists the protected rules, the ordinary rules, the records and everything that uses those files. The agent then asks for all approvals together.
2. `settle` when the code is finished. It lists the records to update by feature, with the words the code no longer says. `settle --input FILE` saves new text or a reason for each of them in one step.
3. `review` when a business rule is involved or the change affects five or more records and files. A fresh agent compares every record and rule with the finished code and with each other. It must quote the code for each. `review --input FILE` accepts the result only if each quote exists and nothing conflicts.
4. `git commit` is refused until all of that is done.

```sh
node "$AGENT" plan src/refunds
node "$AGENT" settle
node "$AGENT" settle --input /absolute/path/to/settled.json
node "$AGENT" review
node "$AGENT" review --input /absolute/path/to/review.json
```

A reason copied from another record is refused. An agent cannot reword a business rule by itself. The clients do not all say which agent ran a command, so Contexture cannot prove that the review came from a fresh one. It checks the quotes instead.

**How it knows what a change affects.** The [solution diagrams](#solution-diagrams) and these commands share one code map. It holds each function, component, endpoint and screen with its calls, its tests and the rules named beside it. From the changed lines Contexture walks backwards through constants, functions, HTTP calls and screens, across the front end and the back end, up to eight steps. A rule counts as affected when the change is in a file it names, in code that carries its ID in a comment such as `// Rule: PAY-001`, or in something that code calls. Nothing is written into your source.

A match that could be more than one thing is marked `certain: false`. `not_readable` lists files in a language the map cannot parse. Calls chosen while the product runs, such as reflection, dependency injection or a name built from text, are not visible to it. For those, add the rule’s ID as a comment or name the file under **Implemented in**.

**Check it.** Run `node --test tests/codemap.test.mjs tests/change.test.mjs`.

### Check manual edits between sessions

Contexture compares the bytes saved on disk with the last source inventory. A timestamp helps decide when to read a file. A SHA-256 fingerprint tells you whether its contents still match.

#### What gets a fingerprint

Contexture reads eligible source, test and documentation files under each product’s registered roots. It hashes the exact bytes, including whitespace and line endings. The resulting 64 hexadecimal characters identify that version of the contents. Identical bytes produce the same fingerprint, even after a rename. The inventory tracks the path separately.

The four layer files under `contexture/products/PRODUCT/` pair paths with their SHA-256 digests. They are `frontend.json`, `backend.json`, `tests.json` and `documentation.json`. One fingerprint covers all four serialized layers. A refresh of the working tree does not save it, because a digest and a time that differ on every branch would conflict in every merge. The plugin and the service work it out from the layer files. A refresh of a commit or of staged files still saves it in `index.json` with the revision. Source files stay untouched. An authored evidence hash describes the version someone reviewed. Updating the inventory leaves that claim open if the evidence no longer matches.

#### Generated files stay small

A refresh saves the generated records and evidence in small files, so that two branches rarely touch the same one. `reference.json` keeps the summary of the product. The rest is in `contexture/reference/PRODUCT/`, with one file for each test file, source folder or feature, and up to sixteen `index-<digit>.json` files for links and rule evidence. The same source always gives the same bytes, and a file that would not change is not written.

Commit `contexture/reference/` and `contexture/diagrams/` together with `contexture/products/`. A reader reports an error if the parts are missing. It never shows half of a product as the whole. The four layer files and `trace-work.json` are still one file each per product, so an ordinary change still rewrites those in full on disk. Their Git difference is a few lines. Two branches can still conflict in `trace-work.json` when they change files of the same work item. `merged` combines the queue and keeps its claims and history.

Everyone who works on the guide needs release 1.10. An older plugin reports `reference.json` as malformed, cannot list other places that mention a file, and its refresh puts the large files back.

A guide from an earlier release is still read. The upgrade to 1.10, or the first refresh after it, writes the small files and removes the large ones. A downgrade puts the single `reference.json` back. Diagrams follow from the source, so the next session or refresh draws them again in either direction.

#### When files are read

The prompt hook, `impact` and ordinary `drift` enumerate Git paths and check device, inode, size, modification time and change time. A cache hit reuses a digest. A miss reads the contents. A shared path is hashed once per scan. Touching a file can cause a read without changing the result.

The private cache at `$(git rev-parse --absolute-git-dir)/contexture-file-hashes-v1.json` stores paths, metadata and hashes. It can be deleted between runs. A missing or corrupt cache costs a fresh read. The enabled prompt hook flags earlier differences separately. Stop reads the bytes again and pauses automatic refresh when it would absorb pre-existing changes in that product. Staged validation reads the Git index independently.

The session hooks also check the generated solution diagrams across all registered products. A missing diagram is rebuilt even when no file fingerprint changed. Use `node "$AGENT" diagrams` in the applied checkout for a full read and the output location.

#### Check a manual save

Use Node 20 or newer at the root of an applied checkout. Set `AGENT` to the absolute installed path of `skills/contexture-maintain/scripts/agent.mjs`. The first command checks all products. The second reads every eligible file in the example product. Neither requires a running service or edits source or guide files.

```sh
SCRIPTS="$(dirname "$AGENT")"
node "$SCRIPTS/handbook.mjs" drift --root .
node "$SCRIPTS/handbook.mjs" drift --root . --full --product bookings
```

`node "$SCRIPTS/drift.mjs" --root .` gives the same report and exit code.

Check `stats.hashed` and `stats.reused` for the amount of work. Each entry in `changes` shows an added, modified or removed path and candidate record IDs. Inspect the diff even if no ID is listed. The report keeps `staleEvidence` and `stalePages` separate. Exit 2 means differences remain, 1 means validation could not finish and 0 means the mapped checks passed.

Each `staleEvidence` entry says what to compare. `id` and `path` name the record and the file it cites. `reason` is `changed` or `missing`. `reviewed` gives the commit and date whose bytes match the saved fingerprint. `changedBy` lists the commits that changed the file since then, and `uncommitted` marks edits not yet committed. `lines` counts the lines added and removed.

Run `git diff REVIEWED_COMMIT -- PATH`, compare the change with the record, correct the record if needed and then confirm the evidence. If `reviewed` is `null`, the reviewed bytes were not found in this file's last 200 commits, so review the whole file. The report omits commit subjects and source text. An older fingerprint does not mean the rule is wrong, and a new one does not mean someone checked it.

For a written rule without a page, the last refresh supplies code and test citations from `reference.json`. Removing a citation can still flag the rule in a drift check before the next refresh. Check the original rule and the diff before dropping a link.

To verify, edit a mapped file outside an agent session and run both commands. Restore the original bytes and repeat. Expect the path to disappear from `changes`. Review older evidence separately. Inspect any inconsistent index before refreshing it. Retry if a file changed during the read.

#### What the check can miss

Fast checks can miss a change when every metadata field stays identical. Use `--full` for an independent read. Set `CONTEXTURE_FULL_SCAN=1` in the client environment to do this on prompts and impact checks too. A scan observes the saved state at read time. It cannot identify the editor, see unsaved buffers or reconstruct an edit reverted between scans.

The working tree includes tracked files and eligible non-ignored new files. Each product supports up to 20,000 eligible paths. The scanner skips files over 512 KiB, binary content with null bytes, links and excluded paths such as generated, hidden, vendor and credential-like files. Inspect the extension and path filters in `apply.mjs` before assuming coverage. Use the staged check for delivery.

### List the protected rules in one file

`contexture/business_protections.yaml` lists every protected business rule of every product. Commit it with the guide. A person can read it, edit it by rule ID and copy an entry to protect another rule.

```yaml
version: 1
protections:
  # Finance reviews this every January
  - id: business-rule:refund
    product: bookings
    protection: wording and code
    files:
      - src/refunds.js
    left_open:
      - src/refund-email.js
    note: Refunds over $50 need a manager
    added: 2026-12-19T04:39:33Z
    added_by: owner@example.com
    source: backfilled
  - id: business-rule:retention
    product: bookings
    protection: wording
    files: []
    left_open: []
    added: 2026-12-20T09:15:00Z
    added_by: owner@example.com
    source: added by hand
```

| Field | Meaning |
| --- | --- |
| `id`, `product` | The rule. Required. |
| `protection` | `wording` covers the text of the rule. `wording and code` also covers `files` and every file under **Implemented in**. Required. |
| `files` | Whole files that are covered, like the plain lines of **Protected paths**. |
| `left_open` | Files that implement the rule and stay open on purpose, like its `!` lines. |
| `note` | Optional text of your own. |
| `added`, `added_by`, `source` | When, by whom (Git email) and how it got there: `backfilled`, `added by hand` or `accepted suggestion`. |

The file uses a small part of YAML: one value per line, two spaces before an entry and four before its fields. Put each comment on its own line. Anything else is refused with a message that names the line, so a typing mistake cannot remove a protection unnoticed. Contexture sorts entries by product and rule ID and keeps comments with their entry.

**The file describes protection. It does not enforce it yet.** The rule records and [locks](#lock-the-wording-against-accidental-edits) are what the checks read. An entry without a matching lock stops nobody. `list` shows `"enforced": false` for it and says what is missing. Reading the file in the checks and managing it in the portal are planned.

From an enabled checkout:

```sh
node "$AGENT" protections list --product bookings
node "$AGENT" protections add --product bookings --id business-rule:refund --file src/refunds.js
node "$AGENT" protections change --product bookings --id BOOK-REFUND --file src/refunds.js --file src/limits.js
node "$AGENT" protections remove --product bookings --id business-rule:refund
node "$AGENT" protections backfill
```

`--id` takes the record ID or the rule's own code. Give `--protection wording` for the text alone, `--open FILE` for a file that stays open and `--note` for a comment. `change` replaces the files with the ones you name. Use `--open none` to clear the open files.

**Weakening an entry needs the owner's decision first.** Anyone may add an entry or cover more. `remove`, a shorter list of files, a new open file or a step down to `wording` is refused with the review link of that rule until the owner has unlocked the rule or had the change of its protected files approved. An agent cannot edit the file directly. A commit that carries a weaker list is stopped, for an agent and for a person with the [Git check](#handle-a-sensitive-change) on. A person may take out an entry that has no rule record.

**Backfill.** `backfill` creates the file if it is missing and adds every protected rule it does not list. Dates and emails come from Git history, so two computers write the same file. It never removes an entry. It reports each difference and leaves the choice to you:

| `kind` | What it means |
| --- | --- |
| `no rule record` | The file names a rule that nobody has written yet. |
| `not enforced` | The rule exists and is not locked. |
| `differs` | The file and the rule record cover different files. |
| `removed` | Someone took out the entry of a rule that is still protected. It is not put back. |

A file that cannot be read is left alone and the message names the line. Running `backfill` during every refresh is planned.

**Upgrade to 1.10.** The upgrade creates the file from the locks a project already has. The same upgrade deletes `contexture/approvers.json` and every approval passcode, so afterwards this file is where to see what a project has locked. A file that already exists is left alone. The new entries have no date or author until the next `backfill`. A downgrade to 1.9 removes the file. The rules stay locked in their records.

After a merge conflict keep the entries of both branches, remove the markers and run `protections list`.

**Check it.** Run `node --test tests/protections.test.mjs`.

### Suggest business logic to lock

Contexture notices calculations that nobody has locked and lets the coding agent ask about one of them. No model is involved. It reads C#, JavaScript, TypeScript and Python and looks for money, rates, taxes, fees, limits, fixed numbers in comparisons, rounding, date arithmetic and tables of values. It skips tests, examples, migrations, generated code, files over 400 KB, and files that a protected rule covers or leaves open.

| When | What happens |
| --- | --- |
| A turn ends | The agent asks about the strongest match in the files changed in this checkout. This waits until nothing else holds the turn. |
| A session starts | The agent asks about older code, only for a strong match and only after the user's first request is done. Each start spends up to 0.3 seconds on files it has not read yet, so a large project is covered over several sessions. |

The agent uses the question tool of its client: `AskUserQuestion` in Claude Code, `request_user_input` in Codex where it is available, or a plain question in chat. It asks one question at a time, at most two in a session and ten minutes apart. The same code is never asked about twice, even without an answer. Nothing is asked in CI, in a run without a person, in a helper agent or when `CONTEXTURE_UNATTENDED` is set.

```sh
node "$AGENT" protections suggest --product bookings
node "$AGENT" protections answer --id lock-1a2b3c4d5e --answer yes
node "$AGENT" protections answer --id lock-1a2b3c4d5e --answer no
```

`suggest` lists what it found, best first, and asks nobody. Add `--all` for more than 20.

- **Yes** adds an entry to `contexture/business_protections.yaml` with the person's Git email, the time and `accepted suggestion`. If a rule already describes the code, its entry is used. Otherwise the agent drafts a rule record for the owner to word, and each session start repeats that until it exists. Nothing stops an edit until the owner has locked the rule in the portal.
- **No** adds the date and time, product, file, function, rule ID if there is one, code version, Git email and `declined` to `contexture/business_protections_declined.yaml`. Commit it too, so teammates are not asked again. It is a separate file so that a no never conflicts with a change to the protected rules.

After a no, Contexture asks again only if the code changed substantially. It compares samples of the code, so a new number is not enough. Renaming several things in a very short function can be. Delete the entry to be asked again.

**Limits.** The check counts signs. It does not understand the code, so it can miss a rule and can suggest something harmless. A lock covers a whole file. Questions already asked are remembered in the Git folder of this computer. Only a yes or no reaches teammates.

### Save a suggestion for later

In an enabled host, Claude Code and Codex should explain the choices when asking whether to implement a specific change now. **No** or **save it for later** saves one to-do under the owning feature. **Drop it** discards the suggestion. Unrelated negatives, denied permissions and rejected approvals create no work. The agent resolves the proposal from the conversation and asks if the product, feature or change is unclear. A proposed new feature can belong to an existing parent feature. A deferral never authorizes implementation, background execution or a business-rule decision.

The agent runs the installed helper even on a turn without code edits. Hooks supply the instructions. They do not parse the transcript or write a record just because a prompt contains “no”. The following demonstration assumes an existing `feature:appointments` in the opted-in bookings product.

```sh
node "$AGENT" todo --product bookings --feature feature:appointments \
  --title "Offer printable confirmations" \
  --summary "Let staff print a copy after confirming a booking." \
  --next-action "1. Agree the layout with the front desk.
2. Add the button to the confirmation page." \
  --verification "Confirm a booking, print it and compare the copy with the screen."
```

Use a short public title of up to 100 characters. `--summary` is required. `--next-action` and `--verification` are optional and fill the task's **Next action** and **Verification** fields, so a to-do can carry a full handoff. Each holds up to 4,000 characters and can span several lines. Omit credentials, private details, transcripts and customer data. Optionally add `--id operation:confirm-booking` or `--id screen:appointment` for a specific linked record. Use a distinct title per change. The product, feature and normalized title identify the item across retries. A matching retry preserves status and history. A retry that leaves out a field keeps the saved text. Adding or changing text on a saved to-do is refused. Edit it in Studio. Only use the command for the requested items.

The helper locks the checkout writer, validates scope and links, and creates a **Requested** task in `contexture/products/PRODUCT/todos/deferred-HASH.json`. The feature is both its Scope and a related record. The file belongs to the consuming Git checkout and stays unstaged. A verified result includes `created`, `id`, `feature`, `status`, `guidePath`, `portal` and `blade`. Share the returned link. Saving works locally without MCP or a running portal. A busy lock, missing feature or changed opt-in requires resolving that issue before retrying. Report a blade warning separately from the save result.

In the portal use **Work & notes → To-dos by feature** or **To-dos** on a feature. The guide's **Work** list groups tasks by feature and keeps unassigned work visible. Open a task to see the summary, status and links. Reload an already open portal to pick up Git edits. Use Studio to track work and record verification and a completion reason when marking it Done.

The opted-in development blade shows **To-dos** for mapped features, related operations and screens, including screens linked through an operation. A specific operation or screen narrows where the item appears alongside its feature. Page overviews combine visible components and deduplicate items. Only the ID and explicitly designated **Blade title** are included in the development map. Anyone with access to those assets can read the title. Ordinary private records, owner-only links, inactive items and completed tasks stay out. A changed title must match the reviewed Blade title before it appears again. The link opens the scoped portal with its usual access controls.

The helper refreshes an existing static development map and its matching script when the installed adapter and blade match the plugin. It never runs checkout code. Vite builds from memory. Reload the app page to see the changes. After other edits, including completion, rerun the development build for static assets. If the item is unmapped, verify the product and feature links before adding a placement. If the integration is out of date use the reviewed inspector refresh below. Leave disabled inspectors off.

Verify in a disposable host by deferring the same suggestion twice. Expect one Git file, one feature link, one blade link and no source edit. Mark it Done, rebuild, and verify it remains in the portal but disappears from the blade. Run the hook and inspector fixtures with `node --test tests/agent-hooks.test.mjs tests/inspector.test.mjs`. The browser checks in `tests/inspector.test.mjs` and `tests/json-workspace.test.mjs` require the built portal and the Playwright configuration described below.

## How product data changes

The manifest uses `contexture/1`. Its `repo`, ordered `products` and per-product `roots` define scope. Under `contexture/products/<product>/`, `index.json` identifies the inventory. The four layer files are `frontend.json`, `backend.json`, `tests.json` and `documentation.json`. These link repository-relative paths with their SHA-256 fingerprints. Records such as `features/<key>.json`, `operations/<key>.json`, `screens/<key>.json`, `business-rules/<key>.json` and `terms/<key>.json` carry the explanations, references and history. A linked record ID includes its kind, for example `feature:appointment-confirmation`. A record's optional `Relations` field types its links. See [Relationships, constraints and the glossary](#relationships-constraints-and-the-glossary).

The adapter reads Git blobs from HEAD by default. Use `--staged` for the index. For a dirty checkout use `--working-tree` to include eligible changes on disk and non-ignored untracked files. Working-tree mode also supports a newly initialized Git repository before the first commit. Default and staged snapshots require HEAD. Choose one source mode at a time. It selects up to 20,000 eligible paths per product, skips blobs over 512 KiB, filters by extension and path and excludes generated, vendor, hidden, credential-like and Contexture directories. Review exclusions in `skills/contexture-maintain/scripts/apply.mjs`. Path classification and feature grouping are heuristics. A mapped file provides a place to investigate. It cannot prove runtime behavior. Anyone who reads the host Git history can see committed records and included snippets.

### What every refresh generates

Each refresh also writes `contexture/products/<product>/reference.json` from what the host already has. Nobody writes this file by hand.

| Generated | Read from |
|---|---|
| Business rules, with ID, exact wording, what they touch and their source page | Rule pages: Markdown or HTML with headings such as `### BILL-001: Refund window`, or HTML sections whose `id` is the rule ID |
| Features, with title and summary | The rule page's `data-feature`, `Feature ID` or file name. Code folders with no page become "Not documented yet" |
| Pages and tabs, with their address | Routes, controllers and templates. ASP.NET Core MVC and Razor, React Router, Next.js, Express and static HTML are supported |
| Code and tests for page rules and standalone written rules | Indexed application and test files that cite the Rule ID, for example `// Rule: BILL-001` |
| Coverage, and saved rules whose wording differs from their page | All of the above |

Rule pages are found by themselves. To name their folders, set `agent.rules` in `contexture/manifest.json`, for example `"rules":{"billing":["docs/rules"]}`.

A record someone wrote always wins over a generated one with the same ID, rule ID or page address. Approved wording stays in the rule page, so the portal does not edit a generated rule. Change the page and refresh. A written feature keeps its source files, tests and screens after its rule page is removed. Editing a generated feature or page in the portal saves an ordinary record. The same source always produces the same file, and an ordinary code edit leaves it alone. Earlier placeholder feature files are removed on the first refresh. Files a person edited are kept.

#### Keep a written rule linked after removing its page

Keep the stable `Rule ID` in the product’s `business-rules/<key>.json`. Cite it in eligible code and tests. A hyphenated ID such as `BILL-001` matches as a whole uppercase token. For an ID without a hyphen use an explicit label such as `// Rule: D1`. Documentation mentions do not count. Contexture lists the path and, where recognized, the test name. Each list shows up to 12 entries and the number remaining. A citation cannot establish that an assertion covers the rule or that a test passed.

The refresh saves these mappings in `reference.json` under `ruleEvidence`, keyed by the written record ID. Readers match the current Rule ID before showing **Implemented in** and **Tests**. They fill empty fields and replace snapshots marked by a **Verification status** beginning with `Authored in Contexture from the former rule page `. A later edit recorded in a field’s history takes precedence, as do other hand-written lists. Removing the last citation clears the displayed snapshot. The authored JSON, wording, history and review decisions stay intact. The portal uses the saved implementation list for locked rules. Generated paths never change protection scope.

**Demonstration.** Use a disposable Git checkout with a registered `billing` product and `agent.enabled` set to `true` in its manifest for lookup. Give the written rule `business-rule:refund` the Rule ID `BILL-001` and leave both mapping fields empty. Put `// Rule: BILL-001` in a handler and a test. Run these commands from the checkout with `BUNDLE` pointing at the software checkout.

```sh
SCRIPTS="$BUNDLE/plugins/contexture/skills/contexture-maintain/scripts"
node "$SCRIPTS/apply.mjs" --root . --product billing --working-tree
node "$SCRIPTS/agent.mjs" lookup --product billing --id business-rule:refund
```

Move the citation to another file, remove it from the test and repeat. Expect the new path and no generated test. If the result is stale, check the product roots, ID, snapshot mode and any saved field overrides. Update older service and inspector builds to read the new reference data. Existing copies continue to show the saved fields until updated. A source refresh does not update a workbook comparison or regenerate rule wording.

```sh
node "$BUNDLE/plugins/contexture/skills/contexture-maintain/scripts/apply.mjs" --root "$APP" --coverage
node "$BUNDLE/plugins/contexture/skills/contexture-maintain/scripts/agent.mjs" lookup --product billing --path "/orders/42?view=refunds"
```

The first command prints coverage in plain words. The second answers "what governs this page or file". Give a file relative to the checkout root. A file Contexture does not index, such as a `Makefile`, returns a note and any record that names it. Its content is not read. Paths outside the checkout and hidden, generated or vendored files are refused with the reason. A credential-like file is never read. `--query` takes a rule ID or a plain question. The portal shows the same numbers under **Coverage**.


### Find what the crawler missed

The inspector checks each development page against the product index while people use it. It looks at the address, the requests to the application's own server, named controls and scripts. The check runs inside the browser in under a millisecond and sends nothing when everything is known. Otherwise it reports the masked shape once, such as `/:value/api/labels/:value/print`. It never sends values, names, page text, headers or cookies. The blade shows the result under **Coverage of this visit**.

- The portal lists open items under **Coverage**, in **Used but not profiled**.
- A new agent session re-scans the source when something new was missed, then says what is left. Run `agent.mjs lookup --product PRODUCT --missed` to list it. **Document product** takes these first.
- An ASP.NET address with its defaults written out, such as `/Orders/Index`, counts as its page `/Orders` in the inspector, the portal and path lookups.
- An item closes when the index contains it. One that a re-scan cannot find is a crawler gap, which is a Contexture defect.
- To leave out a path that is not part of the product, add `"notOurs":[{"path":"/vendor/*","reason":"Third-party widget"}]` to `inspector.json`.
- Use `"enabled":false` in `inspector.json` to switch off the inspector together with this check.

The formats and limits are in [usage coverage](docs/usage-coverage.md).

### Audit the product guide

Choose **Audit product** in an applied checkout or send `$contexture:audit-product`. The skill reviews every registered product. Ask for repairs explicitly to update supported claims and regenerate affected maps. The default is read-only. No hook, commit or deployment depends on this optional audit.

With Git and Node 20 or newer, run the installed helper from the application checkout. No server or setup interview is needed. Use the installed plugin's absolute path if the local bundle has an older release.

```sh
AUDIT="$BUNDLE/plugins/contexture/skills/audit-product/scripts/audit-product.mjs"
umask 077
work=$(mktemp -d)
node "$AUDIT" > "$work/before.json"
```

Expect exit 2 on the first review. Keep the JSON even when the command returns nonzero. Use `--inspect` for counts and the first eight findings per product. The full report includes all `findings`, `inputs` and `checks`. Keep it outside the checkout. It contains private paths, record IDs, coverage details and any review notes you add. Delete the local copies when no longer needed.

The helper reads eligible working files including uncommitted edits, rebuilds all four layers, the reference and trace plan in memory, and compares them with the saved guide. It checks links, rule wording, test criteria and exact assertion lines, evidence hashes and excerpts, migration tasks, inspector placements and reported usage gaps. Missing data, unfinished traces and unresolved disagreements stay visible even after a refresh. Generated test explanations are grouped by file, with every case ID in its batch. One shared file can affect several products. Review its applicability in each one.

Compare `counts.checkedByArea` with `counts.areas`. An absent checked count means zero. The report prioritizes conflicts, broken links and stale assertions. When an operation and a rule share a behavior scenario, the helper checks its ID, target, level, assertion, test location and explicit scope before using the same excerpt. A matching excerpt establishes a written mapping only.

Check the product roots and `counts.skipped` against the actual repository. Filtered paths include unsupported extensions and excluded directories. Unavailable paths include links, removed and oversized files. Binary content is counted separately. The scanner cannot see unsaved buffers, ignored untracked files or remote provider changes. Check external sources, entry points, callers, exceptions, diagrams, tests and unassigned work yourself. Confirm what the assertions prove and report actual test runs separately. A scanner warning requires investigation. Never advance a hash or invent an operation to clear a finding.

#### Verify and resume

Copy the detailed report to `"$work/review.json"`. Add a `review` object to each check as you reconcile it. For example, a reviewer of a fictional booking rule could add `{"status":"checked","basis":"The handler rejects an expired reservation before writing.","citations":["app/book.go:68","app/book_test.go:42"]}`. Cite nonblank lines in the product inputs, including at least one mapped file when present and every primary path in a trace batch. Record a `gap` or `blocked` status and a specific `basis` for outstanding work. Check the final `scope` row against omitted entry points, exclusions, shared code and live authorities. Keep decisions with the owner.

```sh
node "$AUDIT" --reviews "$work/review.json" > "$work/after.json"
```

Use a fresh output path. Revisit changed or removed subjects, `recheck` rows and unresolved traces. A new scan recomputes totals, checks fingerprints and cited file bytes and repeats a successful scan for stability. Local notes are unsigned. Their accuracy, the relevance of cited lines and changes outside the indexed scope still require independent judgment. Use only your own reviewed worksheet. Compare counts, remaining findings and test results before reporting completion.

| Result | Meaning |
|---|---|
| `reviewed` · exit 0 | Each scoped check has a cited review and no automated finding remains. |
| `overridden` · exit 0 | The owner allows outstanding documentation work. Report the gaps and override explicitly. |
| `incomplete` · exit 2 | At least one product still needs review or correction without an override. |
| `error` · exit 1 | The audit could not run reliably. Check registration, invalid files, working tree changes and private state. Repair the problem and retry. |

#### Override documentation checks for a hotfix

In the live guide, an owner opens **Coverage → Documentation audit → Override documentation checks**. Enter an optional reason and select **Turn on override**. Supply the owner token when configured. The setting applies to that product in this checkout until the owner selects **Restore documentation checks → Turn off override**. It survives restarts, source changes and refreshes. It has no timer. An override never clears findings, approves rule changes, weakens existing commit or deployment checks, or hides an audit error. Read the JSON status even on exit 0.

The service keeps the toggle history in `documentation-override.json` under the private workspace directory, outside Git. Use the same hosting configuration or `CONTEXTURE_STATE_DIR` for the service and helper. Protect local write access to that directory. Other clones have independent settings. Reload Coverage after a concurrent change. If the control is missing, verify owner access, a live workspace and matching portal and API builds.

For a disposable verification run `node --test tests/product-audit.test.mjs` from the software checkout. Build the service and web portal, then run `node --test --test-name-pattern="documentation override" tests/json-workspace.test.mjs` with the browser configuration below. Check that enabling the override preserves the findings, an agent cannot change it and turning it off restores the incomplete result.

### Decide what to do with existing documents

After setup, **Document product** returns a `legacy` inventory. Registered coding sessions flag pending choices without injecting the document text into instructions. Contexture lists eligible Markdown, AsciiDoc, reStructuredText, documentation HTML, READMEs and agent guidance. It skips symlinks, private and generated trees, ignored untracked files and files over 512 KiB. It identifies products with workbook references separately. Treat old claims and provider leads as unverified until compared with the current product, tests and owner decisions.

The agent asks once for the listed files, grouped by product or category. **Consolidate** moves verified knowledge to the owning guide records through the usual authoring and review process. **Supplement** keeps unique supporting material at its current location. A product query can return matching paths in `supplements`. **Review individually** keeps each source for a separate decision. **Ignore** skips consolidation. All four choices leave host instructions and approval requirements in force.

**Demonstration.** In an attached disposable checkout, set `DOCS` to the absolute installed `skills/contexture-maintain/scripts/legacy.mjs`. The first command previews the inventory. The next two commands record explicit choices for the example product and can change files. Use the last command to recheck saved choices after authoring.

```sh
node "$DOCS" --product bookings
node "$DOCS" --product bookings --choose supplement --path README.md
node "$DOCS" --product bookings --choose consolidate --category documentation
node "$DOCS" --product bookings --apply
```

Omit both filters for all current files of that product. Categories are `documentation`, `readme` and `instructions`. The values for `--choose` are `consolidate`, `supplement`, `review` and `ignore`. Change a choice by selecting the same file again. The private store under `$XDG_CONFIG_HOME/contexture/documents/` (default `~/.config/contexture/documents/`) binds decisions and cleanup reports to checkout, product scope and file paths. New paths prompt separately. A normal Document product refresh reapplies consolidation. Its `--inspect` mode only previews.

Automatic cleanup requires a clean, Git-recoverable source, an exact section heading or identifier and matching plain text in one authored record with current implementation and test hashes. Business rules also require approved status. Contexture checks protected paths before edits. It replaces verified copies with relative links while retaining the heading and unique sections. It removes a wholly redundant file when no inbound file reference is found. READMEs retain their address. Generated rule sources, shared files, agent instructions, complex markup, altered files and doubtful claims stay for review. No external document is edited. The agent reports `applied` actions, matching record IDs and unresolved `review` reasons, then checks links and the Git diff. Verify with `node --test tests/legacy.test.mjs` from the software checkout.

### Start and resume backend tracing

In the host checkout invoke **Document product** by itself. Its registered Codex skill name is `contexture:document-product`. A bare Contexture skill invocation uses the same workflow. The first invocation checks both interview answers even when the portal is already running. A complete setup record includes both the hosting mode and the inspection choice. Incomplete records require setup. Confirm Docker, native hosting, reuse or offline documentation in Codex. The plugin resumes documentation automatically after the selected setup succeeds. Cancelling leaves setup pending and the product guide unchanged. Explicitly invoke `$contexture:setup` to change hosting later. Explicit assessment, question and change requests keep their own scope.

From the client checkout, run the installed `skills/setup/scripts/hosting.mjs` with Node and `--status` to check `setupRequired` without probing Docker. After confirmation and verification the skill uses `--confirm MODE CHOICE` with native, docker or offline and enable or skip, for example `--confirm native enable`. To change inspection after completed setup use `--inspector enable` or `--inspector skip` to keep the mode. The helper saves the repository, mode and inspector preference in `$XDG_CONFIG_HOME/contexture/onboarding/<checkout-hash>.json` (default `~/.config/contexture/onboarding/`). A rebuild, runtime receipt or preview never records this choice. A new checkout has its own choice.

The installed skill runs `skills/document-product/scripts/document-product.mjs` with Node from the host working directory. No input is required. The nearest Git root must have a valid Contexture manifest. All registered scopes are checked before refresh. Either outstanding choice returns `setup-required` before any refresh. The result contains product counts, provider leads and up to eight actionable items per product. The agent follows the full queue, starting with backend reviews and partial traces, then pending items. Shared code must be checked in each product. Keep tracing until the queue has no actionable items or a handoff is necessary. Repeat the same invocation to resume.

The agent uses `--inspect` for a read-only preview when a host approval is pending. In that mode no claim or product guide record is written. Missing registration requires host setup. For a malformed scope, correct the manifest before continuing. Individual rule decisions remain with the owner.

 The coordinator follows the tracing procedure and result schema, also packaged as `$BUNDLE/plugins/contexture/skills/contexture-maintain/tracing.md`. Use it with the host's review and subthread permissions. A normal application refresh updates the queue without launching workers.

Each application of the plugin creates or reconciles `contexture/products/<product>/trace-work.json`. This Git file contains provider paths, hashes, suggested external sources, task IDs, states, worker claims and reviewed findings. Treat its contents as visible to everyone with repository access. Never put private connector content, credentials, customer details or session links there. Claims prevent duplicate assignment in a shared checkout. They are coordination metadata, never authorization. The coordinator writes and the subthreads read. A separate clone cannot see uncommitted claims.

The queue groups each layer by feature and use case where available. Each task covers at most 24 primary paths. Additional groups have a numbered suffix. Look for additional entry points and shared callers in large groups. The provider scan includes scoped documentation, root guides and common instruction files including agent skills, Copilot and Cursor. It suggests spreadsheet, wiki, issue tracker and MCP leads based on guidance. The agent must actually open applicable sources with authorized tools, check their authority against local rules and code, record stable references and explain gaps. External changes require a fresh read. Hashes cover local files only. The scanner never calls a connector, runs a provider command or imports rule wording automatically.

```sh
MAINT="$BUNDLE/plugins/contexture/skills/contexture-maintain/scripts"
"$CLI" apply --root "$APP" --product fd-maintain --working-tree
node "$MAINT/trace.mjs" providers --root "$APP" --product fd-maintain
node "$MAINT/trace.mjs" list --root "$APP" --product fd-maintain --layer backend
# Select an ID from the list. The following example uses the air test review slice.
ID=backend:air-test-imports/review-trace-import
node "$MAINT/trace.mjs" show --root "$APP" --product fd-maintain --id "$ID"
node "$MAINT/trace.mjs" claim --root "$APP" --product fd-maintain --id "$ID" --worker lab-imports
# After reconciling the subthread result, set CLAIM to the returned task.claim.token.
node "$MAINT/trace.mjs" submit --root "$APP" --product fd-maintain --id "$ID" --claim "$CLAIM" < reviewed-result.json
```

The parent verifies the result against source, documentation, actual assertions and any existing records. Save an authorized operation before submitting its trace. The example result in the procedure shows required fields. The command checks current evidence bytes, line ranges, product links and claim identity. The checked-out evidence must match the selected snapshot. A mismatch requires a new assessment. Never change the digest alone.

- A task starts as `pending`. A claim makes it `active`. Submit a scoped result with `complete: false` to keep it `partial`. Only report `traced` after reviewing every path and outcome. Tracing does not certify test runs or rule approval.
- With the same product, ID and claim, use `release` after a worker stops or `block --reason "…"` for a dependency. Resolve the blocker and use `retry` with the ID. Use explicit IDs to resume partial work. Unchanged refreshes preserve results. Changed inputs move earlier findings to history and reopen review. Removed sources stay visible for a retirement decision.
- Concurrent writers stop on a per-worktree lock. Wait for the writer to finish. After a crash verify the recorded process is gone before clearing the named lock. Reapply, check the saved operations and inspect each outstanding claim. Repeat for every product affected by shared changes.

### Maintain a change

For a local guidance preview, use `python3 "$CTX/tools/context_instructions.py" --root "$APP" --url "$SCOPED_PORTAL_URL"`. Copy the URL from the open product. The tool checks the repository, registered product and checkout key against the Git manifest and local path. It shows a diff for explicit instructions, excluding drafts, pending reviews and retired rules. Only add `--apply` when the owner has requested that exact managed block change in the host's `AGENTS.md`. A mismatched scope or an ambiguous block stops the update.

1. Inspect the diff, host instructions and authoritative requirements. Trace a specific actor through layout, page, partial, event handler, route, authorization, server logic, persistence and any async completion or failure. Check every caller of shared code. Identify what the tests actually assert.
2. For a committed snapshot run `"$CLI" apply --root "$APP" --product fd-maintain`. For a proposed commit use the staged form below once the source changes are in the index. Repeat for FD Command when shared code changes. Review the resulting JSON before including it with the source.
3. Update the smallest relevant feature, relationships, examples, diagrams and coverage. Preserve IDs and owner edits. State behavior, test assertions, observed run and missing evidence separately. When source and intent disagree, flag the conflict.
4. In **Review changes**, read the exact current text, proposed wording, reason and impact. Verify the evidence before **Confirm this baseline**. An authorized human decides each change to a locked rule. An owner can save unlocked rules directly. A changed inventory or wording requires another review. Owner acceptance records intent. Implementation, test results and release each need their own evidence.
5. When the proposed JSON is also staged, check it and inspect the Git diff. The checker compares HEAD with the index and validates links, evidence and changed locked rules against private owner receipts for the same inventory. Exit 0 means the mapped checks passed, 1 means invalid input and 2 means review remains. Local receipts are not a distributed authorization system. Use independent review in shared delivery.

```sh
MAINT="$BUNDLE/plugins/contexture/skills/contexture-maintain/scripts"
"$CLI" apply --root "$APP" --product fd-maintain --staged
git diff -- contexture
# After the authorized review and staging of the intended JSON
node "$MAINT/handbook.mjs" check --root "$APP"
git diff --cached -- contexture
node "$MAINT/handbook.mjs" history --root "$APP" \
  --product fd-maintain --feature appointment-confirmation
```

### Reconcile a guide changed on both branches

Neither branch can predict the merged file’s hash. Contexture hashes the staged result and flags the rules and tests to recheck against both branches’ requirements.

#### The agent writes the record again

When two branches or worktrees change the same feature, neither branch's record describes the merged code. The agent reads the merged source and writes the record again. Nobody has to compare versions of a guide file.

A record needs this when each branch changed the record itself or a file it cites, even if they changed different files and Git merged everything cleanly. The hooks act on the merge itself, on the commit and at the end of the turn.

When a merge, rebase, pull or squash runs in an agent session, the agent is told at once which records to write again. It resolves conflicts in the application code first. For conflicts in guide records, `merged` replaces the markers with a valid draft and lists the source to read. Generated files need no decision. Once the source has no conflicts, `merged` writes all of them again from the merged source and records, whatever each branch had. A commit of an unfinished merge or squash is refused until those records are written, and the agent is held at the end of its turn as for any record its changes left out of date. If someone merges in a terminal, or pulls a server merge of a branch that is also on this computer, the next agent session in that checkout picks it up.

```sh
node "$AGENT" merged
node "$AGENT" merged --product bookings --id feature:refunds --reason "Refunds are allowed for 14 days and cost two dollars."
```

The first command lists each record with the merged source to read. The second accepts one record after the agent has written it. It refuses text that still matches either branch, Git's combination of the two or the draft, when both branches had changed the wording. It also refuses a cited file that still has a conflict and a quote that is gone. The record's `history` keeps what each branch said, the new text, the reason, the reviewed hashes and the merge. After the last record the generated files are rebuilt once more, so stage everything with `git add -A contexture`. That also records the parts that no longer exist. Once every record is written, the hooks ask for no further review of those files. A linked worktree leaves the index to the checkout that merges it.

A protected or locked rule keeps the current branch's wording. The agent tells the owner in plain words what each branch wanted and asks which applies.

A squash or rebase merge done on the server leaves no link to the other branch. If both branches changed the same file, session start still lists its records as out of date. If they changed different files, nothing reports it. Merge the main branch into the worktree before opening the pull request, and the check runs there.

A pulled merge of a branch that was never on this computer is left to the people who made it. A merge with several common bases uses the one Git selects.

#### Find the overlap

Contexture finds the common base and compares it with each branch tip. It flags a path changed differently on both sides, even when Git merged it cleanly or someone chose one entire parent. A one-sided edit or identical final entries on the two branches do not create this extra review.

In an applied product, `merge.sources` lists overlapping source, test and documentation paths under its roots. Each entry names the product, staged SHA-256 and candidate records. A shared path gets a separate review for each product. Git object IDs identify the branch versions. Contexture computes its own digest from the staged contents independently of the working-tree cache.

Read `resolution` as a comparison with the original versions. A value of `combined` means the candidate differs from both parents and the base. It can still omit a requirement. The other values are `left`, `right`, `base`, `deleted` and `excluded`. A missing or excluded file has no current source hash. Check the removal or coverage gap explicitly.

#### Validate the behavior

Start with the reported files, direct mappings, linked business rules and tests. Inspect the callers and any unmapped code too. Contexture rechecks evidence hashes and quoted assertions against the staged files and flags affected rule wording that differs from its canonical page. A fresh inventory alone cannot establish that the implementation satisfies a rule.

For a rule without a page, the checker rebuilds citations from the staged source and compares them with `ruleEvidence` in the staged reference. If the two disagree, check the Rule ID and refresh the staged product. Review deleted citations against both branches.

For example, branch A extends the refund window from 7 to 14 days. Branch B raises the fee from $1 to $2. Check that a refund on day 10 is allowed and costs $2. Also test the last eligible day and the first ineligible day. Execute the tests against the candidate and record the results separately. If the two requirements disagree, ask the owner to decide.

For guide JSON, `merge.records` shows the changes on each side and the fields that differ from the result. If A moves the denial assertion from line 270 to 284 and B changes its expected outcome in `tests/verify-stakeholder.json`, preserve both changes and verify the actual assertion. The checker compares criteria by key. A changed assertion or range still blocks after acknowledgement.

#### Run the staged check

Use Node 20 or newer from the applied checkout root. Set `AGENT` to the absolute installed path of `skills/contexture-maintain/scripts/agent.mjs`. During a two-parent merge or while the merge commit is HEAD, run the first check. The other commands show alternative ways to select the original tips.

```sh
SCRIPTS="$(dirname "$AGENT")"
node "$SCRIPTS/handbook.mjs" check --root .
# Before a squash commit with the combined result staged
node "$SCRIPTS/handbook.mjs" check --root . --against "$OTHER_TIP"
# After later commits, check the current index against an earlier merge
node "$SCRIPTS/handbook.mjs" check --root . --merge "$MERGE_SHA"
```

Resolve any `conflicts` and inspect `overlaps`. When the candidate is staged, compare both `merge.parents` with `merge.base`. For each affected record inspect `changed` and `differentInResult`. Preserve stable IDs, history and owner decisions. Never splice approval signatures.

#### Rebuild and recheck

The checker rebuilds expected layers, reference data and trace inputs in memory. The list in `merge.regenerate` identifies overlapping generated paths, including those in `contexture/reference/` and `contexture/diagrams/`. They need a rebuild and no review. Resolve invalid JSON first. Preserve claims, findings and history in `trace-work.json`. Changed work there also appears by task ID. For stale indexes run staged apply for each affected product, inspect the output and include the reviewed result in the candidate.

```sh
node "$SCRIPTS/apply.mjs" --root . --product bookings --staged
# Once the reviewed files are staged, obtain the current review keys
node "$SCRIPTS/handbook.mjs" check --root .
# After reconciling this example's single affected entry
node "$SCRIPTS/handbook.mjs" check --root . --reviewed "$REVIEW_KEY"
```

Repeat the same branch selector when needed. Supply `--reviewed` once per individually reconciled source or record using its returned `reviewKey`. A key binds the path, base, parents and exact index, plus the product for shared sources. Any staged edit invalidates the key. The acknowledgement lasts for that invocation only. It cannot approve a rule or clear stale evidence, missing owner decisions or protected changes without a recorded decision.

Exit 2 means review remains, 1 means the check could not finish and 0 means the mapped checks passed. After a merge commit inspect `merge.unsigned` and rule confirmations against the first parent. The enabled Stop hook reports an active merge or new merge at HEAD during the turn and pauses automatic refresh on an overlap. The hooks cannot prevent a commit made outside an agent session.

#### Limits and verification

Use full Git history and a single common base. Review merges with more than two parents in pairs. Detection follows the same path on each branch. Check renames and related changes across different paths separately. Inspect both tips before a squash or rebase erases their relationship.

In the software checkout run `node --test tests/merged.test.mjs tests/generated-files.test.mjs` for records written again after a merge, rebase or squash, and for generated files that join or are rebuilt. Run `node --test tests/maintenance.test.mjs` for clean and conflicted merges, dropped changes, stale indexes, moved assertions, missing decisions and shared-product reviews in disposable repositories.

### Trace a feature from a source mapping

For a focused trace, prepare a reviewed mapping outside the checkout. Example for a booking application with a tracked view at this path.

```json
{
  "id": "booking-confirmation",
  "title": "Confirm a booking",
  "summary": "The customer reviews the proposed time.",
  "evidence": [{"path":"src/Booking.cshtml","role":"Confirmation view"}]
}
```

Run `node "$MAINT/handbook.mjs" scan --root "$APP" --map /path/to/feature.json` with optional `--staged`. Compare `changed` against any supplied previous `sha256`. Check the returned evidence before adopting fields. History shows commits that changed the feature or linked rules. For a precise file comparison use `git log -p -- contexture/products/fd-maintain/features/appointment-confirmation.json`. Review older versions before restoring individual records. Keep approved wording and the corresponding implementation consistent.

### Author a complete product guide

Use the installed `skills/contexture/references/` contracts for assessment, product guide authoring, workbook evidence and drafts. The discovery tool inventories candidates, including markup bindings with `--assess`. Resolve each outcome, rule, test and diagram against the owning files. For a full product supply the reviewed authoring JSON to the compiler. These tools can read local code, so use only an authorized checkout and write private drafts outside it.

```sh
AUTHOR="$BUNDLE/plugins/contexture/skills/contexture/scripts"
python3 "$AUTHOR/discover_product.py" --root "$APP" --assess
python3 "$AUTHOR/build_handbook.py" --complete --root "$APP" \
  --input /private/path/authoring.json --output /private/path/capture.json \
  --markdown-dir /private/path/handbook
```

Alongside those entry points, `operation_review.py` handles operation review, `product_diagrams.py` supplies diagrams, `scheduled_jobs.py` examines schedules, `capture_coverage.py` checks capture coverage, `workbook_tables.py` and `workbook_evidence.py` handle workbook input and evidence, and `markdown_handbook.py` renders the linked export. Review output for sensitive data, incorrect scope and missing flows before owner import. The Markdown export is a derived view. Keep the host JSON authoritative.

### Compare all workbook tabs and write English specifications

**Document product** uses the authorized connector and the installed `skills/contexture/references/workbook-evidence.md` contract. The agent reads the workbook metadata, allowed ranges and hidden lists at one revision and builds an external private snapshot. Node alone cannot fetch a private sheet. Report inaccessible tabs or missing ranges. The workbook owner retains control of source data and decisions. Keep snapshots, unreviewed instructions and private evidence outside Git.

For a reproducible local comparison after applying the product, use Python 3.9 or later with the `AUTHOR` and `APP` paths above. Supply the registered product and an unused private result path.

```sh
python3 "$AUTHOR/workbook_evidence.py" --root "$APP" --product fd-maintain \
  --snapshot /private/path/input.json --output /private/path/comparison.json
```

Use `Reason (Owner)` for rationale and `Owner's notes` for feedback. Import accepts `Reason` or one legacy `Reason (name)` column. If several reviewers have rationale columns, add `Reason (Owner)` to select the owner’s rationale. Proposals cannot change these reasons or named reviewers’ notes.

The input includes product, workbook ID, title in `source`, metadata inventory and tabs with roles, IDs, range revisions, last rows, header positions and all formatted rows. The result includes a fingerprinted row ledger, prior product guide matches, feature links, hidden list checks, unresolved references, checkout-only rules, changed source files and private drafts. Missing sheets, duplicate rule IDs, orphan rules or mixed revisions fail the comparison. Correct the capture and retry. Check the actual rule pages, inventory scope and assertions. Annotation counts describe references only. Preserve different versions for review and leave imported instructions and jobs inactive.

Write each feature as an actor, action and result. State the condition and outcome for each rule, including exceptions. Use one clear paragraph of at most 60 words. Supply a string `agent_context` on authored JSON records for technical follow-up. The compiler keeps it in `fields["Agent context"]`. Brief CLI, API and MCP lookups return `outcome`, `agent_context`, `review_status`, `workbook_status` and `source_reconciliation` separately. Verify wording, exact source and review state on readback. Open **Read full workbook wording** to compare a shortened summary. **Copy task context** includes agent guidance and review state. The compiler’s reader Markdown export omits the optional agent note. For comparison drafts rerun with `--summaries /private/path/copy.json` mapping returned record IDs to edited summaries and a fresh output path. Resolve every `needs_summary` flag. Keep each full source available. Merge only authorized, reviewed changes while retaining owner decisions, histories and links. Never import the comparison as a replacement product guide.

## Portal and embedded help

Each product has one portal experience: one sidebar, one search box and one page per record. Readers never choose between a "guide" and an "explorer". Guide pages use `#guide` addresses and workspace tools use `#atlas` addresses, but both render in the same shell (`web/src/workspace-shell.tsx`) with the same navigation (`HandbookNav` in `web/src/handbook.tsx`). Use the workspace picker beside the reload button to change products.

The sidebar groups destinations by what the reader wants to do:

| Group | Destinations |
|---|---|
| Top | **Product map**, **Search**, **Pinned** (when records are pinned) and **Restore saved view** (when a view is saved) |
| Product | **Start here**, **Business operations**, **Screens**, **Features**, **Tests** with **Run evidence** beneath it |
| Rules | **Business rules** with **Rule approvals** beneath it, **Decisions**, **Architecture rules**, **Agent rules** |
| Needs attention | **Documentation coverage**, **Reported discrepancies**, **Stakeholder requests** |
| Reference (folds) | **Glossary**, **Shared code**, **Published guides**, **Repository documents**, **Tags**, **Notes**, **Design library**, **Jobs & triggers** |
| Work and maintenance (folds) | **Work**, **Gaps**, **Record studio**, **Agent tasks**, **Agent memory**, **Indexing** |

A folded group opens on its own when it holds the current page. Sections with no records wait behind **Add more**. Workspace tools (Run evidence, Reported discrepancies, Shared code, Published guides, Record studio, Agent tasks, Indexing, Pinned) appear only for the live workspace, not for captures or previews. **Agent tasks** and the header **Agent task** button need owner or agent access. **Published guides**, **Stakeholder requests**, **Rule approvals** and **Agent memory** need an authenticated session. Reader and reporter sessions keep their permitted reads of tools and record parts. The guide header's **Documentation checklist** (gaps, open questions, blocked plans and changed wording) and **Proposed changes** are separate from **Reported discrepancies**, which holds observations reported against the running product.

A record page has one title, breadcrumb and Back. Its parts are **Overview**, **Implementation** (execution paths, steps, source locations and freshness), **Verification** (criterion outcomes and linked tests), **Related** (rules and decisions, where used, shared implementation, work and documents, with **All related records**), **History** and **AI & source data**. The address keeps the part, for example `&part=verification`. Implementation, Verification, Related and History are read live from `POST /context/explore`, refresh every 30 seconds while visible, and are not offered for captures or previews. Each live part offers **Report discrepancy** (or **View cases** for readers), the pin, **Edit in Record studio** for owners and **Agent brief** for owners and agents. Records that have no guide section, such as shared code, open as a full investigation page in the same shell.

The Features and Business operations lists link to **More filters: role, shared code, risk**, and Business rules and Decisions link to **Search all rules and decisions**. These filter pages keep pins, **Save view**, paging and linked-record search, and the sidebar marks the list they belong to.

Older links keep working. A `#atlas` link to a tool (`studio`, `coverage`, `guides`, `cases`, `tasks`, `indexing`) opens that tool, with its `id`, `edge` and `path` meaning what they did before. A `#atlas` link to a record in any other section opens the record's guide page: `only=implementation` opens Implementation, `only=tests` Verification, `only=rules`, `work` or `docs` Related, `only=history` History, and a `path`, `step` or `diagram` opens Implementation on that branch and step. The inspector's reconstructed-path links use this. Links without a product, a missing workspace or an inaccessible record show their unavailable state rather than another product. If the portal is rebuilt while a page is open, a part that can no longer load says so and offers **Reload to continue**.

At widths up to 900 CSS pixels, **Menu** opens the navigation drawer. Choose a section to close it and show the page. The close button, Escape or a tap outside the drawer returns to the current page. On wider screens the button beside the logo collapses or restores the sidebar.

Keep shared navigation styles in the initial portal stylesheets so a direct guide link works before tool code loads. To verify, open a fresh guide link, open **Record studio** and check the sidebar, search and heading styles are unchanged, then reload. Open an older `#atlas` record link and check it lands on the matching part. At 390 pixels, check that the labels and counts fit in one column and the drawer scrolls independently. With the portal built, the test binary available and `CONTEXTURE_PLAYWRIGHT_MODULE` set, run `node --test --test-name-pattern='one navigation' tests/explorer.test.mjs` against the disposable fixture.

### Add detailed context to a feature or business rule

In a live Git workspace, open **Features** or **Business rules**, select the record and choose **Overview → Detailed context → Add details**. The owner can format headings, emphasis, lists, quotes and HTTPS links. Paste text or a screenshot, or choose **Insert image**. **Save details** writes an optional HTML file. Reopen the record to read it and use **Edit details** to revise it. **Cancel** discards the draft. Save before leaving the page.

The editor converts clipboard images, including embedded base64 images and pasted image data URLs, to JPEG at quality 0.75. It keeps the aspect ratio, caps the longer side at 1,600 pixels, leaves smaller dimensions alone and flattens transparency onto white. Images stay inside the HTML. Animated images become a single frame. External image URLs, scripts and unsupported attributes are excluded. Keep the complete UTF-8 file under 8 MiB. Reduce the image count if the save is too large. Anyone with repository access can read these files. Leave credentials and sensitive screenshots out.

A supplement explains an example, exception or workflow. The approved rule and its assertions still govern. Readers see permitted live documents. Locked or protected rules are read-only here. A stale save returns 409. Copy the draft, reload and reconcile the latest text. The write leaves record versions, rule approvals and captures unchanged. Review and commit the HTML with the relevant guide changes. Historical captures, previews and the published catalog exclude live supplements.

**Example layout after a 1.7 refresh** under `contexture/products/billing/`

```text
features/checkout.json
features/checkout/feature.json
features/checkout/checkout_extended.html
features/checkout/business-rules/receipt.json
business-rules/receipt.json
business-rules/receipt_extended.html
```

Open the folder’s `feature.json` or a nested rule link. Each generated link shows a title, stable ID, relative `record` path and relative `detail` path. For a coded key the link name leads with the business title, for example `verify-the-reservation--d1.json`. The detail target exists only after a save. The record path leads to the authored JSON or the product’s generated reference. A rule shared by two features appears under both and has one authoritative file and one supplement. Unassigned rules appear under `features/unassigned.rules/business-rules/`. Update the source relationships and refresh to move links. If refresh reports an edited link, review and preserve any local changes in the source record, then restore the generated file and retry. Never edit generated links to change a rule.

Verify in the software checkout with `node --test --test-name-pattern="live detail|detail editor" tests/json-workspace.test.mjs` after building the CLI and portal. Set `CONTEXTURE_PLAYWRIGHT_MODULE` to the Playwright module path and `CONTEXTURE_CHROMIUM` to a Chrome executable for the browser case.

### Investigation tools

Use a matching JSON service and portal build. One registered workspace opens its **Product map**. With several products, pick one under **Choose a product**. The desktop launcher also accepts `CONTEXTURE_PRODUCT` to select one registered product by key. Tool links require all three scope keys. For example, the disposable fixture uses `#atlas?repo=sample&worktree=local&product=commerce&section=operations&id=operation%3Arefund&path=held&step=3`, which opens the refund operation's Implementation part on the held branch. Replace the keys with those from `GET /api/v1/workspaces`. Preview and customer sessions cannot use the tools. Historical snapshots open record pages without the live parts. Installing the Codex plugin alone does not upgrade a running portal.

- **Implementation** on operations and features shows the decision, implementation and test outcomes separately. Select a path, open a step and inspect its evidence, source freshness and other uses. Switch between map, list and Mermaid. When a reviewed boundary identifies a specific rule version and current implementation line, **View impact** compares the authored operators for a chosen actor and proposed limit. It cannot simulate a live job or change policy. A static path cannot establish that a worker ran. Use Escape to return. Keep diagram and excerpt downloads private.
- **Mermaid** draws the selected path in the browser using the portal colors. Select a flowchart box to open the step’s evidence. Choose **View sequence** to see messages in order. Use **Fit** to see the whole path, then zoom in to read longer labels. If rendering fails, open **Text steps** or **Mermaid source** to inspect the same branch.
- **Search everything** opens with `/`, Ctrl+K or ⌘K on every page, including tool pages. Search by key, phrase, endpoint or filename. On the filter pages, filter by actor, area, risk or component. Inspect a shared component to compare what each caller expects. Lists return up to 12 results at a time. Refresh if the snapshot changed while paging. Search terms can appear in links. Pins and a saved view are encrypted locally for this browser, credential and scope. Clear them under **Pinned** before retiring the profile.
- **Record studio** lets an owner create and review features, business and architecture rules, decisions, to-dos, enhancements, notes, agent skills and operating rules, tests, guides and recurring job definitions. Use a new stable key, link the scope and provide a reason. Review the before and after values and dependencies. Confirm within 15 minutes or review again. Rebase a concurrent change before confirming. Deferral and rejection retain the review privately. Retire records or delete drafts, then use **Archived** and history to restore a successor. A skill record describes a source file. It never edits the installed skill. Saving a job definition never schedules it.
- **Run evidence** (under **Tests**) separates written criteria from mapped assertions and observations. A failure on one outcome leaves an untested outcome unchecked. Map each criterion to its specific linked rule, source range and assertion. Future observations and superseded definitions cannot establish a current pass. Inspect the individual revision, level, evidence key and last failure before making a claim. **Published guides** supports ordered blocks and linked records for different audiences. Review a new edition before replacing approved wording. Customer publication requires a separate explicit owner action, reviewed public fields and evidence. An approved edition pins its reviewed linked summaries, outcomes and digests. A draft can coexist with that edition. Recheck changed sources, references, failing evidence or withdrawal before fresh review. The public filter catches recognizable identifiers and filenames. Review free text for sensitive information before publishing.
- **Reported discrepancies** accepts a fixed observation from an authorized reporter. Inspect the proposed attachments and placement before submission. The owner can hold, reject, reopen or confirm the exact investigation scope. **Propose new wording** opens a separate Studio review tied to the case and rule versions. A decision journals its review digest and returns to the case. Reconfirm scope after a policy change. To follow up, attach to the selected open case and version. A recurrence after closure starts a new case linked to the predecessor. Reopening or rollback changes the evidence required for acceptance. A current intent permits a proposed diff. A human can also enter one manually. Review its paths and evidence, retain the accumulated regression checks across revisions, replay each required outcome, collect distinct engineering and QA reviews and obtain owner handoff. Record merge, merged run and deployment independently. The original reporting credential checks the deployed revision at the original placement. Only then can the owner accept and close eligible Studio work. Review conflicts and linked guides and notes explicitly. Rollback reopens the case and eligible unchanged work. Release references appear in search, detail and current task briefs. They do not replace individual criterion evidence. Support copy is a draft.

The host tracks `contexture/1` records in Git. The Studio schema uses string fields including `Studio schema` set to `1`, `Lifecycle`, `Scope`, `Blocks` and `Criteria`. Use Studio for all changes to Studio-managed records. Restoring a version requires valid fields and the reviewed reference snapshots. Mark a record's `Access` or `Source access` as `owner` to restrict the record in internal readers. Keep secrets out of the repository and all linked summaries. A reading perspective grants no additional access.

Keep the product's private state directory and immutable captures with the corresponding Git revision in a protected backup. Private state holds restoration data, review and publication decisions, run evidence, incidents, task text, results and receipts. Restrict filesystem access to the operator. Stop the writer before copying or restoring a matched pair. On interrupted writes let the journal recover, then re-read the record and decision before retrying. For a rollback preserve the current files and restore the matched backup in isolation before switching writers. Do not remove records or overwrite a newer decision with an old capture.

### Run an agent task

Task execution is off by default. An operator enables approved combinations on the **service process** for one exact `repo/worktree/product`. The owner then chooses a provider, transport, model and effort for each task. The browser receives only available profiles. Access keys stay on the service. The usual agent and customer credentials cannot administer or read this queue.

For a native service, set the environment before starting it. The following example uses placeholder model IDs. Substitute models and effort settings supported by the configured accounts. Remove any unwanted profiles. Only use trusted absolute executable paths. A CLI needs a signed-in account under the service user. An API profile needs Node 22 and the corresponding secret supplied by the local secret manager.

```sh
export CONTEXTURE_TASK_SCOPE='sample/local/commerce'
export CONTEXTURE_TASK_PROFILES='[
  {"provider":"codex","transport":"cli","model":"CODEX_MODEL_ID","effort":"high"},
  {"provider":"claude","transport":"api","model":"CLAUDE_MODEL_ID","effort":"medium"}
]'
export CONTEXTURE_CODEX_BIN="$(command -v codex)"
export CONTEXTURE_NODE="$(command -v node)"
# This example also needs CONTEXTURE_ANTHROPIC_API_KEY in the service environment.
```

Use `CONTEXTURE_CLAUDE_BIN` for the Claude CLI. For Codex with `transport` set to `api`, provide `CONTEXTURE_OPENAI_API_KEY` for the OpenAI Responses API. The Claude API uses Anthropic Messages. The allowlist accepts up to 64 profiles, with effort `low`, `medium`, `high`, `xhigh` or, for Claude, `max`. Availability checks configuration only. Consult the chosen model's capabilities before sending work. The CLI runs in a temporary directory with a restricted environment and tool restrictions. A trusted CLI still has its account's local privileges. Use an isolated service account. The API adapter uses fixed HTTPS destinations and accepts completed text responses. See the [Codex CLI options](https://developers.openai.com/codex/cli/reference/), [OpenAI Responses API](https://developers.openai.com/api/reference/resources/responses/methods/create), [Claude Messages API](https://platform.claude.com/docs/en/api/messages/create) and [Claude effort settings](https://platform.claude.com/docs/en/build-with-claude/effort).

For Docker use API profiles. The service image supplies Node. The Compose service passes through the two task settings, optional API keys and receipt settings from the launcher environment. Keep secrets out of Compose files, Git, shell history and screenshots. Treat container inspection and resolved configuration as privileged. The image has no host CLI login. Restart the selected service after changing configuration. Check **Agent tasks** as owner. If no profile appears, verify the exact worktree key, JSON syntax, executable paths and required key. Never paste a key into a task.

1. Choose **Run once** for a free-form task or start from a record. Select **Understand behavior**, **Investigate a failure** or **Plan a change**. Inspect the current brief, references, excluded inputs, omissions and estimated token count. A case requires a current owner-confirmed plan. Keep personal information, credentials and sensitive business data out of every request. Review free text even after filtering.
2. Enter the request, select one allowed combination, confirm transfer and choose **Run in background**. Closing the tab leaves work with the running service. Return to inspect the private result, cancel, revise or run again. Use **Propose a candidate** on a case to load a matching draft into the editor. No result can apply a patch, approve a rule, merge, deploy, publish or send a message.
3. Choose **On record change** to select one or more of `agent-skill`, `agent-rule`, `architecture-rule`, `business-rule`, `feature` and `decision`. Select added, edited or deleted events. Retirement counts as deletion. By default the provider gets your instruction, objective, event, record IDs, versions and counts. **Include the full brief for future changes** also permits future summaries, evidence and workspace details without a separate review. Only enable it for approved content. Restricted targets are skipped.
4. There is one automation per configured workspace. A confirmed owner change and its queued request share the same journal. Previews, restores, imports, indexing and Git edits outside the service do not run agents. This includes changes to a raw SKILL.md. Replacing or disabling the automation cancels its pending automatic work. Cancel manual work separately. Cancellation stops local processing. A submitted request can still incur provider charges.

The service runs one task at a time, allows 12 pending tasks and retains the latest 100 attempts and 512 request keys. A full queue rejects a manual request and counts skipped automatic changes. Queued tasks expire after 15 minutes. The worker bounds the brief to 24 KiB, response to 32 KiB and execution to three minutes. Scope, profile, evidence and intent are checked again before using results. On drift refresh the brief and authorize a new request. Interrupted work is never automatically resubmitted on restart. To turn off execution disable the automation, cancel pending tasks, remove the profiles and keys, and restart. Removing settings preserves private history.

When planning a fix from a confirmed case, review the owner-selected file paths, test references, decision IDs, source lines and observed statuses. The incident brief excludes free-form summaries, notes, assertion text, criterion names and report wording. It requests synthetic inputs with isolated effects. State the intended change and counterexample in the reviewed task instruction without including private data. Reference IDs and permitted filenames still cross the provider boundary. Check them before sending. The same restriction applies to a confirmed case lookup from the CLI or MCP. A general record brief can include readable text.

For owner CLI automation, inspect `"$CLI" agent-tasks --root "$APP"` first. Use `--file /private/path/task.json` with a single command like the following example and a fresh key for each distinct request. Retry a lost response with the identical key and body. Provide a current `target` and matching `digest` inside `request` for a bound task. Use `case_id` only with a matching plan. Keys use 8–100 letters, digits or dashes.

```json
{"action":"add","key":"example-request-0001","request":{"objective":"plan","instruction":"Suggest regression checks for rounding at a threshold.","profile":{"provider":"codex","transport":"cli","model":"CODEX_MODEL_ID","effort":"high"}}}
```

For `subscribe`, omit target and digest, add the current board `version`, `kinds` and `events` arrays and an optional boolean `include_brief` to the command. Use `disable` with the current version or `cancel` with a job `id`. Every command needs a key. Verify results in the queue. MCP remains read-only.

### Indexing and external evidence

Backend trace credit depends on the current operation and matching source and assertion digests. Review stale, conflicting or missing references in the owner session. Agent readers can see counts without private provider details.

**Indexing** shows counts by layer, unfinished or expired work, source reconciliation, desired recurring jobs, provider observations and recent runs. A scanned file proves no behavior. New tracing claims expire in 60 minutes. Use `--minutes` from 1 through 1440 on claim or renew. While still active, run `node "$MAINT/trace.mjs" renew --root "$APP" --product fd-maintain --id "$ID" --claim "$CLAIM" --minutes 60`. An expired item needs a new claim and source check. The old token cannot submit. Every active claim must have a valid deadline.

For scoped API tests, set `CONTEXTURE_CASE_SCOPE=repo/worktree/product` to one registered workspace. Set `CONTEXTURE_READER_TOKEN` for read-only access and `CONTEXTURE_REPORTER_TOKEN` to also permit reports, observations, comments and verification or reopening of the account’s own reports. Supply the selected credential as a Bearer header on each API request. The local browser always opens as owner. These optional accounts see only that workspace. Neither can edit Studio, fetch agent briefs, access task output, propose a fix or approve work. They can read internal records and drafts in scope. Use the separate customer credential for published content. Without the optional tokens those accounts are disabled.

Set the values in the service environment before starting the native service or recreating its Compose container. Keep credentials outside the repository. Missing scope for a reader or reporter, a malformed scope or any reused credential across the nine roles prevents startup. Correct the configuration and restart. Verify `GET /api/v1/workspaces` returns the expected role and one product for each restricted account. Reading another product returns 404 and a Studio write returns 403. Keep the original reporting credential available through verification. A new token cannot verify a previous token’s reports. Plan rotation with outstanding work in mind.

An external system may submit receipts to one exact `CONTEXTURE_CASE_SCOPE=repo/worktree/product`. Supply independent, random 32–128 character URL-safe service credentials for each enabled role. `CONTEXTURE_RUNNER_TOKEN` permits Studio observations, job sync and run receipts, candidate and merged runs. `CONTEXTURE_ENGINEERING_TOKEN` and `CONTEXTURE_QA_TOKEN` identify distinct reviewers. `CONTEXTURE_RELEASE_TOKEN` records merge, deployment or rollback evidence. Rotation can invalidate pending reviews. Set `CONTEXTURE_CASE_REPORTING=off` to stop new reports. A trusted observer must enforce isolation and verify the underlying artifacts. The service never launches CI, changes a scheduler or deploys. Local role credentials cannot distinguish people sharing an account.

Use **Reported discrepancies** to read the owner, affected actors, open questions and evidence. From an investigation open the linked feature, bug or criterion and use its case link to return. Compare two saved proposals for the exact paths, visible callers, intended result and regressions. An owner can revise scope before review. Superseded proposals cannot inherit approval. An accepted build marks the linked Studio work done. A rollback reopens it and changes the release status in search, case summaries, caller views and agent guidance. Authored guides and notes remain under review. The release receipt cannot substitute for a new Studio observation or republish an article.

For a **Recurring job** in Studio record the desired schedule, time zone, enabled preference and optional provider and external ID pair. Post a scoped runner observation like the following to `/context/indexing/observations`. Use an actual job version, past timestamp and opaque evidence key. An identical retry returns the same receipt. Conflicting occurrences and changed bindings require review. Sync accepts `matched`, `drift` or `unavailable`. A `run` accepts `succeeded`, `failed`, `paused` or `pending`. Indexing shows up to 50 definitions and 12 recent runs each. A later version marks earlier observations stale.

```json
{"job":"job:nightly","version":1,"provider":"example","external_id":"nightly01","occurrence":"sync-01","observed_at":"2026-12-01T12:00:00Z","evidence":"proof-01","kind":"sync","status":"matched"}
```

See the software checkout's `docs/explorer-delivery.md`, `docs/studio-delivery.md` and `docs/cases-delivery.md` for request formats, role boundaries, recovery and repeatable examples. For adoption, use `node tools/pilot.mjs --plan /private/path/input.json` from that checkout with a normalized, authorized snapshot. Save the output privately, complete the evidence described in `docs/pilot.md`, then use `node tools/pilot.mjs --check /private/path/pilot.json`. Fixture mode always leaves adoption open. Exit 2 means invalid input, 1 means incomplete proof and 0 means ready for independent human review. No command changes the workbook or switches authority.

### Demonstration only · Contexture product workspaces

The standalone example in `design/atlas/` contains two fictional products. Northstar demonstrates commerce workflows and an embedded app. The FD Maintain example models navigation across 15 areas, 300 features and 3,300 rules. It uses synthetic templates with a detailed scheduling example. It includes no host records, spreadsheet import or performance measurements. From the **Contexture software checkout** with Node 22.14+ and the dependencies from `npm ci --prefix web` installed, run `node design/atlas/build.mjs`. Open `target/contexture-atlas/index.html` directly in a browser. The bundle works offline. For local links run `node design/atlas/preview.mjs` and open `http://127.0.0.1:24794/`. If that port is busy, set `CONTEXTURE_DEMO_PORT` to a free port. Stop the preview with Ctrl+C.

- Open **Issue a refund → View impact**. Compare the approved limit, implementation and a proposed $750 limit. The code holds exactly $500 for a support agent. The decision allows it. Follow either affected operation or draft a proposal.
- Select **Open in app**. Hover a field and select its upper-right icon, or focus the amount and press Alt+Shift+C. Follow **Call path**, **Usage** and **Tests** in the blade. Compare $499.99 with $500. At the disputed amount, focus the amount field to see the warning marker. Switch to **Backend** and send a mock request. Expect a receipt job for the first amount and an approval task for the second. A manager can settle either amount.
- Try **Search everything** with `refnud`, a support agent and the refund endpoint. In **Agent memory**, change the task to compare guidance, edit the sample note or export JSON. **Design research** links the design choices to their sources.
- Switch products or visit [Feature explorer](http://127.0.0.1:24794/index.html#fd). Filter by business area, role, component or test risk. Save a view, pin a feature or search for `SV-011` and press Enter. Follow **Shared code → NotificationPolicy** to compare scheduling and billing. Filter by expectation or choose **Needs attention**. **Review inbox** puts the owner’s rule, implementation and test run side by side. Under **Indexing**, the progress bars count rules with assertions, including failed or stale results.
- Open **Schedule a service visit**. Change the role menu to see a developer, QA, stakeholder or agent view of that feature. In **Agent memory**, compare a focused investigation and an expanded change plan. The token estimate uses four characters per token. Actual counts vary by model. **Implementation** and Northstar’s **Mermaid** view render call sequences from the synthetic paths. Inspect, copy or download the Mermaid source. The text source is available if diagram rendering fails. **Tests → No site contact available** compares expectations, the exact assertions and the recorded result. Previously run criteria become stale when edited. Approval describes intent. The separate evidence label reflects tests linked to the rule. No test runner is invoked.
- Under **Investigation**, compare the current missing-contact behavior, a fix in the visit worker and a change to the shared notification policy. The shared alternative links to a payment receipt workflow that needs the billing recipient. **Copy brief** includes the scenario, selected option, references and checks for a future release. Only the current sample build has recorded results.
- Use **New record** to create a rule, decision, immediate to-do, enhancement, agent note, document or test. Select a product or area when an entry applies beyond one feature. Rules and tests belong to a feature. Add up to seven notes per scope. Promote an enhancement to a linked to-do. Editing or deleting a rule or decision requires a reason. Removing a test with a recorded run also requires a reason. **Change history** includes labeled sample revisions and local changes, compares fields and restores earlier versions. Deletion preserves history and references.
- In **Documents**, choose a guide and select **Edit**. Add headings, paragraphs, checklists, linked rules and test cases, code or a feature’s Mermaid diagram. Reorder sections and switch between **Preview** and **Write**. Stakeholder, developer and QA audiences are simulated views. Linked failures appear in the reader. Edited published documents default to review. Publishing requires a reason and updates only the local record.

Edit `design/atlas/workspace.json` for Northstar, `scale.json` for areas and shared code, `library.json` for authored records and `research.json` for the research in the same directory. Rebuild to update the offline file and running preview. Reload the browser to read the new bundle. These fixtures are specific to the prototype. Every bundled record is readable by anyone with the file. Use fictional data only. Changes stay in browser storage when available. **Settings → Reset demo changes** restores the defaults. The setup, queue, AI answers, source excerpts, roles, reviews, tests and releases are simulations. The example makes no calls to the product, agent providers, payment services or host repository.

Run `node --test design/atlas/model.test.mjs` to verify references, counts, inherited entries and changed evidence. For a focused browser check, build first and run `node design/atlas/smoke.mjs` with `CONTEXTURE_PLAYWRIGHT_MODULE` pointing to Playwright's module entry point. The check uses headless Chrome by default. Set `CONTEXTURE_CHROMIUM` to an alternate Chromium executable if needed. It checks both branches, review, control selection, search, memory, saved filters, shared code, role changes, diagrams, document editing and restore, test evidence, offline use and desktop and phone layouts.

#### FD Maintain walkthrough · fictional incident FD-218

Start at [the visit confirmation in the embedded blade](http://127.0.0.1:24794/index.html#visit) or select **Visit walkthrough** in the FD Maintain sidebar. To make a standalone file that opens directly on the visit, run `node design/atlas/build.mjs target/contexture-atlas/FD-Maintain.html visit`. The case, actors, patch excerpts and test scenarios come from `design/atlas/workflow.json`. Use only fictional data.

1. Inspect the marker on **Visit confirmation sent**, look at **Call path** and use **Report & investigate**. This links the delivery to an existing bug. The support reply can be copied for review. It is never sent.
2. Pause for clarification or keep the existing rule as the simulated owner. Inspect the scoped agent input and generate the proposal. **Try a revision change** expires the candidate and technical approvals. Refresh the brief and generate again.
3. Open the test replay. The shared policy experiment fails the warning and payment receipt checks. Restore the worker fix to continue. Requesting another check at review adds a duplicate-event case and requires a new patch, replay and approvals.
4. Approve the code and accept the evidence separately. **Merge & release demo** projects the simulated merged results onto linked records, the workflow diagram, work item, guide and agent note. The original rule and failed run remain available in history. The provider timeout gap stays open. Choose **Verify in FD Maintain**, leave the site contact missing and save the visit. Expect a scheduled visit with a follow-up warning and no outgoing email.
5. **Restart** on the case clears its simulated release, runs and approvals. Existing manual edits take precedence over release updates and persist through restart. If browser storage is unavailable the session ends on reload. Each role is a simulated perspective. No real agent, repository, deployment, test runner, permission check or email service is involved.

Run `node --test design/atlas/cycle.test.mjs` and `node design/atlas/workflow-smoke.mjs` after building, with the same browser environment as above. The browser check exercises both proposals, stale input, change requests, approvals, release, verification and reset. To make the read-only guided tour, create an empty directory for synthetic captures, set `CONTEXTURE_CAPTURE_DIR` to that directory when running the browser check, then run `node design/atlas/tour.mjs "$CONTEXTURE_CAPTURE_DIR" target/contexture-atlas/FD-Maintain-tour.html`. The resulting HTML contains all 13 screens and supports playback and keyboard navigation. Open it directly. Its interactive demo link uses the local preview on port 24794.

#### Saved design and phase handoff

Open `design/atlas/snapshot/index.html` in the **software checkout** for the searchable offline screen gallery. Use the phase selector with `contexture_redesign.md`. The two standalone demos open on Northstar or the FD Maintain visit. `FD-Maintain-tour.html` plays the incident offline. `Design-review.html` preserves the earlier design critique. The gallery and their demo links need the adjacent files. For an editor, follow the listed actions from the starting view. For case captures, begin at the visit and follow the tour. The generated `records.json` expands the initial catalog, `FD-218.json` lists the simulated transitions, changes and untouched evidence, and `inventory.json` records screens and SHA-256 hashes. None is a supported host import.

Run `node design/atlas/phase.mjs P01` from the software checkout to print the current brief for a phase from P01 through P12. Add `--json` for structured checks, dependencies, screen paths and the most recent matching handoff. The helper reads the roadmap and saved inventory. It makes no changes. Invalid phase IDs print usage and exit with a failure. Review the actual implementation before acting on a ledger status.

To intentionally refresh the saved reference, review the changed source and use a clean, isolated browser with the Playwright settings above. From the software checkout run these commands. They overwrite the saved demo files and captures, leaving the historical critique alone.

```sh
A=design/atlas
S="$A/snapshot"
node "$A/build.mjs" "$S/Contexture.html"
node "$A/build.mjs" "$S/FD-Maintain.html" visit
node "$A/capture.mjs" "$S/Contexture.html" "$S/screens"
CONTEXTURE_CAPTURE_DIR="$S/screens" node "$A/workflow-smoke.mjs" "$S/FD-Maintain.html"
node "$A/tour.mjs" "$S/screens" "$S/FD-Maintain-tour.html" --offline
node "$A/archive.mjs"
node --test "$A/model.test.mjs" "$A/cycle.test.mjs" "$A/archive.test.mjs"
```

Use `node design/atlas/smoke.mjs design/atlas/snapshot/Contexture.html` to exercise the broader UI. A missing image, changed hash or wrong case outcome should fail validation. Inspect the changed source and render before accepting new hashes. Re-run a single capture by appending its ID from `screens.json` to the capture command. The tour uses `tour.json` and the full workflow check. The two templates are build inputs. Keep real credentials, product records and browser state out of the saved files. The roadmap, mock UI and future contracts do not add a live endpoint, background job, release gate or new permission to this build.

### View and manage agent memory

Open the authenticated Contexture portal for a client product. Choose **Agent memory** in the sidebar or **AI & source data → Manage agent memory** on an individual record. Search by name, ID or note. Under **Memory JSON** switch between **Agent brief**, the scoped response from `POST /context/lookup` with `brief: true`, and **Full product guide record**, which includes the fields, source, links and saved history. Copy the selected JSON or filter to records with agent notes. Existing records are readable even if they have no separate note. The editor supports notes on features, operations, screens, business rules, architecture rules, notes and start records. It does not read private assistant transcripts or a user’s global Codex memories.

Select **Add memory**, **Edit memory** or **Clear memory**, give the reason and review the diff. The form changes only `fields["Agent context"]` in the selected host JSON record. A local owner saves eligible changes. Agent changes and business-rule edits go through **Review changes**. Reload after a version conflict. A historical capture stays read-only. **Memory history** lets the owner restore a prior value through a fresh edit. Clearing removes it from the current brief. History, prior captures and any Git copies remain. Do not store passwords, personal data or private conversations. Anyone with access to the repository can read committed memory.

Verify with `"$CLI" context --root "$APP" --id feature:appointment-confirmation --brief` or the scoped MCP `get_product_context` lookup. The returned `agent_context` is separate from the reader outcome and becomes null when cleared. The agent brief includes scope, revision and related context. The full record shows version, source and links. The existing versioned edit and proposal APIs use the field name `Agent context`. Memory does not authorize an action, modify source quotations or become a startup instruction. Local reader previews omit memory and its edit history. The customer projection serves only separately approved customer wording.

### Structured portal search

In **Business operations** or **Search**, choose functional area, audience, role, feature, endpoint and screen. Combine fields to require all selected values. The filter button beside **Search everything** opens the same selectors. Choose **Show results** with or without text. Sort by relevance, title in either direction or functional area. **Reset** clears selectors and sort while keeping the query. Browser Back and bookmarked links retain the criteria within the workspace. Switching workspaces clears selections. The catalog keeps existing `domain` links. Other selectors use `by-role`, `by-feature` and corresponding field names in the URL fragment.

Text search tolerates a single insertion, deletion, substitution or adjacent transposition in words of four or more characters in titles and structured labels. Selectors use exact IDs or values. Missing metadata appears as **Unspecified**. In the Contoso Air demonstration try `flgiht`, **Flight planning**, **Traveler** and the flight search endpoint. Only the search operation should remain in Operations. The comparison operation shares a screen but has no such endpoint link.

For a catalog publication via POST at the scoped `/catalog`, node metadata accepts a `domain` string plus optional `audiences` and `roles` arrays of up to 64 nonempty labels each, maximum 100 characters per label. GET returns these with the catalog. For example, the demo search operation has `"audiences":["Customers"],"roles":["Traveler"]`. Use typed edges and entry step node references to link features, screens and endpoints. A linked feature can supply additional endpoints, audiences and roles. Generic related-to edges and calls from unrelated actions on a shared screen do not establish applicability. The private product guide uses record links and string fields `Business area`, `Audience`, `Roles` and `Endpoints`, with one value per line. The agent checks these against the product. Updating the sample file does not modify previously saved publications. The portal applies filters locally to the loaded scope. No extra permission or runtime monitoring is involved.

### Optional host integration

Choose **Enable** during plugin setup to have the agent analyze each product, document placements, add development markers and wire the host build. The skill resumes incomplete integration during **Document product**. Setup permission and a completed install are separate. A normal rebuild only delivers tools. The terminal hosting wizard alone does not opt in.

For troubleshooting, the installed skill runs these commands from the host Git root after explicit opt-in. This demonstration assumes a registered product named bookings, a local app on port 5014 and an installed plugin at the indicated path. Substitute actual values. Use a private temporary folder outside Git for the report.

```sh
INSPECT="$BUNDLE/plugins/contexture/skills/setup/scripts/inspector.mjs"
REPORT_DIR="$(mktemp -d)"
node "$INSPECT" prepare
node "$INSPECT" analyze --product bookings > "$REPORT_DIR/analysis.json"
node "$INSPECT" install --product bookings --origin http://localhost:5014 --portal http://127.0.0.1:4780
```

The first prepare uses npm ci with locked dependencies and lifecycle scripts disabled. Subsequent runs reuse the platform and lock-specific cache under `$XDG_CACHE_HOME/contexture/analysis` or `~/.cache/contexture/analysis`. No parser packages enter the app build. The analyzer reads the eligible working tree with ast-grep syntax parsers for C#, Java, Rust, Python, JS/Node, TS, JSX/React and HTML-like templates including Razor. The report lists element locations, proposed keys, unmarked counts, shared component and partial references, handlers, calls, endpoint candidates, callers, test references, current trace evidence and gaps. In Razor files it blanks C# expressions and comments before parsing, lists visible fields written with `Html.*For` helpers and reports a computed `data-ctx-placement` as a gap. Check names, overloads, computed routes, embedded template code and test assertions manually. Use project tooling when a parser or network is unavailable. Report unresolved cases. Never serve the report or describe the static path as an observed server call.

Installation creates `contexture/inspector/bookings/` with a private npm package pinned to the Contexture release, `build.mjs`, `inspector.json`, `contexture.css`, JS and SVG. It refuses to overwrite an existing integration. The development build creates every page overview, tab and page rule list from the product guide, so an empty `routes` already gives a useful blade. The agent uses `inspector.json` only to add control details with the map shape below, adds the corresponding DOM markers and edits the actual development build. The same `component` on entries at different route and placement pairs derives **Also used in** with each entry’s optional `location` label. Keep rules and tests scoped to their placement. The build prints how many pages are mapped, undescribed or without rules, and lists hand-written routes that match no page. Two routes that match the same address equally stop the build. For one tab of a page, add its query value, such as `/orders/:id??view=refunds`.

- **Connect the application once, never page by page.** `inspector.mjs embed --product bookings --check` finds every application with pages in the product roots and says which ones aren't connected. It changes nothing. Every page gets the inspector through that one connection, including sign-in, public, print and error pages and pages written later. Printing hides it.
- **Nothing ships to production.** The host's own build leaves the inspector out. No script, tag, loader or route of it is in the production output, whatever the stack or hosting. The switch is off unless the local development build turns it on. `inspector.mjs verify --release FOLDER` reads the production output, compiled and compressed files included, and fails if any trace is there. `verify --page ADDRESS` confirms a development page has the script exactly once.
- **ASP.NET Core:** `inspector.mjs embed --product bookings --into FOLDER` writes `ContextureEmbedding.cs` into a source folder you choose. The file compiles to nothing unless the build defines `CONTEXTURE_INSPECTOR`, so define it under a build property that is off for release. Inside the same `#if`, call `app.UseContexture(directory)` as the first middleware, only where developers run the application. It serves the files and adds the script to full pages. Fragments, downloads, compressed and sandboxed responses stay as they are. Pass `skip` to leave out single requests, such as a page saved for offline use. Later runs refresh the file and stop if the host edited it.
- **Vite:** append `contexture()` from the host's `build.mjs` to plugins. **Express and other Node servers:** in development only, load `build.mjs` with a dynamic import and mount its named `middleware` before every other middleware. If the map can't be built, pages load without the inspector and the server logs the reason once.
- **Other servers:** run `node contexture/inspector/bookings/build.mjs --development` in a local development build target. Mount only the returned `mount` directory at `/__contexture` on loopback and add the returned `src` in the one place every page passes through, under a condition the production build removes. A disabled result means omit both. Each run, including a disabled one, removes the generated files of other releases from `dev/`, so an upgrade or opt-out never leaves an old script or map being served. The generated `dev/` directory is ignored. Exclude inspector sources, generated files and loader from normal publish outputs.
- Guard on the environment that runs only on a developer's machine. Where the host also deploys a site named Development, ASP.NET Core `IsDevelopment()` would publish the inspector, so use the host's local-only environment name instead.
- The host controls `enabled`, allowed `origins`, `portal`, `routeSource`, `routeCase`, routes, CSS and the build hook. Route matching is case-sensitive by default. Set `"routeCase": "insensitive"` when the server ignores case, as ASP.NET Core does. A route may end in an optional parameter such as `/orders/details/:id?`. Edit `contexture.css` for the inspector shadow root. Ordinary unlayered rules override the built-in `contexture-defaults` cascade layer. Disable via `enabled: false` or `CONTEXTURE_INSPECTOR=0`, then rebuild or restart the development server. Production mode also disables generation. Skipping at a later interview leaves existing host files alone. Upgrades compare the host files with known release checksums before replacing them. A change to the local plugin digest alone leaves a current inspector in place.
- Verify the script, stylesheet, map and icon come from the same release directory under `/__contexture/<package-version>/`. Hover a container to see its upper-right icon. Small controls put the icon just outside the action. Navigation rows with room on the right place it beside the link. The component icon and violet outline share the selected element’s stacking context and effective `z-index`. A modal or backdrop that covers the element covers its hint too. Open a modal while hovering a control behind it, then inspect a control inside the modal. Only the drawer you open uses a top-layer popover. It suppresses its own toggle events. Inside a native `<dialog>`, Escape closes the drawer first. Test a shared control on two routes, keyboard access, normal clicks and the disabled and production builds. If absent, check origins, route specificity, markers and development guards. Report unmapped actions and unverified evidence separately.

On every page with a loaded inspector, the floating **Contexture** icon opens the page overview and a list of visible mapped components. The guide normally supplies the screen entry for this overview. Missing or ambiguous mappings show a coverage gap. Map page-wide rules as business-rule entries without a placement. When opened, the overview also lists rules from visible mapped controls, once per rule ID, with the affected controls. Page wording takes precedence. Navigation previews include the destination’s explicit page rules. Individual component drawers remain scoped to that component.

**Automatic hints in development.** On a mapped screen, hover or focus a field, action, heading, section, card, table or tab. Select its floating icon or press Alt+Shift+C. An explicit placement, record marker or anchor takes precedence, including on a containing component. **View or partial** shows rules cited in the matched template and already published for the current screen. This identifies the surrounding view. It cannot establish which individual checks a button runs. **Page context** shows the current page or tab and its related features when there is no more specific match. Missing and ambiguous routes still show a gap from the page icon.

During a product refresh, Contexture indexes literal element IDs, names and custom data attribute names by tag and template in the product’s generated `reference.json`. The development build sends hashed keys and eligible rule IDs with each screen. Field values, raw keys and source paths stay out of these hints. A key repeated across templates on the screen cannot select one. A control can use the nearest enclosing template. Dynamically replaced fragments use the current route, including the selected tab. A partial with no recognizable element may have only page context. Keep explicit placements for control-specific explanations and calculations.

**Verify automatic hints.** An enabled switch proves that the script loaded. Check the page icon for a matching screen, then try an unmarked filter and a nested button after refreshing the results. An older pinned inspector needs the asset upgrade below. Run **Document product** to refresh template evidence and rebuild the development map with `node contexture/inspector/bookings/build.mjs --development` for the bookings demonstration. Reload the page. If only page context appears, check that the template belongs to the screen and cites a rule published on it. No hand-written route or DOM marker is required for these automatic hints.

The control starts expanded at the upper right. With highlighting on, hovering or focusing an inspectable control gives it a violet outline (`#5C58ED`) and a faint matching tint. The overlay leaves clicks with the host app. The 10px light gray number below the **Hover** switch identifies the loaded inspector release. Compare it with the version in the development script URL when checking an upgrade. The switch sits on navy. A cyan track with the knob on the right means highlighting is on. A slate track with the knob on the left means it is off. Click the switch or focus it and press Space to turn component highlighting on or off. Clicking the Contexture icon opens the page overview in either state.

Drag the icon to either side to hide the switch and version. Docking clears the outline and component icon and pauses pointer, focus and Alt+Shift+C hints until the icon is pulled out. Clicking the tab still opens page context. The pause survives reloads when cookies are available. Slide the 22 × 20 pixel icon tab anywhere along that edge, including the corners. The tab keeps its distance from whichever end was closer when you placed it. If the viewport becomes too short, the tab stays in view and returns to its saved distance when there is room. Pull it at least 16 pixels inward to restore the switch without changing the hover setting. With the icon focused, use the arrow keys to move it, dock at either side or move inward to expand. Component buttons move clear of the floating control.

The host cookie `ctx_<repo>_<product>` stores the switch setting and position. The expanded control saves its horizontal and vertical position as fractions of the available space. Older three-part preferences still load expanded. The docked tab saves its side, the nearer end (top or bottom) and the distance in pixels from that end. The cookie lasts one year, is shared across paths and ports on that hostname and contains no page or record data. With cookies blocked, preferences last for the current document. Verify both sides after a reload and a resize, then expand and check the switch and version.

Keep separate placements for child controls, navigation and each metric. Explicit markers win on their node. For existing markup a placement may provide one static `anchor`. Use `id:due-from`, `class:count`, `data:fill-count` (presence of data-fill-count), `term:Balance` (a direct div in a dl with that dt), `heading:Orders` (h1–h4 before an optional “ · ” count), `cell:Total` (td with that data-label) `caption:Scheduled` (an article with a direct span caption) or `action:Show` (exact button or link text). Use stable labels only. Conflicting anchors on one element suppress its picker. Nested matches use the nearest element. Test each sibling after fragment replacement. For path routing, set `"navigation":true` on one page entry per approved destination. Same-origin links without queries or fragments can then show its context without navigating. Use explicit placements for other links. No raw destination or live value is sent to the product guide.

For each derived value, include a label and plain text explanation on its placement in the host’s `inspector.json`. For example, `"calculations":[{"label":"Balance","explanation":"Subtract posted payments from the invoice total. A $50 invoice with $20 posted shows $30."}]`. Use up to 100 characters for each label and 500 for each explanation. Empty or oversized fields fail the build. Explain each metric separately, including scope, cutoff, exceptions and filter effects. Map its governing rules separately. The drawer shows **How this is calculated** above those rules. It displays authored explanations without evaluating formulas or reading live totals. See the [inspector authoring example](plugins/contexture/skills/setup/inspection.md). Rebuild the development assets and verify against a known example.

The development script checks the SHA-256 of the generated map. If a cached script and new map disagree, reload them together. A missing map or unavailable digest check leaves host controls usable. Keyboard focus, touch or hover selects a placement. Alt+Shift+C opens the focused control. Escape returns focus. On a decimal input provide the current role through `data-ctx-actor`. A reviewed entry can include `"boundary":{"actor":"support","cents":50000,"approved":">","implemented":">="}` and `"trace":[{"layer":"Job","step":"Request approval","branch":"yes"}]`. Trace layers are UI, API and Job. Branches are always, yes and no. Compare whole cents with `>` or `>=`. Unknown roles or invalid decimals skip comparison. Inputs stay local. **Report & investigate** links the record, scope and placement to the authenticated inbox. Verify the approved comparison and rebuild the host map when the implementation changes.

### Wizards and conditional decisions

The private analyzer lists `workflows` for repeated step markers, including hidden steps. Follow linked scripts, request suffixes, controller constants, rule references and classified leads to the real methods, workers and assertions. Check overlapping endpoint suffixes and dynamic routes manually. Review every branch, including error handling and partial success. Preserve gaps for unverified calls. A classifier cannot approve policy.

**Demonstration.** A screen entry can name multiple decisions under the same source rule. Stage order follows the array. The overview counts distinct rules and shows the number of decisions separately. Placement drawers inherit only named decisions. Navigation previews and unrelated hidden controls do not import a workflow.

```json
[
  {"kind":"screen","id":"screen:appointment","title":"Book a visit",
   "review":{"paths":["app/Booking/","app/docs/rules/visits.md"],"digest":"replace-after-review"},
   "decisions":[{"key":"capacity","stage":"Choose a time","category":"Eligibility","rule":"BOOK-001",
     "title":"Available times","note":"A full time slot cannot be selected.","placements":["slot"]}]},
  {"kind":"screen","id":"screen:appointment","placement":"slot","anchor":"data:step=time","title":"Visit time"}
]
```

Use Access, Validation, AI, Matching, Choice, Eligibility, Persistence or Recovery. Each unique decision key needs an existing source ID, a stage, a title and an explanation. Include a guide link via an existing business-rule entry when available. Never invent a guide record to get a link. Use explicit placements or a literal attribute such as `data:method=photo`. Missing placements and duplicate keys fail the build.

For each screen watch the relevant source, rule and test paths. A trailing slash includes eligible files added later. The directory reports missing paths and a SHA-256 fingerprint of sorted path and digest pairs. Revisit the claims and tests before copying the current `review.fingerprint` to `review.digest`. The development build strips private paths and digests. The staged handbook check reports drift against the Git index. After changing the map, run the documented local build and check the first step, later steps and individual controls.

Run `node --test tests/rebuild.test.mjs tests/inspector.test.mjs tests/legacy-migration.test.mjs` to check inspector upgrades. The tests use the original `tests/fixtures/inspector-0.14.1/contexture-blade.js` asset so they work without earlier Git history. Keep its bytes unchanged to match the digest in `plugins/contexture/skills/setup/inspector/releases.json`.

**Automatic inspector updates.** An install, update, migration to the bundle’s release or local rebuild checks the existing `contexture/inspector/PRODUCT/inspector.json` for each registered product. A release change refreshes enabled copies even when the guide schema needs no transformation. It leaves missing, disabled and newer copies alone. The upgrade checks all candidates before writing, keeps each product’s settings, routes and embedding code, and uses the packaged builder to regenerate existing static development builds. Old generated assets are removed in place so directory mounts keep working. A teammate who pulls updated package files can run the same install to repair a stale ignored build. Production mode and `CONTEXTURE_INSPECTOR=0` suppress generation.

Reload a development page. The version under **Hover**, the script and map URLs and the inspector’s `package.json` must agree with the release package. For servers that import the adapter in memory, restart the development server to load changed adapter code. The widget reports the assets actually loaded. Changing a guide’s schema marker alone cannot upgrade the widget.

**Repair a single inspector.** For a conflict or a manual refresh, run the installed `skills/setup/scripts/inspector.mjs upgrade --product bookings` from the host. From the software checkout use `CONTEXTURE_HOST_ROOT=/absolute/host CONTEXTURE_PRODUCT=bookings ./contexture.rebuild.sh --inspector-only`, with `--dry-run` to preview. It replaces the script, style, icon, build file and version, and never touches `inspector.json`. If the host edited one of the files it stops and shows the lines that differ. Review them, then repeat with `--accept FILE`, or with `CONTEXTURE_INSPECTOR_ACCEPT=FILE` for the rebuild script. Reload the page after the existing static build refreshes. For a first build, run the development build target. The result's `embedding` says whether the whole application is connected and lists files that still load the script themselves. The build warns when its copy is older than the installed plugin.

### Product guide and inspector

In the portal choose the product and follow an operation to its features and rules. Use search to narrow records. Open **AI & source data** for evidence and code excerpts. Inspect links to find shared handlers and tests. Expand a test to check its level, assertion and known result. Distinguish UI, unit and integration checks, unknown runs, uncovered error states and measured coverage. A count of mapped tests is never a percentage of paths executed. For a feature description, use **Share and manage** and **Edit record**, inspect the proposed edit and save or cancel. Use the review workflow for decisions.

For a manual integration without the build adapter, use the following example. Serve only `tools/contexture-blade.js`, adjacent `tools/contexture.css` and `tools/contexture-inspect.svg`, and a deliberately public, same-origin map from a development-only route. Never expose the bundle, Git tree, full product guide or API credentials. Substitute the actual registered scope and exact allowed origins. Replace `{{inspectorVersion}}` in your development template with the version read from the shipped inspector package during the build. Standalone scripts without a version omit the label. The build adapter fills it automatically.

```html
<script defer src="/dev/contexture-blade.js" data-ctx-style="host" data-ctx-version="{{inspectorVersion}}"
  data-ctx-portal="http://127.0.0.1:4780"
  data-ctx-origins="http://localhost:5014"
  data-ctx-repo="my-suite" data-ctx-worktree="replace-with-registered-key"
  data-ctx-product="bookings" data-ctx-map="/dev/contexture-map.json"></script>
<button data-ctx-placement="confirm">Confirm booking</button>
```

```json
{
  "routes": {
    "/bookings/:id": [
      {"kind":"operation","id":"operation:booking","title":"Review a booking"},
      {"placement":"confirm","component":"booking-actions","location":"Review booking","kind":"feature","id":"feature:booking-confirmation",
       "title":"Confirm a booking","steps":["Check authority","Save","Notify the customer"],
       "coverage":[{"level":"Unit","assertion":"Rejects an expired booking."}],
       "gap":"Notification retries need a test."}
    ]
  }
}
```

Use unplaced entries for the page and the nearest marked element for control-level details. Add explicit entries for applicable rules and tests. Match scheme, host and port exactly and give each path one best route. Use `data-ctx-route-source="hash"` for hash routing, dispatch `contexture:navigate` after custom navigation and call `ContextureBlade.teardown()` on removal. The origin filter limits display. Anyone served the map can read all its contents.

For reviewed comparisons, set `boundary.paths` to a pair of distinct branch keys such as `{"yes":"held","no":"settled"}`. Map test assertions with `coverage[].branch` set to `yes`, `no` or `always`. The inspector shows the matching checks and an explicit link to the record's Implementation part on the implemented path. No raw input or actor appears in the link.

Hover and select the icon, or focus the control and press **Alt + Shift + C**. Escape closes the panel. **Request a change** copies the scoped request for review. **Open in product guide** navigates to the private record.

### Run the Fieldwork monorepo

From the **software checkout** use Docker with BuildKit and Compose v2. This exercise runs the actual plugin in a disposable Git checkout with no host installation. The example contains two web apps, a shared notification package and a generated two-product guide. Model execution is disabled.

```sh
cd "$CTX/examples/monorepo"
docker compose up --build --wait
docker compose logs prepare
docker compose exec -T contexture node /verify.mjs
```

Expect two unchanged products and three paths for each. Open [Dispatch](http://127.0.0.1:24880/dispatch) and save a visit. The site contact is missing. [Billing](http://127.0.0.1:24880/billing) can queue a receipt for its verified contact. Focus either action and press **Alt + Shift + C**. Follow the private record or use the link under the form to open its Implementation part. The [local portal](http://127.0.0.1:24881/) opens directly. The verifier checks that both scoped accounts see Dispatch alone. Both products have a `business-rule:contact` with different wording under `fieldwork/example`.

The Dispatch result includes the worker decision for the synthetic event. Save with a site contact, then select **Repeat event** and expect `duplicate`. The sample remembers the last 1,000 delivered IDs in memory. Focus the result and press **Alt + Shift + C** to trace `sent-confirmation`. The inspector labels the reconstruction separately from any actual send.

Application files and plugin mounts are read-only. Named volumes retain the example product guide, private decisions and random keys across `docker compose down`. Use `docker compose down --volumes` only to discard this sample's edits, history and tokens. For a port conflict set `FIELDWORK_PORT` and `FIELDWORK_APP_PORT` before startup. Inspect `docker compose logs prepare contexture app` for a failed build or refresh. Without Docker, use `node scripts/prepare.mjs` and `node --test apps/*/Features/*/tests/*.test.mjs` from the same directory. See `examples/monorepo/README.md` in the software checkout for regeneration and source review.


### Verify the redesign with Fieldwork

Use a local Docker daemon with Compose v2 and BuildKit, Git, `diff`, Python 3.9+, Node 22.14+, Chrome and Playwright. Set `CONTEXTURE_PLAYWRIGHT_MODULE` to an absolute Playwright module path when needed. From the software checkout run

```sh
node examples/monorepo/scripts/pilot.mjs
```

Expect progress on standard error and a JSON summary on standard output. The driver creates nine separate credentials for synthetic owner, reader, reporter, agent, customer, runner, engineering, QA and release accounts in a unique Compose project. It reconciles an independent sample workbook, checks 20 searches in two products and exercises 14 owner and reader journeys. It backs up the sample, restores it to empty volumes and opens all saved reader links. It then injects a worker fault into a separate copy, restores the incident journal, tests a failed merge, deploys the checked sample fix, verifies it through the original reporter account and rolls it back. Expect `workflowRestore.restoredReaderLinks` to equal 14, `reporterVerifiedInBrowser` to be true and the final case to be reopened. Replay runs without networking in a read-only container. No external model, email, host installation, Git commit or production deployment is involved. An assertion failure stops verification. Check Docker availability, free loopback ports, the Chrome installation and the failing stage. A normal exit removes the temporary volumes. See `docs/fieldwork-pilot.md` in the software checkout for interrupted runs and evidence boundaries.

For the focused workflow and recorded CLI checks, build the native service and portal in the software checkout. The following commands use disposable state and never invoke an external model.

```sh
npm run build --prefix web
cargo build --release --locked
export CONTEXTURE_TEST_BIN="$PWD/target/release/contexture"
node --test tests/fieldwork-workflows.mjs tests/fieldwork-models.test.mjs
node examples/monorepo/scripts/pilot-models.mjs --verify
```

The last command checks the exact prompts and answers for six recorded Fieldwork tasks. A mismatch means the current task, source, prompt or scorer needs review. For an optional **live CLI comparison**, run the following only with authorized signed-in accounts. The native worker sends synthetic task data to the selected providers. These requests use quota and may incur charges. No API keys or host product data are required.

```sh
export CONTEXTURE_CLAUDE_BIN="$(command -v claude)"
export CONTEXTURE_CODEX_BIN="$(command -v codex)"
export FIELDWORK_CLAUDE_MODEL=sonnet
export FIELDWORK_CODEX_MODEL=gpt-6.3-astra
node examples/monorepo/scripts/pilot-models.mjs --live
```

Select working absolute CLI paths and models available to the accounts. Append `claude` or `codex` to run only that provider. Each performs three medium-effort background requests with no retrieval, the bounded brief and two complete authorized records. The observer records time, token counts, reported cost, prompt and answer digests and guard checks. A missing cost or absent candidate stays unmeasured. Model output is never executed. Check CLI login, model availability and structured output support on failure. Temporary service data is removed on exit. See `docs/fieldwork-models.md` for observations and limits.

Fieldwork’s human study and provider cost accounting are deferred. See `issues.md` in the software checkout for the remaining P12.4 evidence. The automated pilot and local CLI replay can run independently.

When participant sessions resume, run `node examples/monorepo/scripts/pilot-study.mjs /absolute/private/studies` with a private parent directory. It creates a new folder with a normalized snapshot and fixture plan for 35 participants, then prints the plan path. Run `node tools/pilot.mjs --check "$PLAN"` with that path. The starter plan deliberately exits 1. Only complete observations with matching reader evidence count toward per-role completion, timings, wrong turns and seeded errors detected. See `docs/fieldwork-study.md` for facilitator instructions. This example grants no human approval or change of source authority.

## CLI, MCP and HTTP reference

For client setup and a first question, see [Connect your coding agent to Contexture](docs/mcp/README.md). For tool arguments, see [Read product context over MCP](#read-product-context-over-mcp).

Run `"$CLI" --help` or `"$CLI" context --help` for exact options. Run from the host root or pass `--root` where supported. Ordinary CLI reads and proposals use the agent role. Review, catalog publication, import, creation, editing and task management use local owner access. Review changes explicitly before accepting them.

| CLI commands | What they do |
|---|---|
| `apply`, `attach --plan`, `refresh`, `watch` | Write Git indexes, preview an attachment, refresh the selected inventory or monitor for changes. Use apply for first-time Git setup. The running JSON service stays bound to its configured host. |
| `status`, `plan` | Return workspace keys and revision, then candidate paths, prompts, inventory ID and a bounded tracing summary. |
| `context` | Use `--query` for discovery, `--id` with `--brief` for a record, `--excerpt 0` for the first excerpt, `--anchor-query` for evidence, `--trigger` for scoped instructions or `--capture` for a saved baseline. |
| `context --id ID --objective plan` | Read a current scoped task brief. Other objectives are `understand` and `investigate`. Add `--case-id CASE` to a confirmed plan. Use the same `id`, `objective` and optional `case_id` in MCP `get_product_context` under `lookup`. |
| `agent-tasks` | Owner only. List the queue or pass `--file` with an add, subscribe, disable or cancel command. |
| `propose-context`, `create-context`, `edit-context`, `import-context` | Propose a versioned change, or as owner create, edit or import reviewed product guide data. Re-read stale versions before retrying. |
| `propose`, `proposals`, `review`, `records` | Separate inventory-based draft workflow. Supply the inventory ID and a draft file, review with a reason, then inspect accepted records and freshness. |
| `catalog`, `publish-catalog` | Read the linked operation graph or publish a reviewed replacement as owner. |
| `serve`, `mcp`, `customer-mcp` | Start the HTTP service or run the internal or published-customer stdio tools. Use the launcher for normal startup. |

### Read product context over MCP

The client launches `contexture mcp` over standard input and output. The tools are read-only and need no owner token. In a fresh client session ask it to call `list_documentation_workspaces` with `{}`. Confirm the portal link and select one entry from `workspaces`. Copy only its `scope` object into `workspace` for `get_product_context`. Keep all three keys together across calls.

**Oceanside Realty demonstration** — The fictional real estate app uses repository `oceanside-realty` with two products, `node` and `python`. Replace the example workspace with the returned `scope` for `node` and send these arguments to `get_product_context`.

```json
{
  "workspace": {"repo": "oceanside-realty", "worktree": "local-0123456789abcdef01234567", "product": "node"},
  "lookup": {"query": "Minimum notice"}
}
```

Find `business-rule:tour-01` in `matches`. Keep `workspace` unchanged and replace `lookup` with one of the following objects per call. In your application, use a returned ID. You can also search by question, rule ID, page address or repository file path.

| Goal | Value of `lookup` | What to check |
| --- | --- | --- |
| Read the rule | `{"id":"business-rule:tour-01","brief":true}` | The rule includes exactly 24 hours of notice. Check the mapped files and unresolved issues. |
| Check evidence | `{"id":"business-rule:tour-01","tests":true}` | Compare assertions and execution status. Source analysis alone cannot prove a pass. |
| Plan a change | `{"id":"business-rule:tour-01","objective":"plan"}` | Review the current locations, checks and gaps before proposing an edit. The plan grants no approval. |

Use `explore_product_ontology` with `workspace` and an optional `focus` such as `business-rule:tour-01` for typed relationships, constraint findings and the glossary. See [Relationships, constraints and the glossary](#relationships-constraints-and-the-glossary). Use `get_documentation_plan` with the three scope keys as top-level arguments for inventory and tracing tasks. Use `get_handbook_authoring_contract` for authoring instructions, `list_documented_records` for approved drafts, and `search_catalog` then `get_catalog_record` for graph records. Without a published catalog the catalog tools read the product guide. A separately configured customer server provides only `search_product_knowledge` and `get_product_knowledge` against approved customer wording.

### HTTP workspace routes

For current `/context/lookup` requests, `{"tests":true}` includes Studio criteria alongside authored behavior scenarios. Filter by level, state and target or scope to an ID. A historical capture cannot supply current run results. Capture digests bind the workspace, audience, inventory and visible records. Access is checked on retrieval. Owner and reader digests are distinct. Draft agent rules do not enter automatic guidance.

Local HTTP requests default to owner access. Explicit API credentials select their assigned roles. `GET /api/v1/workspaces` supplies the authorized scopes. Append the following paths to `/api/v1/workspaces/{repo}/{worktree}/{product}`. URL-encode the actual keys. Inspect `src/api.rs` for routes and `src/json/` for current request validation, record versioning and storage.

| Scope | Routes |
|---|---|
| Inventory | GET the scope, `/plan` (including `tracing` when initialized), `/records`, `/catalog` or `/telemetry`. POST `/inventories` verifies the bound inventory. POST at the scope checks attachment as owner. |
| Product guide | GET `/context`, `/context/search`, `/context/ontology` or `/context/captures/{digest}`. POST `/context/lookup` for one slice. |
| Detailed context | GET `/context/detail?id=feature%3Acheckout` returns `html`, `path` and `revision`. Owner POST `/context/detail` with `id`, the current record `version`, the returned `revision` and a nonempty `html` fragment. Invalid markup returns 422. See [Detailed context](#add-detailed-context-to-a-feature-or-business-rule). |
| Proposals | GET or POST `/context/proposals` for product guide changes and `/proposals` for inventory drafts. |
| Explorer and Studio | Authenticated GET `/context/studio` and `/context/indexing`. POST `/context/explore` for bounded reads. Owner POST `/context/studio` to preview and confirm. |
| Investigation and tasks | Authenticated GET or POST `/context/cases` with role checks per transition. Filter by `?record=…&placement=…` to find matching incidents. Owner GET or POST `/context/tasks`. |
| Observers | Scoped POST `/context/studio/runs`, `/context/indexing/observations` or `/context/cases/receipts` with the corresponding receipt credential. |
| Owner decisions | POST `/context/decide`, `/context/rule-review` or `/proposals/{id}/review`. |
| Documentation override | Owner GET `/context/documentation-override` returns the setting, sequence, last change and credential requirement. Owner POST to the same route accepts `{"sequence":0,"enabled":true,"reason":"Hotfix"}` using the current sequence. A stale sequence returns 409. Use a configured owner credential or the same-origin local portal when no token is configured. |
| Owner writes | POST `/context/create`, `/context/edit`, `/context/import` or `/catalog`. GET or POST `/context/publication` to inspect or approve customer wording. |

Set `CONTEXTURE_CUSTOMER_SCOPE=repo/worktree/product` and a separate `CONTEXTURE_CUSTOMER_TOKEN` for customer access. With that Bearer credential, use `POST /api/v1/customer/knowledge` with `{"query":"visit"}` for search, `GET /api/v1/customer/knowledge/{key}` for an approved article and `GET /api/v1/customer/knowledge/{key}/export` for the same JSON as a download. Withdrawn and unavailable keys return 404. Downloads already held by a recipient cannot be revoked. Internal guide downloads are plain text for the selected audience. A presentation choice cannot grant customer access. Reserve preview and telemetry configuration for explicitly approved scopes. Avoid publishing internal code, real customer data or private decision records.

### Optional log, preview and watch settings

Set these on the service process and restart it.

- **Recent request log.** Set `CONTEXTURE_VICTORIALOGS_URL` to an approved VictoriaLogs origin and `CONTEXTURE_TELEMETRY_SCOPE` to the exact `repo/worktree/product`. Authenticated `GET /telemetry?id=…` under the workspace prefix then returns up to 50 events from the last 15 minutes. Without both settings it reports a disconnected source. An empty result does not prove success.
- **Public sample preview.** Set `CONTEXTURE_PREVIEW_SCOPE` to the exact scope of a published sample catalog to open it without a token. Never use it for a customer or engineering workspace.
- **Watch commits.** `"$CLI" watch --root "$APP"` refreshes every registered product from Git at intervals. Set `CONTEXTURE_PRODUCT` to limit it to one. Use the staged assessment for a commit you are preparing.

## Running, troubleshooting and recovery

- **Configuration.** `CONTEXTURE_NODE`, `CONTEXTURE_CODEX_BIN` and `CONTEXTURE_CLAUDE_BIN` select executables. `CONTEXTURE_BIN` overrides the source plugin’s MCP and hook binary. Without `CONTEXTURE_URL`, native MCP lookups try the registered worktree in the request, then the process’s current checkout, then port 4780. Workspace listing starts with the current checkout. `CONTEXTURE_HOST_ROOT` selects the checkout for the rebuild and portal launcher. `CONTEXTURE_PRODUCT` is required for scoped CLI reads, refresh, watch and hooks when the Git manifest lists more than one product. Use `--product` for apply. `CONTEXTURE_PORT` defaults to 4780. For manual launches or clients outside the registered host use a matching `CONTEXTURE_URL` and pass the port to the owner launcher.
- **Local access.** Use a trusted single-user machine. Anyone who can reach the local service can read and change all registered workspaces as owner. Keep the native listener and published Docker port on loopback. Do not share the listener, tunnel it or expose it through a proxy. Cross-origin browser API requests are rejected. The launcher no longer creates or reads `owner.token` or `agent.toml`. Existing files are left untouched. MCP and SessionStart request the agent role. Optional `CONTEXTURE_TOKEN` selects an explicit API identity for automation. Role selection does not restrict other local callers.
- **HTTP 401 during a review.** A client started before the upgrade may still send its old agent credential. Workspace listing and context lookup reject invalid credentials and return recovery guidance. From the host root try `CONTEXTURE_PRODUCT=bookings "${CONTEXTURE_BIN:-$HOME/.config/contexture/bin/contexture}" context --root . --id operation:confirm-booking --brief` with the actual product and ID. If this works, reconnect Contexture MCP or reopen the affected session and verify `list_documentation_workspaces` and `get_product_context` against the same scope. If the CLI also returns 401, verify the selected service and have the operator check any explicit `CONTEXTURE_TOKEN` without printing it or retrying under a different role. Continue the local Stop review with `agent.mjs lookup`. Leave checks requiring live state open.
- **Verify direct links.** Rebuild and restart the service with matching portal assets. Open **Open in product guide** and **Review rule in product guide** in a fresh private window. Check the selected product and record. New links use `#guide`. Bookmarks with `#handbook` still open the same selection. If the old prompt appears, check the inspector portal origin and running build, then reload. A missing record or workspace still requires correcting the scope or mapping.
- **Persistence.** The launcher derives the worktree key from the canonical application path. It mounts only the product guide and private state for Compose. `CONTEXTURE_STATE_DIR` selects the private store for proposals, captures and decisions. Keep it outside the checkout and back it up separately. After a move, verify the new scope, refresh links and review any missing approvals. A Git checkout alone cannot recover private state.
- **Startup.** `curl -i http://127.0.0.1:4780/health/ready` should return 204. Check `.contexture-runtime/server.log` for native startup failures. Rebuilding stops a managed native process. Stop a manually launched service separately. Before switching from Docker, verify the container name and checkout label, then stop only the selected Contexture container.
- **Docker.** The Dockerfile builds the portal and Rust service from this checkout. The release saves the Compose image tag to the host before starting Compose with builds and pulls disabled. Restore that image with `docker image load --input "$BUNDLE/docker/contexture.tar"`. To start an already loaded release, use the command below from a Docker-mode installation. Rider builds a fresh image and starts it directly.
- **Client problems.** Inspect `receipt.json`, `codex plugin list -m contexture-local --json` and `claude plugin list --json` locally. Check enabled version, scope and working directory. It refuses an unrelated marketplace using the same name. Rebuild after resolving a client conflict or a failed dependency install. If the build was interrupted, verify no rebuild is running before removing an empty stale `.contexture-runtime/rebuilding` directory.
- **Data recovery.** Stop the writer and restore the Git revision together with its matching private state directory. Verify the manifest, roles and current digests in an isolated workspace before enabling writes. Do not reconstruct missing decisions from the tracked wording.

```sh
(cd "$BUNDLE" && CONTEXTURE_HOST_ROOT="$APP" CONTEXTURE_UID="$(id -u)" \
  CONTEXTURE_GID="$(id -g)" node tools/run.mjs --docker --built)
```

## Read and build the project documentation

For first use, follow the [packaged installation guide](https://github.com/solo812/Contexture/blob/main/docs/get-started/README.md) in your application. See [operations](https://github.com/solo812/Contexture/blob/main/docs/operations.md) for version changes and recovery. The root README and setup guide link to English, Spanish, Brazilian Portuguese, French, German, Japanese and Simplified Chinese editions. The guide index in `docs/README.md` links to working examples, operator instructions and separately labeled plans. This developer guide remains the canonical manual and the only guide copied to a consuming application.

The documentation site renders the public Markdown with a language picker, section navigation and copy buttons. Run the following in the software checkout with Node.js 22.14+, npm and Git. The first command installs the locked portal dependencies and replaces that checkout’s web dependency directory.

```sh
cd "$CTX"
npm ci --prefix web
npm run docs --prefix web
node --test tests/docs-versions.test.mjs tests/project.test.mjs tests/documentation.test.mjs tests/rebuild.test.mjs
```

Open `target/docs/get-started/index.html` from disk. No web service, account or model key is needed for the generated pages. The copy button selects text for manual copying if clipboard access is blocked. Links to additional repository resources still require GitHub access. The local builder in `web/docs/` replaces the disposable `target/docs/` directory with a fixed list of public guides and assets. It does not deploy anything. Rebuild after editing the Markdown. If a module is missing, check the Node version and repeat the locked install. Use `CONTEXTURE_PLAYWRIGHT_MODULE` with Chrome to include the optional desktop and phone checks. See `CONTRIBUTING.md` for translation and screenshot refresh instructions.

The blue Facet C with its cyan fold in `plugins/contexture/skills/setup/inspector/contexture-inspect.svg` is the single logo source. The portal bundles an identical copy for standalone web and Docker builds. The portal, docs and design library use `web/src/theme.css`. Use blue for actions and selections, navy for hover and cyan and violet for accents. Keep the status colors for success, warnings and errors. The docked inspector uses the same C on a background shaped to fit the viewport edge.

After a branding change, export the client PNG as described in the plugin section. Run `node distribution/version.mjs --write` to update the inspector checksums, then `node tools/self.mjs refresh` to copy the SVG and regenerate the standalone guides. Run `npm run build --prefix web` and follow [the screenshot workflow](CONTRIBUTING.md#refresh-the-screenshots). Check the 22 × 20 pixel tabs, the expanded switch and the 32 pixel portal logo. Refresh the offline reference with the commands in [Saved design and phase handoff](#saved-design-and-phase-handoff). If an existing host shows an older mark, check its installed inspector release and compare its local overrides before upgrading.

Open [File fingerprints](docs/file-fingerprints.html) and [Merge review](docs/merge-review.html) in the software checkout for interactive examples. They work offline and the site build includes both. Their explanations come from **Check manual edits between sessions** and **Reconcile a guide changed on both branches** in this manual. The fictional refund example uses SHA-256 values computed from its displayed sample files.

After changing the checks, review those sections and the examples in `web/docs/guide-content.mjs`. Run `node tools/self.mjs refresh` to regenerate the HTML. Run `node tools/self.mjs check` before delivery. CI, the docs build and the installer compare both pages with a fresh rendering, including a fingerprint of the relevant implementation files. Missing or stale output fails the check. A matching rendering proves synchronization. A contributor still needs to verify the explanation against the behavior. The consuming checkout receives the manual through the usual guide sync.

The example uses the bundled Fieldwork applications on loopback ports 24880 and 24881. The [showcases](docs/showcases.md) include a Fieldwork inspector. The READMEs use the live Oceanside Realty walkthrough and a separate fictional Oceanside Real Estate booking example. Its illustration shows multiple inspection points together. The [showing simulator](docs/showcases.md#a-showing-exactly-24-hours-away) explains the server check below the listing illustration in the READMEs. Select 23, 24 or 48 hours in the built Showcases guide. The simulated response changes between HTTP 422 and 200 without sending a request. Check the examples against the Node and Python handlers and the live browser test when the rule changes. The refund comparison and the 52 uses of a shared policy come from separate fictional products in `tests/explorer-fixture.mjs`. Those products are outside the Fieldwork demo.

For help, use **Join Discord** in the software README or see `docs/community.md` for the invitation, channel links and renewal instructions. Direct channel URLs work for existing members. Use GitHub Discussions for questions or an expired invite and follow `SECURITY.md` for private reports.

### Read and contribute to a specific version

Use `npm run docs --prefix web -- --preview` to label a local build of unreleased documentation as a preview. Normal builds label the manifest version as latest.

In the portal, the **Contexture** logo and name link to the local root (`/`), which opens the only product automatically or lets you choose among several. On any page, select **Documentation** in the left sidebar. On small screens, open **Menu** first. The link opens a new tab at `https://contexture.tools/v/MAJOR.MINOR/guides/`, for example [the 1.4 guides](https://contexture.tools/v/1.4/guides/). The portal uses its own package version, synchronized from the release manifest. Patch builds share a guide. The link sends no workspace identifiers or referring URL. If the version is missing, check the Pages build and the archive for that release.

Open [contexture.tools](https://contexture.tools/). The left navigation shows **Documentation version** on every page. On a narrow screen it appears above the article. The root follows the latest documentation on `main` and the current version comes from `manifest.json`. Share a lasting link such as [the 1.2 setup guide](https://contexture.tools/v/1.2/get-started/). Changing versions keeps the topic and language when possible. **All guides** beside a version means the topic did not exist there. The switch opens that edition’s guide index instead.

Use **Edit this page** on the selected version. GitHub opens the source on `main`. Create a branch or fork, edit the Markdown and propose a pull request against `main`. For the latest interactive guides, edit the corresponding section of this manual and regenerate both HTML files. Earlier pages have separate editable Markdown under `web/docs/versions/VERSION/`. A correction belongs in each affected version. Keep the original revision in `revision.txt` so links to historical code remain stable. The shared layout, screenshots, examples and green artwork are maintained centrally.

Before a version bump, start from current `main`. After editing the manifest and running the version synchronizer, run `node tools/self.mjs refresh` before committing. It archives the previous HEAD’s public sources once. Include those files in the PR. To prepare an archive explicitly, run `node web/docs/versions.mjs --archive origin/main` with an up-to-date remote ref. Existing archives are preserved. If another PR updated those guides first, compare the new base with the archived revision, reconcile the text and update the revision for the new archive. Run `node web/docs/versions.mjs --check origin/main` and the documentation tests. Missing pages or a stale rollover block publication.

### Publish the public docs with GitHub Pages

A documentation-only PR can keep the current software version. The required `verify` and `rust` jobs still run. Run `node tools/self.mjs refresh` and include the generated guide changes. After the guide check passes, CI recognizes trace updates accompanying Markdown edits and inventory updates accompanying the shared theme or documentation tests. These changes skip release packaging. A mixed change, including a rule lock edit or a rename out of software code, needs a new version and the full release checks. Missing comparison data also keeps the release checks enabled.

Each push to `main` starts one [Release and Pages workflow](.github/workflows/release.yml). It calls the same [read-only checks](.github/workflows/docs.yml) as a pull request. The `verify` job compares the changes against the previous commit on push or the base branch on a PR. Keep the documentation paths in [one list](web/docs/releases.mjs). Run `node --test tests/docs-versions.test.mjs` to check the workflow and try a documentation edit, a mixed change and a rename.

| Event | After both `verify` and `rust` pass |
| --- | --- |
| Pull request | Review the checks. GitHub publishes nothing. |
| Documentation-only push to `main` | Deploy the tested Pages site. The image and package jobs stay skipped. |
| Software or mixed push to `main` | Deploy Pages and start both native image builds. Software publication depends on those builds. |
| Manual **Run workflow** on `main` | Recheck and redeploy the site. No software packages are published. |

The public address is [contexture.tools](https://contexture.tools/). Configure the custom domain in **Settings → Pages** before pointing Cloudflare DNS to GitHub. Keep the root A and AAAA records DNS-only using [GitHub’s published addresses](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site). Leave `www` unconfigured. Check the DNS status and enable **Enforce HTTPS** when the certificate is available. The initial static deployment uses the root of `gh-pages` and its CNAME file. For ongoing deployment choose **GitHub Actions** as the publishing source.

The verify job builds every guide version, checks links, branding and edit targets, and tests the interactive examples in Chrome. For a main run it uploads only `target/docs/`. Keep private workspaces and credentials out of that directory. **Deploy documentation** consumes that artifact in the `github-pages` environment. Only this job has Pages write access. If either required check fails, fix it and retry. If deployment alone fails, rerun that failed job or choose **Actions → Release and Pages → Run workflow** on `main` to regenerate the site. Check the Pages and package results separately.

After deployment, open **All guides**, switch versions and test **Edit this page** on desktop and phone. Verify the language picker, Facet logo and interactive guides. Confirm that older versions retain their instructions after updating the current version.

## Prepare a software release

Use `contexture --version` or `contexture -V` to see the release of the CLI you are running. Both the native binary and the npm CLI print `contexture` followed by the release pair from the software manifest. These commands work outside a Git checkout and read no application data. Use `npx @solo812/contexture status` in the application checkout to check its installed release.

After a native build, compare `target/debug/contexture --version` and `node distribution/cli/cli.mjs --version` with the root manifest. The package version adds a zero patch to the release pair. If the two commands disagree, check the package metadata with `node distribution/version.mjs --check`, then rebuild the binary.

For a minor release with unchanged data, edit only `version` in the software checkout’s root `manifest.json`. Use two numeric components. For example, `1.20` follows `1.9`, and `2.0` follows `1.20`. The GitHub release tag, both image tags, install folder and schema markers use this pair. npm, Cargo, web, Gemini, Claude and Codex require the same number with a zero patch. Run the version synchronizer locally to generate these values, both lockfile entries, inspector hash entries, compatible sample data and an empty migration step. Complete that step as described in [Write an upgrade step](#write-an-upgrade-step). The release check refuses an empty one. CI checks them before building. CI never commits generated files. A consumer’s `contexture/manifest.json` is separate.

For a changed schema or a major boundary, supply an explicit reversible mapping in `migrations/registry.json`, or an [upgrade step](#write-an-upgrade-step) that rewrites the files. Preserve published entries. Run the commands below to refresh local package metadata before source builds or plugin reloads. Review and commit new inspector hashes when changing inspector content so later releases recognize those assets. No release archive is created.

```sh
node distribution/version.mjs --write
node distribution/version.mjs --check
node distribution/package.mjs --check
node --test tests/rebuild.test.mjs tests/release-tag.test.mjs tests/version.test.mjs tests/await-npm.test.mjs tests/legacy-migration.test.mjs tests/legacy-cli.test.mjs tests/upgrade.test.mjs tests/plugin-update.test.mjs tests/project.test.mjs
```

For software changes, CI rejects versions less than or equal to the base manifest or any existing numeric release tag. Immediately before publishing versioned artifacts it checks GitHub tags and releases, npm versions and both GHCR package histories again. A collision in any one registry blocks publication, including a previous partial publication. Resolve access or network failures before retrying. For a version conflict choose a higher pair in the root manifest.

GitHub Actions runs checks on pull requests and repeats release checks on software pushes to `main`. Only `solo812` can push directly to `main`. Other branches without an open pull request do not start checks. Native Linux AMD64 and ARM64 runners build and smoke-test both Docker images in parallel. The publish job combines the tested images tagged by commit and architecture and checks both platforms before publishing npm.

Local and pull request checks validate the manifest and inspect an unpacked temporary fixture. They leave no release archives. After a merge, release assembly requires an upstream software push to main at the checked-out SHA. The workflow creates both archives, the npm tarball, checksums and Docker images on the runner, tests both installation paths, publishes versioned packages and promotes latest. The GitHub `release` environment is restricted to main. GHCR uses the automatic job token. npm trusts the `release.yml` workflow in `solo812/Contexture` with the `release` environment for direct publication and dist-tag updates. The job requests a short-lived OIDC identity and needs no stored npm token or manual approval. CI checks the npm candidate’s SHA-512 integrity against the tested archive before publishing versioned images and the GitHub release. If a step fails, check published versions before retrying. See [publication credentials and recovery](docs/releases.md). A GitHub release does not modify any consumer checkout.

## Developing Contexture

For the Git workspace run `cargo build --locked`, `cargo test --locked`, `npm run build --prefix web`, then set `export CONTEXTURE_TEST_BIN="$PWD/target/debug/contexture"` and run `node --test tests/rebuild.test.mjs tests/agent-hooks.test.mjs tests/change.test.mjs tests/change-review.test.mjs tests/codemap.test.mjs tests/documentation.test.mjs tests/monorepo.test.mjs tests/onboarding.test.mjs tests/protections.test.mjs tests/explorer.test.mjs tests/studio.test.mjs tests/cases.test.mjs tests/tasks.test.mjs tests/json-workspace.test.mjs tests/trace.test.mjs tests/pilot.test.mjs` in the software checkout. With Chrome and `CONTEXTURE_PLAYWRIGHT_MODULE` set to the absolute Playwright module, also run `node --test tests/studio_smoke.mjs tests/cases-smoke.mjs tests/inspector.test.mjs tests/placement.test.cjs`. Check for skips. Use `CONTEXTURE_TEST_PARSERS=1` with prepared parser dependencies. Provider tests substitute disposable executables and mocked HTTPS responses. This verifies request formatting and local controls without a paid call. Use the Fieldwork pilot for isolated runner and release evidence. Independent users, production runner provenance, business workbook reconciliation and signoff remain separate adoption checks.

The shell and `tools/rebuild.mjs` handle delivery. `tools/hosting.mjs` imports the plugin’s hosting helper to validate and remember each checkout’s placement. `tools/run.mjs` supplies the local service environment. `src/main.rs`, `src/client.rs`, `src/mcp.rs` and `src/api.rs` connect CLI, client, tools and server. `src/json/` is the default storage implementation. `web/src/` holds the React portal. `plugins/contexture/` owns the agent contracts and helpers. Read `vision.md` in the Contexture checkout for the purpose, record model and settled decisions, and `issues.md` for known gaps.

For a behavior change, update the relevant contract, example and focused tests in the same change. Keep the two plugin manifest versions aligned and add a skill row for every new skill. Verify the appropriate commands below. For browser checks install the web dependencies, set `CONTEXTURE_PLAYWRIGHT_MODULE` to an absolute Playwright module path and run `node tests/search_smoke.mjs` from this checkout. The same variable enables the Vite browser fixture in inspector.test.mjs. Both use a headless Chrome instance and local fixtures. Sync this guide after editing it and check that the host diff contains only intended documentation or product records.

```sh
(cd "$CTX" && cargo build --locked)
(cd "$CTX" && CONTEXTURE_TEST_PARSERS=1 node --test tests/inspector.test.mjs)
(cd "$CTX" && node --test tests/rebuild.test.mjs tests/trace.test.mjs tests/maintenance.test.mjs tests/json-workspace.test.mjs tests/placement.test.cjs)
"$CTX/contexture.rebuild.sh" --guide-only
cmp "$CTX/contexture-developer-guide.md" "$APP/contexture-developer-guide.md"
```
