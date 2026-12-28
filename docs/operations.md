# Manage Contexture

Run commands from the application’s Git root. For a new application, [start with installation](get-started/README.md). Replace `x.x` with a [published release tag](https://github.com/solo812/Contexture/releases).

[Unversioned handbook](#first-upgrade-from-an-unversioned-handbook) · [Backups](#back-up-and-recover) · [Change versions](#upgrade-or-downgrade) · [Uninstall](#uninstall)

## Start and stop services

For an npm installation, run the command for the task you need.

| Task | Command |
| --- | --- |
| Set up, start or match the team’s version | `npx @solo812/contexture up` |
| Find the portal URL | `npx @solo812/contexture status` |
| Check both services and data formats | `npx @solo812/contexture doctor` |
| Stop | `npx @solo812/contexture stop` |
| Start | `npx @solo812/contexture start` |
| Restart | `npx @solo812/contexture restart` |

## Run another checkout

Run `npx @solo812/contexture up` in each checkout. A second checkout or another app with the same name gets its own Compose project and a free port, including when the first one is stopped. To choose them yourself, set both on the first run.

```bash
CONTEXTURE_COMPOSE_PROJECT=helloworld-preview CONTEXTURE_PORT=4781 \
  npx @solo812/contexture up
```

## Share settings with the team

Commit `contexture/config.json`. It holds no paths, tokens or personal data.

```json
{
  "application": "helloworld",
  "version": "x.x",
  "hosting": "docker",
  "port": 4780
}
```

`port` is a preference. A computer where it is busy uses the next free one. Set `hosting` to `offline` if the team uses only the files. Coding agents then stop offering to start the service. Older config files without these two fields keep working.

## First upgrade from an unversioned handbook

If `contexture/manifest.json` has `"format": "contexture/1"` and no `schemaVersion`, keep `contexture/products/<product>/` and `contexture/inspector/<product>/` in place. No old release folder or npm registration is required. Skip the empty handbook initialization.

**With npm**, preview the migration from the application Git root.

```bash
npx @solo812/contexture migrate --dry-run x.x
```

Expect `legacy: true`, the registered products and the migration steps from `0.14` through `1.0` to your chosen release. Stop the old service using its original launcher and pause handbook writers. Keep the same checkout and private state location. Then run the upgrade.

```bash
npx @solo812/contexture update x.x
```

**Without npm**, download the new bundle and follow [manual steps 1–3](manual-install.md) using the original state directory and portal port. Preview from the new bundle.

```bash
node "$bundle/distribution/manage.mjs" plan "${bundle##*/}"
```

Stop the old service and pause writers. After reviewing the plan, run the migration and continue with [manual steps 5–6](manual-install.md#5-start-both-services-and-check-readiness).

```bash
node "$bundle/distribution/manage.mjs" migrate "${bundle##*/}"
```

Reload development pages after the inspector update. Check both product links and the inspector before resuming edits. The shared release pin and handbook schema can now be reviewed together in Git.

## Back up and recover

For npm installations, preview a release transition and create a private snapshot before making changes. The backup command prints the snapshot path.

```bash
npx @solo812/contexture migrate --dry-run
npx @solo812/contexture backup
```

To restore, use the numeric folder name from the backup path in place of the example. Restore replaces the current handbook and private state after taking a safety copy. Use the matching installed version.

```bash
npx @solo812/contexture restore 1797383681602
```

## Upgrade or downgrade

The migration preview lists enabled inspectors due for an update under `inspectors`. The release updates all eligible packages and existing static development builds automatically. It preserves `inspector.json` and stops for review if a copied file has local edits. Review the differences before accepting any replacement. Reload each development page and compare the version under **Hover** with the script URL. Restart servers that keep the old adapter in memory.

An upgrade runs every step between your version and the new one, then removes the files of older versions. Your records, decisions and history stay. Files that Contexture did not make are kept and named.

- **Something could not be converted?** The file stays as it was. The reason is saved in `contexture/<new version>/conversion_errors/`. Commit that folder. Your coding agent offers to work through it at its next session. [How to resolve one](../contexture-developer-guide.md#work-through-conversion-errors).
- **Work a script cannot do** is saved as upgrade tasks. Your agent tells you how many are open and can finish them with you. If you like the wording you have, one command accepts it for all rules that are not protected. If you delete the task list, the next upgrade puts back what is unfinished. [How tasks close](../contexture-developer-guide.md#finish-the-upgrade-tasks).
- **Upgrading to 1.10 erases old approval passcodes** from the project, this computer and its recovery snapshots. Past decisions stay in each rule’s history. Every teammate runs `npx @solo812/contexture up` once to clear their own computer. Commits made before the upgrade still contain the old register, so change that passcode anywhere else you used it.

Pause handbook writers first. Replace `x.x` with a published release tag. For npm installations, choose **one** command.

**Upgrade to latest**

```bash
npx @solo812/contexture update
```

**Upgrade to a specific version**

```bash
npx @solo812/contexture update x.x
```

**Downgrade to a specific version**

```bash
npx @solo812/contexture downgrade x.x
```

For manual installations, save the old bundle path with `old=$bundle`, download and extract the target using [manual steps 1–2](manual-install.md), then reuse step 3. Run the migration from the **newer** of the two bundles. Choose `engine=$old` for a downgrade. Review the plan before applying it.

```bash
engine=$bundle  # For a downgrade, change this line to engine=$old
docker compose --env-file /dev/null -f "$old/compose.yaml" stop
node "$engine/distribution/manage.mjs" plan "${bundle##*/}"
```

```bash
node "$engine/distribution/manage.mjs" migrate "${bundle##*/}" &&
  docker compose --env-file /dev/null -f "$bundle/compose.yaml" up -d --wait
```

Repeat the readiness and agent steps for the selected release. The [developer guide](../contexture-developer-guide.md#packaged-installations) covers backups, recovery and the reanalysis backlog. Agent hooks never download releases.

## Uninstall

Remove this checkout's Compose deployment and local registration. The command preserves the handbook, private state, backups, downloaded files and shared agent integrations.

```bash
npx @solo812/contexture uninstall
```

For manual deployments, use the existing shell settings and run `docker compose --env-file /dev/null -f "$bundle/compose.yaml" down`.
