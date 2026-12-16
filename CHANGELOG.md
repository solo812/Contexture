# Changelog

## 1.3

- Publish the CLI and promote its npm tag directly from GitHub Actions with trusted publishing. The data format is unchanged.

## 1.2

- Stage the first npm publication for owner approval. Check the published package integrity before promoting Docker images and the GitHub release.

## 1.1 (images only)

- Use generic owner labels in workbook imports and documentation. Existing named reviewer columns remain protected. The JSON format is unchanged.
- Run automated checks only for pull requests and pushes to `main`.

## 1.0

- Install Atlas and the API through npm or a verified release archive. MCP runs in Docker. Agent hooks no longer check for updates.
- Pin team versions, back up JSON data, migrate forward or backward and queue missing context for reanalysis. Stop earlier services before adopting an existing 0.14 handbook. See the [upgrade instructions](README.md#upgrade-or-downgrade).
- Search titles with spelling tolerance and aliases. Refresh Atlas as product knowledge changes.
- New releases use the [Contexture Internal Use License](LICENSE). Previously granted MIT rights remain unchanged.

## [Before the first release](docs/releases.md)

The early development builds introduced a Git-backed product handbook, the local portal, a development inspector and integrations with Codex and Claude Code. [Fieldwork](examples/monorepo/README.md) demonstrates how two applications use the same notification policy.
