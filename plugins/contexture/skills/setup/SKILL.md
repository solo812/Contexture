---
name: setup
description: Set up and start Contexture with one approval.
---

# Set up Contexture

Setup is one question and one command. Do not interview the user about hosting modes, ports, project names, folders or versions. The command settles those, and `contexture/config.json` carries the team’s choices to every computer.

1. From the host’s Git root run Node with the absolute path to the installed [hosting.mjs](scripts/hosting.mjs). It is read-only and prints the exact `command` for step 3. If `setupRequired` is false and `existing.ready` is true, say where the portal is and go to step 5. Do not set it up again.
2. Read the host’s rules about Docker and shared builds. Then ask once: **“Set up Contexture for this project? It runs two Docker containers on this computer, adds the plugin to your coding agents and turns on the project’s guide checks.”** If host rules restrict Docker, say so in the same question so a yes is an explicit exception. If the user already asked you to install, set up or start Contexture and no host rule stands in the way, that is the yes. Do not ask again.
3. On yes run the printed `command` from the host’s Git root. It can take a few minutes the first time.

   ```bash
   npx -y @solo812/contexture@VERSION up
   ```

   It installs the version pinned by the project, or this one for a new project. It uses its own Docker project, moves to a free port when needed and restarts with Docker. It is safe to repeat. If Docker is missing or stopped, pass on the printed instruction and wait. Never install Docker, stop another service or delete containers to make room.
4. Check the result with the same package and `doctor` in place of `up`. Give the user the portal address and what is left for them: start a new session so the live tools connect and, in Codex, review the hooks once in `/hooks`. Only the user can grant that trust. For a new project, suggest committing `contexture/` so teammates get the same setup. Do not commit it yourself.
5. Resume [Document product](../document-product/SKILL.md) if it called setup. Otherwise mention once that Contexture can also show rules inside the development app, and follow [In-app inspection](inspection.md) only if the user wants it. Record that choice with `--inspector enable` or `--inspector skip`.

If the user wants to decide later, change nothing. On no, run the hosting helper with `--confirm offline skip`. The guide, lookups and hooks keep working from files, and session start stops asking on this computer. Running `up` later starts the service again.

## Versions

The project’s pin in `contexture/config.json` decides what runs. A newer plugin works with an older pin. Never change the pin as part of setup, because it migrates tracked files for the whole team. If the user wants the newer release, show `migrate --dry-run VERSION` first, then run `update VERSION`. The command backs up the guide and private state and restores both if it fails.

## Other ways to run it

Use [Source builds and native hosting](source-build.md) only when the user asks for a build from the Contexture repository, has no Docker or wants the host’s own script to start it. Contexture runs on this computer only. Never deploy it to a shared or public server, because anyone who can open the portal has owner access.

## After setup

For an enabled inspector verify a reused control in two placements and the disabled build. Check keyboard focus, the actual downstream handoff and the unmapped state. Follow [Investigate a discrepancy](../contexture/references/assessment.md#investigate-a-discrepancy) for mismatches. Use synthetic values for checks. The generated map must exclude live form values, request bodies and customer identifiers. Skip any unimplemented incident or replay UI in the installed build and report the actual capabilities.

Check for existing documentation even if the inspector was skipped. For an attached checkout, run the installed [document inventory](../contexture-maintain/scripts/legacy.mjs) with Node and no arguments, or reuse the latest Document product result. Follow [Existing documents](../document-product/SKILL.md#existing-documents) for pending choices. If product roots have yet to be registered, do this on the first Document product pass. Never infer consolidation from setup consent.
