# Contexture contributor instructions

## Maintain the developer guide with every feature

- Use one logo and one theme. The blue Facet C with its cyan fold in `plugins/contexture/skills/setup/inspector/contexture-inspect.svg` is the master. Reuse `web/src/theme.css` for product and documentation colors. Keep the portal copy, PNG export, docs, screenshots and examples consistent. Never draw a replacement logo or introduce a second brand palette.

- Treat [contexture-developer-guide.md](contexture-developer-guide.md) at this checkout's root as the canonical developer and operator manual. Update it in the same change whenever a feature is added, removed or changed. Document setup, commands, inputs, expected results, configuration, data ownership, access, failure handling and verification where relevant. Clearly label demonstrations and planned functionality.
- Keep [file fingerprints](docs/file-fingerprints.html) and [merge review](docs/merge-review.html) current. Review the relevant manual sections and demonstrations against the behavior before running `node tools/self.mjs refresh` to regenerate both HTML files. Never edit the generated HTML by hand. Include the output in the same change and verify it with `node tools/self.mjs check`.
- Keep versioned documentation editable through PRs. On a version bump include the previous version’s public Markdown archive from `node tools/self.mjs refresh`. Check `node web/docs/versions.mjs --check origin/main` against the current base. Keep **Documentation version** and **Edit this page** available on every hosted page.
- Keep the skills index complete. Every `plugins/contexture/skills/<name>/SKILL.md` needs a table row with the exact directory name in backticks, purpose and a useful example. Keep both client manifests consistent. Update relevant CLI, MCP, API, hook, Docker, embedding and handbook examples when behavior changes.
- Check the documented paths and examples against the implementation. Run `node --test tests/rebuild.test.mjs` and the focused checks for changed behavior. The rebuild must reject a missing skill description or incomplete plugin.
- For an authorized, already applied host run `./contexture.rebuild.sh --guide-only` with `CONTEXTURE_HOST_ROOT` pointing to its Git root, then compare the files with `cmp`. Full native and Docker rebuilds also copy the guide. Never edit the generated host copy directly. If no host is available, verify against a fixture and report the unsynced copy.
- Keep software and host Git histories separate. Follow the host's own rules before interacting with it. Preserve existing handbook data and owner decisions. Do not stage, commit, enable Git hooks, publish or approve rule changes on someone's behalf as part of installation.

## Reload the local integration

- After each change to the Contexture plugin, reload it in the authorized consuming checkout. With the local watcher enabled, verify the new installed build matches the current source. Codex and Claude must run the same build. If the watcher is stopped or behind, run `CONTEXTURE_HOST_ROOT=/absolute/host ./contexture.rebuild.sh --plugins-only`. Before handoff, verify the installed version, enabled status and skill files in both clients. Use the host's heavy-command lock where required. Keep the generated guide in sync as described above.
- Do not launch documentation, write product records or change a decision merely to test installation. Verify the installed entry point from the host with `--inspect` and exercise the write path in a fixture.

## Work on Contexture through its own guide

- Start with `node tools/self.mjs lookup "topic"` or `node tools/self.mjs record business-rule:human-review`. Read the linked records, applicable source and tests. The guide under `contexture/` is this software's own product data. `node tools/self.mjs decisions` prints implementation decisions awaiting owner review.
- Check paths with `node tools/self.mjs guard path/to/file` before edits. Stop for human review on a match. Keep decisions separate from approval. Use installed client hooks for pre-edit checks and the staged check in the developer guide when a candidate exists.
- Maintain the affected authored records, then run `node tools/self.mjs refresh` and `node tools/self.mjs check`. Use `node distribution/version.mjs --write` for version changes. Re-run the consuming examples for affected behavior.
- If available, read local project roles and coordination guidance in `~/.config/contexture/contributors/contexture/.agent-personas/README.md` or the ignored `.agent-personas/README.md`. Keep personal role definitions outside version control.
