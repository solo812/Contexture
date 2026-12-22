# Install Contexture in your application

Run these steps in **your application's Git repository**. The installer starts Atlas and the API in Docker and connects your coding agent. You don't need to clone Contexture.

**English** · [Español](es.md) · [Português (Brasil)](pt-BR.md) · [Français](fr.md) · [Deutsch](de.md) · [日本語](ja.md) · [简体中文](zh-CN.md)

[Install without npm](../manual-install.md) · [Upgrade an existing handbook](../operations.md) · [Try the Fieldwork demo](../../examples/monorepo/README.md#run-the-whole-example)

## 1. Check your environment

On macOS or Linux, start Docker and open a terminal at the Git root of your application. Run these commands in the same terminal.

```bash
git rev-parse --show-toplevel
node --version
npm --version
docker compose version
docker info --format '{{.ServerVersion}}'
```

Check that the first line points to your app. You need Node.js **22.14 or later**, npm, Docker Compose **v2 or later**, Git, curl and tar. If the last command fails, start Docker and try again.

For agent support, install and sign in to Codex, Claude Code or Gemini CLI before continuing. The installer detects clients available in your terminal.

## 2. Install Contexture

**Latest stable release** — run this for a new app. If your team already committed a version in `contexture/config.json`, this command uses it automatically.

```bash
npx @solo812/contexture install
```

**Specific release** — use this instead to pin a version. Replace `x.x` with a [published release tag](https://github.com/solo812/Contexture/releases).

```bash
npx @solo812/contexture install x.x
```

When prompted, enter your application name or press Return to use the folder name. Entering `helloworld` groups both services under `helloworld-contexture` in Docker. The installer places the release in `contexture/<version>/`. The first download can take a few minutes.

Look for a line like **helloworld-contexture ready at http://127.0.0.1:4780**. Open the address printed in your terminal. Contexture picks another port if 4780 is busy. Anyone who can reach the portal has owner access, so keep it on a trusted single-user machine.

## 3. Verify the installation

```bash
npx @solo812/contexture status
npx @solo812/contexture doctor
```

Check that `installed` matches `required` and both `api` and `atlas` are running. The last line should say **Atlas, API, handbook and private schema checks passed**.

If the services are stopped, run `npx @solo812/contexture start` and repeat the checks. If the versions differ, rerun `install` without a version to match your team.

If you use Claude Code, Codex or Gemini CLI, [check the MCP connection](../mcp/README.md#check-the-connection) before your first task. This verifies the agent can reach the right guide even while it’s empty. You can also [connect another local MCP client](../mcp/README.md#connect-another-local-mcp-client).

## 4. Document your first feature

A new handbook starts empty. Check the product and source folders before giving an agent access. The default scope is the whole repository. Narrow it first if you have multiple products.

```bash
cat contexture/manifest.json
```

Reopen your coding agent in the app repository and confirm the Contexture plugin is available. Replace “Save booking” with a real action in your app and send this prompt.

```text
Use Contexture to document the Save booking action. Trace the button to
the backend and find the tests that cover it. Show me the proposed
handbook changes and any unanswered questions before writing anything.
Leave the application code unchanged.
```

After you approve the handbook changes, open Atlas, select your product and search for the action. Compare the linked source and tests with the changes in Git.

```bash
git status --short -- contexture/
git diff -- contexture/
```

## 5. Share setup with your team

Review new files separately because `git diff` omits untracked files. Anyone with repository access can read committed excerpts.

| Path | What to do |
| --- | --- |
| `contexture/config.json` | Share the application name and release pin. |
| `contexture/manifest.json` and `contexture/products/` | Review and commit the handbook together. |
| `contexture/.gitignore` | Keep the rule excluding downloaded `contexture/<version>/` folders. |

Teammates can now run the unversioned install command in step 2. For a second checkout, [choose a separate Docker project](../operations.md#run-another-checkout).

[Start, stop or update Contexture](../operations.md) · [Developer guide](../../contexture-developer-guide.md) · [Get help](../community.md)
