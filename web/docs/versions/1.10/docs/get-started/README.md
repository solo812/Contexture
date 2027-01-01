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

Run one command. It asks nothing and is safe to repeat.

```bash
npx @solo812/contexture up
```

A project that already has `contexture/config.json` gets the version its team chose. A new project gets the current release and uses the folder name as the application name. Set `CONTEXTURE_NAME` first to choose another name. The first download can take a few minutes.

Look for **Contexture is running at http://127.0.0.1:4780** and open the address printed in your terminal. If the port or Docker project name is taken, Contexture picks a free one. Docker restarts Contexture after a reboot unless you stop it.

The same command connects Claude Code, Codex and Gemini CLI. The first run on a computer also turns on the guide checks if the project uses them. Start a new session in your coding agent afterward. In Codex, review the Contexture hooks once in `/hooks`.

**Specific release** — use this instead for a new app to pin a version. Replace `x.x` with a [published release tag](https://github.com/solo812/Contexture/releases).

```bash
npx @solo812/contexture install x.x
```

This form asks for an application name. Entering `helloworld` groups both services under `helloworld-contexture` in Docker. The release goes in `contexture/<version>/`, which Git ignores. Anyone who can reach the portal has owner access, so keep it on a trusted single-user machine.

## 3. Verify the installation

```bash
npx @solo812/contexture status
npx @solo812/contexture doctor
```

Check that `installed` matches `required` and both `api` and `atlas` are running. The last line should say **Atlas, API, handbook and private schema checks passed**.

If the services are stopped or the versions differ, run `npx @solo812/contexture up` and repeat the checks.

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
| `contexture/config.json` | Share the application name, release pin, preferred port and whether to host the service. |
| `contexture/manifest.json` and `contexture/products/` | Review and commit the handbook together. |
| `contexture/.gitignore` | Keep the rule excluding downloaded `contexture/<version>/` folders. |

When a teammate who already has the Contexture plugin opens the project, their coding agent asks once whether to set it up. On a computer without the plugin, run `npx @solo812/contexture up`. A second checkout works the same way and [gets its own Docker project and port](../operations.md#run-another-checkout).

[Start, stop or update Contexture](../operations.md) · [Developer guide](../../contexture-developer-guide.md) · [Get help](../community.md)
